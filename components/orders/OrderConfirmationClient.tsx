"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import Link, { useRouter } from "@/i18n/navigation";
import {
  CheckCircle2,
  Package,
  ChevronRight,
  Printer,
  CreditCard,
  XCircle,
  ExternalLink,
  Loader2,
  Clock,
  Circle,
  RotateCcw,
  AlertTriangle,
} from "lucide-react";
import type { OrderSnapshot } from "@/lib/order-snapshot";
import { formatRupiah } from "@/lib/format";
import { regenerateMidtransPayment } from "@/lib/actions/checkout";
import {
  continueOrderPayment,
  syncExpiredOrderIfNeeded,
} from "@/lib/actions/customerOrders";
import type { CancelOrderDecision } from "@/lib/payments/customerOrderLifecycle";
import WhatsAppButton from "@/components/ui/WhatsAppButton";
import OptimizedImage from "@/components/ui/OptimizedImage";
import OrderShippingInfo from "./OrderShippingInfo";
import OrderCountdown from "./OrderCountdown";
import CancelOrderModal from "./CancelOrderModal";
import { notifyUnpaidOrdersChanged } from "@/lib/orders/unpaidCount";

type DbOrderItem = {
  product_name: string;
  sku: string | null;
  unit_price: number;
  quantity: number;
  product_id: string | null;
  variant_label?: string | null;
};

type DbOrder = {
  order_code: string;
  customer_name: string;
  status: string;
  payment_status: string;
  tracking_courier: string | null;
  tracking_number: string | null;
  tracking_url: string | null;
  payment_method: string | null;
  subtotal: number;
  shipping_cost: number;
  shipping_total_weight_g: number | null;
  shipping_zone_id: string | null;
  shipping_rate_id: string | null;
  total: number;
  paid_at: string | null;
  midtrans_redirect_url: string | null;
  midtrans_order_id: string | null;
  midtrans_init_state: string;
  payment_expires_at?: string | null;
  cancelled_at?: string | null;
  cancel_reason?: string | null;
  created_at: string;
  order_items: DbOrderItem[];
};

function buildSnapshotFromDb(db: DbOrder): OrderSnapshot {
  return {
    code: db.order_code,
    createdAt: db.created_at,
    status: db.status,
    paymentStatus: db.payment_status ?? "pending",
    items: db.order_items.map((it, idx) => ({
      id: it.product_id ?? `item-${idx}`,
      slug: "",
      name: it.product_name,
      brand: "",
      image_url: null,
      price: Number(it.unit_price),
      quantity: it.quantity,
      variant_label: it.variant_label ?? null,
    })),
    subtotal: Number(db.subtotal),
    shippingCost: Number(db.shipping_cost),
    shippingTotalWeightG: db.shipping_total_weight_g,
    shippingZoneId: db.shipping_zone_id,
    shippingRateId: db.shipping_rate_id,
    total: Number(db.total),
  };
}

const TERMINAL_PAYMENT_STATUSES = new Set(["paid", "failed", "refunded"]);
const VERIFICATION_TIMEOUT_MS = 60_000;

function getPaidOrderDescription(status: string): string {
  switch (status) {
    case "pending":
      return "Pesanan Anda telah dibayar dan akan segera diproses oleh tim kami.";
    case "processing":
      return "Pembayaran Anda telah terkonfirmasi dan pesanan sedang diproses oleh tim kami.";
    case "shipped":
      return "Pembayaran Anda telah terkonfirmasi dan pesanan telah dikirim.";
    case "completed":
      return "Pembayaran Anda telah terkonfirmasi dan pesanan telah selesai.";
    case "cancelled":
      return "Pembayaran Anda telah tercatat, tetapi pesanan telah dibatalkan.";
    default:
      return "Pembayaran Anda telah terkonfirmasi.";
  }
}

export default function OrderConfirmationClient({
  code,
  waNumber,
  bankAccount,
  dbOrder,
  paymentFlow,
  paymentReturn,
}: {
  code: string;
  waNumber: string | null;
  bankAccount: { bankName: string; accountNumber: string; accountHolder: string } | null;
  dbOrder: DbOrder;
  paymentFlow: "manual_transfer" | "manual_cod" | "midtrans";
  paymentReturn: boolean;
}) {
  const router = useRouter();
  const tOrders = useTranslations("common.orders");
  const [generatingInvoice, setGeneratingInvoice] = useState(false);
  const [continuingPayment, setContinuingPayment] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{
    type: "info" | "error";
    message: string;
  } | null>(null);
  const [localInvoiceUrl, setLocalInvoiceUrl] = useState<string | null>(null);
  const [livePayment, setLivePayment] = useState<{ orderCode: string; status: string } | null>(null);
  const [liveOrder, setLiveOrder] = useState<{ orderCode: string; status: string } | null>(null);
  const [livePaymentTime, setLivePaymentTime] = useState<{ orderCode: string; paidAt: string } | null>(null);
  const [verificationTimedOut, setVerificationTimedOut] = useState(false);
  const [verificationAttempt, setVerificationAttempt] = useState(0);

  const effectiveInvoiceUrl = localInvoiceUrl ?? dbOrder.midtrans_redirect_url ?? null;
  const livePaymentStatus = livePayment?.orderCode === dbOrder.order_code ? livePayment.status : null;
  const effectivePaymentStatus = TERMINAL_PAYMENT_STATUSES.has(dbOrder.payment_status)
    ? dbOrder.payment_status
    : livePaymentStatus ?? dbOrder.payment_status;
  const effectiveOrderStatus = liveOrder?.orderCode === dbOrder.order_code ? liveOrder.status : dbOrder.status;
  const livePaidAt = livePaymentTime?.orderCode === dbOrder.order_code ? livePaymentTime.paidAt : null;
  const snapshot = {
    ...buildSnapshotFromDb(dbOrder),
    paymentStatus: effectivePaymentStatus,
    status: effectiveOrderStatus,
  };
  const isPaid = effectivePaymentStatus === "paid";
  const isFailed = effectivePaymentStatus === "failed";
  const isRefunded = effectivePaymentStatus === "refunded";
  const isPending = effectivePaymentStatus === "pending";
  const needsPaymentFollowUp = isPaid && effectiveOrderStatus === "cancelled";
  const isCancelledFailed = isFailed && effectiveOrderStatus === "cancelled";
  const isVerifyingReturn = paymentReturn && isPending && !verificationTimedOut;
  const paymentInitializationNeedsReview = paymentFlow === "midtrans"
    && isPending
    && !effectiveInvoiceUrl
    && dbOrder.midtrans_init_state !== "idle";

  // Keep automatic verification bounded; browser reconnects are allowed only inside this window.
  useEffect(() => {
    if (!code || TERMINAL_PAYMENT_STATUSES.has(dbOrder.payment_status)) return;

    let terminalReceived = false;
    const es = new EventSource(`/api/orders/${encodeURIComponent(code)}/status`);
    const timeout = window.setTimeout(() => {
      es.close();
      if (!terminalReceived) setVerificationTimedOut(true);
    }, VERIFICATION_TIMEOUT_MS);

    es.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data) as {
          payment_status?: string;
          status?: string;
          paid_at?: string | null;
        };
        if (data.payment_status) {
          setLivePayment({ orderCode: code, status: data.payment_status });
          if (TERMINAL_PAYMENT_STATUSES.has(data.payment_status)) {
            terminalReceived = true;
            window.clearTimeout(timeout);
            setVerificationTimedOut(false);
            es.close();
            notifyUnpaidOrdersChanged();
          }
        }
        if (data.status) {
          setLiveOrder({ orderCode: code, status: data.status });
        }
        if (data.paid_at) setLivePaymentTime({ orderCode: code, paidAt: data.paid_at });
      } catch {
        // ignore parse errors
      }
    };
    es.onerror = () => {
      // Native reconnect remains bounded by the verification timeout above.
    };
    return () => {
      window.clearTimeout(timeout);
      es.close();
    };
  }, [code, dbOrder.payment_status, verificationAttempt]);

  const handleCheckAgain = () => {
    setVerificationTimedOut(false);
    setVerificationAttempt((attempt) => attempt + 1);
    router.refresh();
  };

  const handleRegenerateInvoice = async () => {
    setGeneratingInvoice(true);
    setActionFeedback(null);
    try {
      const result = await regenerateMidtransPayment(code);
      if (result.success && result.redirectUrl) {
        setLocalInvoiceUrl(result.redirectUrl);
        window.location.assign(result.redirectUrl);
      } else {
        setActionFeedback({
          type: "error",
          message: result.message || "Gagal membuat tautan pembayaran. Silakan coba lagi.",
        });
        if (result.recoveryRequired) router.refresh();
      }
    } catch (err) {
      console.error("[REGENERATE_INVOICE_CLIENT]", err);
      setActionFeedback({
        type: "error",
        message: "Terjadi kesalahan saat membuat tautan pembayaran. Silakan coba lagi atau hubungi tim kami.",
      });
    } finally {
      setGeneratingInvoice(false);
    }
  };

  const handleContinuePayment = async () => {
    if (continuingPayment) return;
    setContinuingPayment(true);
    setActionFeedback(null);
    try {
      const decision = await continueOrderPayment(code);
      if (decision.success && decision.redirectUrl) {
        setLocalInvoiceUrl(decision.redirectUrl);
        window.location.assign(decision.redirectUrl);
        return;
      }
      if (decision.outcome === "already_paid") {
        setLivePayment({ orderCode: code, status: "paid" });
        setLiveOrder({ orderCode: code, status: "processing" });
        setActionFeedback({ type: "info", message: decision.message });
        notifyUnpaidOrdersChanged();
        router.refresh();
        return;
      }
      if (decision.outcome === "expired") {
        setLivePayment({ orderCode: code, status: "failed" });
        setLiveOrder({ orderCode: code, status: "cancelled" });
        setActionFeedback({ type: "error", message: decision.message });
        notifyUnpaidOrdersChanged();
        router.refresh();
        return;
      }
      setActionFeedback({ type: "error", message: decision.message });
      router.refresh();
    } catch {
      setActionFeedback({ type: "error", message: tOrders("continueUnexpectedError") });
    } finally {
      setContinuingPayment(false);
    }
  };

  const handleCountdownExpired = useCallback(async () => {
    const res = await syncExpiredOrderIfNeeded(code);
    if (res.changed) {
      if (res.paymentStatus) setLivePayment({ orderCode: code, status: res.paymentStatus });
      if (res.status) setLiveOrder({ orderCode: code, status: res.status });
      notifyUnpaidOrdersChanged();
      router.refresh();
    } else {
      notifyUnpaidOrdersChanged();
    }
  }, [code, router]);

  const handleCancelCompleted = (decision: CancelOrderDecision) => {
    if (decision.outcome === "cancelled" || decision.outcome === "already_cancelled") {
      setLivePayment({ orderCode: code, status: "failed" });
      setLiveOrder({ orderCode: code, status: "cancelled" });
      setActionFeedback({ type: "info", message: decision.message });
      notifyUnpaidOrdersChanged();
    } else if (decision.outcome === "already_paid") {
      setLivePayment({ orderCode: code, status: "paid" });
      setLiveOrder({ orderCode: code, status: "processing" });
      setActionFeedback({ type: "info", message: decision.message });
      notifyUnpaidOrdersChanged();
    } else {
      setActionFeedback({ type: "error", message: decision.message });
    }
    router.refresh();
  };

  const paymentBadge = needsPaymentFollowUp
    ? { label: "Pembayaran Tercatat", className: "bg-amber-500/15 text-amber-600 dark:text-amber-400" }
    : isPaid
      ? { label: "Pembayaran Berhasil", className: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" }
      : isFailed
        ? { label: "Pembayaran Gagal", className: "bg-red-500/15 text-red-600 dark:text-red-400" }
        : isRefunded
          ? { label: "Pembayaran Dikembalikan", className: "bg-slate-500/15 text-slate-600 dark:text-slate-300" }
          : isVerifyingReturn
            ? { label: "Memverifikasi Pembayaran", className: "bg-amber-500/15 text-amber-600 dark:text-amber-400" }
            : { label: "Menunggu Pembayaran", className: "bg-amber-500/15 text-amber-600 dark:text-amber-400" };

  return (
    <>
    <div className="min-h-screen print:hidden" style={{ backgroundColor: "var(--bg-primary)" }}>
      {/* Header */}
      <div className="border-b" style={{ backgroundColor: "var(--bg-secondary)", borderColor: "var(--border-subtle)" }}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 text-center">
          <div className={`w-16 h-16 mx-auto rounded-full flex items-center justify-center mb-4 ${needsPaymentFollowUp ? "bg-amber-500/15" : isPaid ? "bg-emerald-500/15" : isFailed ? "bg-red-500/15" : "bg-slate-500/15"}`}>
            {needsPaymentFollowUp ? (
              <AlertTriangle size={32} className="text-amber-500" />
            ) : isFailed ? (
              <XCircle size={32} className="text-red-500" />
            ) : isRefunded ? (
              <RotateCcw size={30} className="text-slate-500" />
            ) : isVerifyingReturn ? (
              <Loader2 size={30} className="animate-spin text-[#0EA5A0]" />
            ) : isPaid ? (
              <CheckCircle2 size={32} className="text-emerald-500" />
            ) : (
              <Clock size={30} className="text-amber-500" />
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold" style={{ color: "var(--text-primary)" }}>
            {needsPaymentFollowUp
              ? "Pesanan Dibatalkan"
              : isCancelledFailed
                ? "Pesanan Dibatalkan"
                : isPaid
                  ? "Pembayaran Berhasil"
                  : isFailed
                    ? "Pembayaran Gagal"
                    : isRefunded
                      ? "Pembayaran Dikembalikan"
                      : isVerifyingReturn
                        ? "Sedang memverifikasi pembayaran..."
                        : "Pesanan Berhasil Dibuat"}
          </h1>
          <p className="text-sm mt-2" style={{ color: "var(--text-secondary)" }}>
            {needsPaymentFollowUp
              ? "Pembayaran Anda telah tercatat, tetapi pesanan telah dibatalkan dan tidak akan dilanjutkan ke proses pemenuhan."
              : isCancelledFailed
                ? "Pembayaran tidak berhasil dan pesanan telah dibatalkan. Pesanan tidak akan dilanjutkan ke proses pemenuhan."
                : isPaid
                  ? "Pembayaran Anda telah terkonfirmasi. Pesanan akan segera diproses."
                  : isFailed
                    ? "Pembayaran tidak berhasil. Hubungi tim kami untuk bantuan lanjutan."
                    : isRefunded
                      ? "Pengembalian dana telah dicatat oleh tim kami."
                      : isVerifyingReturn
                        ? "Pembayaran sedang dikonfirmasi. Status akan diperbarui otomatis."
                        : "Terima kasih, pesanan Anda telah kami terima dan akan segera diproses."}
          </p>
          <div className="inline-flex items-center gap-3 mt-5 px-5 py-2.5 rounded-xl border shadow-sm" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
            <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
              Kode Pesanan
            </span>
            <span className="font-mono font-bold text-lg" style={{ color: "var(--text-primary)" }}>
              {snapshot.code}
            </span>
          </div>
          <div className="mt-4 flex items-center justify-center gap-3">
            <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold ${paymentBadge.className}`}>
              {paymentBadge.label}
            </span>
            <Link
              href={`/store/orders/${encodeURIComponent(code)}/print`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border hover:border-[#0EA5A0] hover:text-[#0EA5A0] transition-colors"
              style={{ borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }}
            >
              <Printer size={14} />
              Cetak Bukti Pesanan
            </Link>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
        {/* Order Progress Tracker */}
        {(() => {
          type OrderStep = { key: string; label: string; done: boolean; cancelled?: boolean };
          const orderSteps: OrderStep[] = effectiveOrderStatus === "cancelled"
            ? [
                { key: "created", label: "Pesanan Dibuat", done: true },
                ...(isPaid || isRefunded ? [{ key: "payment", label: "Pembayaran Diterima", done: true }] : []),
                { key: "cancelled", label: "Dibatalkan", done: true, cancelled: true },
              ]
            : [
                { key: "created", label: "Pesanan Dibuat", done: true },
                { key: "payment", label: "Pembayaran Diterima", done: isPaid },
                { key: "processing", label: "Diproses", done: ["processing", "shipped", "completed"].includes(effectiveOrderStatus || "") },
                { key: "shipped", label: "Dikirim", done: ["shipped", "completed"].includes(effectiveOrderStatus || "") },
                { key: "completed", label: "Selesai", done: effectiveOrderStatus === "completed" },
              ];
          const currentIdx = orderSteps.findIndex((s) => !s.done);

          return (
            <div className="rounded-2xl border shadow-sm p-6" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
              <h2 className="text-base font-bold mb-6" style={{ color: "var(--text-primary)" }}>Status Pesanan</h2>

              {/* Desktop: horizontal stepper */}
              <div className="hidden sm:flex items-start justify-between">
                {orderSteps.map((step, idx) => {
                  const isCurrent = idx === currentIdx;
                  return (
                    <div key={step.key} className="flex flex-col items-center flex-1 relative">
                      {/* Connector line */}
                      {idx > 0 && (
                        <div
                          className="absolute top-4 right-1/2 w-full h-0.5 -z-0"
                          style={{ backgroundColor: step.cancelled ? "#EF4444" : orderSteps[idx - 1].done ? "#0EA5A0" : "var(--border-subtle)" }}
                        />
                      )}
                      {/* Circle */}
                      <div className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center border-2 transition-colors ${
                        step.cancelled
                          ? "bg-red-500 border-red-500"
                          : step.done
                          ? "bg-[#0EA5A0] border-[#0EA5A0]"
                          : isCurrent
                            ? "border-[#0EA5A0] bg-white dark:bg-slate-900 animate-pulse"
                            : "border-gray-300 dark:border-gray-600 bg-white dark:bg-slate-900"
                      }`}>
                        {step.cancelled ? (
                          <XCircle size={16} className="text-white" />
                        ) : step.done ? (
                          <CheckCircle2 size={16} className="text-white" />
                        ) : isCurrent ? (
                          <Clock size={14} className="text-[#0EA5A0]" />
                        ) : (
                          <Circle size={10} className="text-gray-300 dark:text-gray-600" />
                        )}
                      </div>
                      {/* Label */}
                      <p className={`text-[11px] mt-2 text-center font-medium leading-tight ${
                        step.cancelled
                          ? "text-red-600 dark:text-red-400"
                          : step.done || isCurrent
                            ? "text-[#0EA5A0]"
                            : "text-gray-400 dark:text-gray-500"
                      }`}>
                        {step.label}
                      </p>
                    </div>
                  );
                })}
              </div>

              {/* Mobile: vertical stepper */}
              <div className="sm:hidden space-y-0">
                {orderSteps.map((step, idx) => {
                  const isCurrent = idx === currentIdx;
                  const isLast = idx === orderSteps.length - 1;
                  return (
                    <div key={step.key} className="flex gap-3">
                      {/* Icon + connector */}
                      <div className="flex flex-col items-center">
                        <div className={`w-7 h-7 rounded-full flex items-center justify-center border-2 flex-shrink-0 transition-colors ${
                          step.cancelled
                            ? "bg-red-500 border-red-500"
                            : step.done
                            ? "bg-[#0EA5A0] border-[#0EA5A0]"
                            : isCurrent
                              ? "border-[#0EA5A0] bg-white dark:bg-slate-900 animate-pulse"
                              : "border-gray-300 dark:border-gray-600 bg-white dark:bg-slate-900"
                        }`}>
                          {step.cancelled ? (
                            <XCircle size={14} className="text-white" />
                          ) : step.done ? (
                            <CheckCircle2 size={14} className="text-white" />
                          ) : isCurrent ? (
                            <Clock size={12} className="text-[#0EA5A0]" />
                          ) : (
                            <Circle size={8} className="text-gray-300 dark:text-gray-600" />
                          )}
                        </div>
                        {!isLast && (
                          <div
                            className="w-0.5 flex-1 min-h-[20px]"
                            style={{ backgroundColor: orderSteps[idx + 1]?.cancelled ? "#EF4444" : step.done ? "#0EA5A0" : "var(--border-subtle)" }}
                          />
                        )}
                      </div>
                      {/* Label */}
                      <div className="pb-5">
                        <p className={`text-sm font-medium leading-tight ${
                          step.cancelled
                            ? "text-red-600 dark:text-red-400"
                            : step.done || isCurrent
                              ? "text-[#0EA5A0]"
                              : "text-gray-400 dark:text-gray-500"
                        }`}>
                          {step.label}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

        <OrderShippingInfo
          key={`${dbOrder.order_code}-${dbOrder.tracking_number}`}
          status={effectiveOrderStatus}
          paymentStatus={effectivePaymentStatus}
          courier={dbOrder.tracking_courier}
          trackingNumber={dbOrder.tracking_number}
          trackingUrl={dbOrder.tracking_url}
        />

        {/* Daftar item */}
        <div className="rounded-2xl border shadow-sm p-6" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
          <h2 className="text-base font-bold mb-5" style={{ color: "var(--text-primary)" }}>Detail Pesanan</h2>
          <div className="space-y-4">
            {snapshot.items.map((item, idx) => (
              <div key={item.id ?? idx} className="flex gap-4">
                <div className="w-16 h-16 rounded-xl flex items-center justify-center overflow-hidden border flex-shrink-0" style={{ backgroundColor: "var(--bg-secondary)", borderColor: "var(--border-subtle)" }}>
                  {item.image_url ? (
                    <OptimizedImage src={item.image_url} alt={item.name} width={64} height={64} className="object-contain w-full h-full p-1.5" />
                  ) : (
                    <Package size={24} className="text-slate-400" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold line-clamp-2" style={{ color: "var(--text-primary)" }}>
                    {item.name}
                  </p>
                  {item.variant_label && (
                    <p className="text-[10px] font-medium mt-0.5" style={{ color: "var(--text-muted)" }}>
                      Varian: {item.variant_label}
                    </p>
                  )}
                  <p className="text-[11px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                    {item.quantity} × {formatRupiah(item.price)}
                  </p>
                </div>
                <p className="text-sm font-semibold flex-shrink-0 tabular-nums" style={{ color: "var(--text-primary)" }}>
                  {formatRupiah(item.price * item.quantity)}
                </p>
              </div>
            ))}
          </div>

          <div className="border-t mt-5 pt-5 space-y-2.5 text-sm" style={{ borderColor: "var(--border-subtle)" }}>
            <div className="flex items-center justify-between" style={{ color: "var(--text-secondary)" }}>
              <span>Subtotal</span>
              <span className="tabular-nums">{formatRupiah(snapshot.subtotal)}</span>
            </div>
            <div className="flex items-center justify-between" style={{ color: "var(--text-secondary)" }}>
              <span>Ongkos kirim</span>
              {snapshot.shippingCost !== undefined ? (
                <span className="font-medium tabular-nums" style={{ color: "var(--text-primary)" }}>
                  {formatRupiah(snapshot.shippingCost)}
                </span>
              ) : (
                <span className="text-xs font-light">Dihitung saat konfirmasi</span>
              )}
            </div>
            <div className="flex items-center justify-between pt-2">
              <span className="font-bold" style={{ color: "var(--text-primary)" }}>Total</span>
              <span className="text-lg font-extrabold tabular-nums" style={{ color: "var(--text-primary)" }}>
                {formatRupiah(snapshot.total)}
              </span>
            </div>
          </div>
        </div>

        {/* Payment section — conditional based on paymentFlow and status */}
        {needsPaymentFollowUp ? (
          <div className="rounded-2xl border border-amber-200 dark:border-amber-800 shadow-sm p-6 bg-amber-50/50 dark:bg-amber-950/20">
            <div className="flex items-center gap-2 mb-3">
              <AlertTriangle size={18} className="text-amber-500" />
              <h2 className="text-base font-bold text-amber-700 dark:text-amber-400">Tindak Lanjut Pembayaran</h2>
            </div>
            <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
              Pembayaran Anda telah tercatat, tetapi pesanan telah dibatalkan dan tidak akan dilanjutkan. Hubungi Admin AKA untuk tindak lanjut pembayaran.
            </p>
            <WhatsAppButton
              number={waNumber}
              label="Hubungi Admin AKA"
              message={`Halo Admin AKA, pembayaran pesanan ${code} telah tercatat tetapi pesanannya dibatalkan. Mohon bantuan untuk tindak lanjut.`}
              variant="button"
              className="mt-3 px-5 py-2.5 rounded-xl text-sm"
            />
          </div>
        ) : isPaid ? (
          <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800 shadow-sm p-6 bg-emerald-50/50 dark:bg-emerald-950/20">
            <div className="flex items-center gap-2 mb-3">
              <CheckCircle2 size={18} className="text-emerald-500" />
              <h2 className="text-base font-bold text-emerald-700 dark:text-emerald-400">Pembayaran Terkonfirmasi</h2>
            </div>
            <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
              {getPaidOrderDescription(effectiveOrderStatus)}
            </p>
            {(livePaidAt ?? dbOrder.paid_at) && (
              <p className="text-xs mt-2" style={{ color: "var(--text-muted)" }}>
                Dibayar pada: {new Date((livePaidAt ?? dbOrder.paid_at)!).toLocaleString("id-ID")}
              </p>
            )}
          </div>
        ) : isFailed ? (
          <div className="rounded-2xl border border-red-200 dark:border-red-800 shadow-sm p-6 bg-red-50/50 dark:bg-red-950/20">
            <div className="flex items-center gap-2 mb-3">
              <XCircle size={18} className="text-red-500" />
              <h2 className="text-base font-bold text-red-700 dark:text-red-400">Pembayaran Gagal</h2>
            </div>
            <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
              {isCancelledFailed
                ? "Pembayaran tidak berhasil dan pesanan ini telah dibatalkan. Hubungi Admin AKA jika Anda memerlukan bantuan lebih lanjut."
                : "Pembayaran tidak berhasil. Hubungi Admin AKA agar pesanan dapat ditangani dengan aman."}
            </p>
            <WhatsAppButton
              number={waNumber}
              label="Hubungi Admin AKA"
              message={`Halo Admin AKA, pembayaran pesanan ${code} tercatat gagal. Mohon bantuan untuk tindak lanjut pesanan ini.`}
              variant="button"
              className="mt-3 px-5 py-2.5 rounded-xl text-sm"
            />
          </div>
        ) : isRefunded ? (
          <div className="rounded-2xl border shadow-sm p-6" style={{ backgroundColor: "var(--bg-secondary)", borderColor: "var(--border-subtle)" }}>
            <div className="flex items-center gap-2 mb-3">
              <RotateCcw size={18} className="text-slate-500" />
              <h2 className="text-base font-bold" style={{ color: "var(--text-primary)" }}>Pembayaran Dikembalikan</h2>
            </div>
            <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
              Pengembalian dana untuk pembayaran pesanan ini telah dicatat selesai. Jika dana belum diterima, silakan hubungi Admin AKA untuk informasi lebih lanjut.
            </p>
          </div>
        ) : (
          /* Pending payment — branching per paymentFlow */
          <div className="rounded-2xl border shadow-sm p-6" style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>

            {paymentFlow === "manual_transfer" && (
              <>
                <h2 className="text-base font-bold mb-1" style={{ color: "var(--text-primary)" }}>Instruksi Pembayaran</h2>
                <p className="text-xs mt-1 mb-5" style={{ color: "var(--text-secondary)" }}>
                  Silakan transfer ke rekening bank di bawah ini. Setelah transfer, silakan hubungi Admin AKA via WhatsApp untuk konfirmasi.
                </p>

                {bankAccount && (
                  <div className="rounded-xl border p-4 space-y-1.5 text-sm mb-4" style={{ backgroundColor: "var(--bg-secondary)", borderColor: "var(--border-subtle)" }}>
                    <div className="flex items-center justify-between">
                      <span className="text-xs" style={{ color: "var(--text-secondary)" }}>Bank</span>
                      <span className="font-semibold" style={{ color: "var(--text-primary)" }}>{bankAccount.bankName}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs" style={{ color: "var(--text-secondary)" }}>Atas Nama</span>
                      <span className="font-semibold text-right" style={{ color: "var(--text-primary)" }}>{bankAccount.accountHolder}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs" style={{ color: "var(--text-secondary)" }}>No. Rekening</span>
                      <span className="font-mono font-bold" style={{ color: "var(--text-primary)" }}>{bankAccount.accountNumber}</span>
                    </div>
                  </div>
                )}

                {bankAccount && (
                  <p className="text-[11px] text-slate-400 mb-4 font-light">
                    Sertakan kode pesanan <span className="font-mono font-semibold">{snapshot.code}</span> sebagai referensi transfer.
                  </p>
                )}

                <div className="border-t pt-4" style={{ borderColor: "var(--border-subtle)" }}>
                  <WhatsAppButton
                    number={waNumber}
                    label="Konfirmasi via WhatsApp"
                     message={`Halo Admin AKA, saya ingin konfirmasi pembayaran pesanan komponen dengan nomor order ${snapshot.code} atas nama ${dbOrder?.customer_name ?? "-"} via transfer bank.`}
                    variant="button"
                    className="w-full px-6 py-3 rounded-xl text-sm"
                  />
                </div>
              </>
            )}

            {paymentFlow === "manual_cod" && (
              <>
                <h2 className="text-base font-bold mb-1" style={{ color: "var(--text-primary)" }}>Pembayaran di Tempat (COD)</h2>
                <p className="text-xs mt-1 mb-5" style={{ color: "var(--text-secondary)" }}>
                  Pesanan Anda akan diproses dan dikirim. Pembayaran dilakukan secara tunai saat barang diterima.
                </p>

                <div className="rounded-xl border p-4 text-sm" style={{ backgroundColor: "var(--bg-secondary)", borderColor: "var(--border-subtle)" }}>
                  <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                    Total yang harus dibayar saat barang sampai:
                  </p>
                  <p className="text-lg font-bold mt-1" style={{ color: "var(--text-primary)" }}>
                    {formatRupiah(snapshot.total)}
                  </p>
                </div>

                <div className="border-t mt-4 pt-4" style={{ borderColor: "var(--border-subtle)" }}>
                  <WhatsAppButton
                    number={waNumber}
                     label="Hubungi Admin AKA"
                     message={`Halo Admin AKA, saya ingin menanyakan pesanan COD lama dengan nomor order ${snapshot.code} atas nama ${dbOrder?.customer_name ?? "-"}.`}
                    variant="button"
                    className="w-full px-6 py-3 rounded-xl text-sm"
                  />
                </div>
              </>
            )}

            {paymentFlow === "midtrans" && (
              <>
                {paymentReturn && isPending ? (
                  <div className="mb-5 rounded-xl border p-4" style={{ backgroundColor: "var(--bg-secondary)", borderColor: "var(--border-subtle)" }}>
                    <div className="flex items-start gap-3">
                      {verificationTimedOut ? (
                        <Clock size={18} className="mt-0.5 shrink-0 text-amber-500" />
                      ) : (
                        <Loader2 size={18} className="mt-0.5 shrink-0 animate-spin text-[#0EA5A0]" />
                      )}
                      <div>
                        <h2 className="text-sm font-bold" style={{ color: "var(--text-primary)" }}>
                          {verificationTimedOut ? "Pembayaran masih menunggu konfirmasi" : "Sedang memverifikasi pembayaran..."}
                        </h2>
                        <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
                          {verificationTimedOut
                            ? "Status belum berubah. Anda dapat memeriksanya kembali tanpa mengubah status pembayaran."
                            : "Pembayaran sedang dikonfirmasi. Status akan diperbarui otomatis."}
                        </p>
                        {verificationTimedOut && (
                          <button
                            type="button"
                            onClick={handleCheckAgain}
                            className="mt-3 inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors hover:border-[#0EA5A0] hover:text-[#0EA5A0]"
                            style={{ borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }}
                          >
                            <RotateCcw size={14} />
                            Periksa Lagi
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    <h2 className="text-base font-bold mb-1" style={{ color: "var(--text-primary)" }}>Instruksi Pembayaran</h2>
                    <p className="text-xs mt-1 mb-5" style={{ color: "var(--text-secondary)" }}>
                      Selesaikan pembayaran menggunakan salah satu metode di bawah.
                    </p>
                  </>
                )}

                {paymentInitializationNeedsReview ? (
                  <div
                    className="rounded-xl border p-4"
                    style={{ backgroundColor: "var(--bg-secondary)", borderColor: "var(--border-subtle)" }}
                  >
                    <div className="flex items-start gap-3">
                      <Clock size={18} className="mt-0.5 shrink-0 text-amber-500" />
                      <div>
                        <h3 className="text-sm font-bold" style={{ color: "var(--text-primary)" }}>
                          Pembayaran sedang diperiksa
                        </h3>
                        <p className="mt-1 text-xs" style={{ color: "var(--text-secondary)" }}>
                          Pesanan sudah dibuat, tetapi pembayaran masih sedang diperiksa. Jangan membuat pesanan baru untuk item yang sama.
                        </p>
                        <Link
                          href="/store/orders"
                          className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0EA5A0] hover:underline"
                        >
                          Lihat Riwayat Pesanan
                          <ChevronRight size={13} />
                        </Link>
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    {effectiveOrderStatus === "pending" && (
                      <OrderCountdown
                        expiresAt={dbOrder.payment_expires_at}
                        createdAt={dbOrder.created_at}
                        onExpired={() => void handleCountdownExpired()}
                      />
                    )}

                    {actionFeedback && (
                      <div
                        className={`mb-4 rounded-xl border px-4 py-3 text-xs sm:text-sm ${
                          actionFeedback.type === "error"
                            ? "border-red-200 bg-red-50 text-red-700 dark:border-red-800/70 dark:bg-red-950/30 dark:text-red-300"
                            : "border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-800/70 dark:bg-teal-950/30 dark:text-teal-300"
                        }`}
                      >
                        {actionFeedback.message}
                      </div>
                    )}

                    <div className="space-y-3">
                      {effectiveInvoiceUrl ? (
                        <button
                          type="button"
                          onClick={() => void handleContinuePayment()}
                          disabled={continuingPayment}
                          className="w-full cursor-pointer flex items-center justify-center gap-2.5 bg-[#0EA5A0] hover:bg-[#0D9E98] active:scale-[0.99] text-white font-semibold py-3.5 px-4 rounded-xl shadow-md transition-all text-sm sm:text-base leading-snug disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                          {continuingPayment ? (
                            <>
                              <Loader2 className="h-5 w-5 animate-spin shrink-0" />
                              <span>{tOrders("continuingPayment")}</span>
                            </>
                          ) : (
                            <>
                              <CreditCard className="h-5 w-5 shrink-0" />
                              <span className="text-center">{tOrders("continuePayment")}</span>
                              <ExternalLink className="h-4 w-4 shrink-0 opacity-80" />
                            </>
                          )}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleRegenerateInvoice}
                          disabled={generatingInvoice}
                          className="w-full cursor-pointer flex items-center justify-center gap-2.5 bg-[#0EA5A0] hover:bg-[#0D9E98] active:scale-[0.99] text-white font-semibold py-3.5 px-4 rounded-xl shadow-md transition-all text-sm sm:text-base leading-snug disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                          {generatingInvoice ? (
                            <>
                              <Loader2 className="h-5 w-5 animate-spin shrink-0" />
                              <span>Membuat Tautan Pembayaran...</span>
                            </>
                          ) : (
                            <>
                              <CreditCard className="h-5 w-5 shrink-0" />
                              <span className="text-center">{tOrders("continuePayment")}</span>
                              <ExternalLink className="h-4 w-4 shrink-0 opacity-80" />
                            </>
                          )}
                        </button>
                      )}

                      {effectiveOrderStatus === "pending" && (
                        <button
                          type="button"
                          onClick={() => setCancelModalOpen(true)}
                          disabled={continuingPayment || generatingInvoice}
                          className="w-full cursor-pointer flex items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 py-3 text-sm font-semibold text-red-600 transition-colors hover:border-red-300 hover:bg-red-50 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-800/70 dark:bg-slate-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
                        >
                          <XCircle className="h-4 w-4 shrink-0" />
                          <span>{tOrders("cancelOrder")}</span>
                        </button>
                      )}
                    </div>
                  </>
                )}

                <div className="border-t mt-4 pt-4" style={{ borderColor: "var(--border-subtle)" }}>
                  <WhatsAppButton
                    number={waNumber}
                     label="Hubungi Tim PT Autentik Karya Analitika"
                     message={`Halo Tim PT Autentik Karya Analitika, saya ingin menanyakan pesanan komponen dengan nomor pesanan ${snapshot.code} atas nama ${dbOrder?.customer_name ?? "-"}.`}
                    variant="button"
                    className="w-full px-6 py-3 rounded-xl text-sm"
                  />
                </div>
              </>
            )}

          </div>
        )}

        <div className="flex justify-center pb-8">
          <Link
            href="/store"
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold text-white bg-[#0EA5A0] hover:bg-[#0D9E98] transition-all shadow-md"
          >
            Lanjut Belanja
            <ChevronRight size={16} />
          </Link>
        </div>
      </div>

      <CancelOrderModal
        open={cancelModalOpen}
        orderCode={code}
        onClose={() => setCancelModalOpen(false)}
        onCompleted={handleCancelCompleted}
      />
    </div>
    </>
  );
}
