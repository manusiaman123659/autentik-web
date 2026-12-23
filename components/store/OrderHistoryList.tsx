"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import Link from "@/i18n/navigation";
import {
  AlertTriangle,
  ShoppingBag,
  ChevronRight,
  Loader2,
  ArrowLeft,
  Package,
  CreditCard,
  XCircle,
  Clock,
} from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { formatRupiah } from "@/lib/format";
import EmptyState from "@/components/ui/EmptyState";
import {
  ORDER_STATUS_LABELS,
  type OrderStatus,
} from "@/lib/validations/storeSchema";
import {
  continueOrderPayment,
  syncExpiredOrderIfNeeded,
} from "@/lib/actions/customerOrders";
import type { CancelOrderDecision } from "@/lib/payments/customerOrderLifecycle";
import OrderCountdown from "@/components/orders/OrderCountdown";
import CancelOrderModal from "@/components/orders/CancelOrderModal";
import {
  countActiveUnpaidOrders,
  notifyUnpaidOrdersChanged,
} from "@/lib/orders/unpaidCount";

type OrderRow = {
  id: string;
  order_code: string;
  status: string;
  payment_status: string;
  payment_method: string | null;
  midtrans_init_state: string;
  midtrans_redirect_url: string | null;
  payment_expires_at: string | null;
  total: number;
  created_at: string;
  order_items: { product_name: string; quantity: number }[];
};

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  pending: "Belum Bayar",
  paid: "Lunas",
  failed: "Gagal",
  refunded: "Refund",
};

function statusBadge(status: string): string {
  const map: Record<string, string> = {
    pending: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
    processing: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
    shipped: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400",
    completed: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400",
    cancelled: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
    paid: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400",
    failed: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
    refunded: "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
  };
  return map[status] ?? "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300";
}

export default function OrderHistoryList() {
  const tOrders = useTranslations("common.orders");
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [continuingCode, setContinuingCode] = useState<string | null>(null);
  const [cancelTargetCode, setCancelTargetCode] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "info" | "error"; message: string } | null>(null);
  const supabase = createClient();

  const fetchOrders = useCallback(async () => {
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user) {
      setOrders([]);
      setLoading(false);
      notifyUnpaidOrdersChanged(0);
      return;
    }
    const { data, error } = await supabase
      .from("orders")
      .select(
        "id, order_code, status, payment_status, payment_method, midtrans_init_state, midtrans_redirect_url, payment_expires_at, total, created_at, order_items(product_name, quantity)",
      )
      .eq("user_id", user.id)
      .is("deleted_at", null)
      .order("created_at", { ascending: false });

    if (!error) {
      const nextOrders = (data ?? []) as OrderRow[];
      const currentNow = Date.now();
      setNowMs(currentNow);
      setOrders(nextOrders);
      notifyUnpaidOrdersChanged(countActiveUnpaidOrders(nextOrders, currentNow));
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      await fetchOrders();
      if (!active) return;
    };
    void load();
    return () => {
      active = false;
    };
  }, [fetchOrders]);

  const handleContinuePayment = async (orderCode: string) => {
    if (continuingCode) return;
    setContinuingCode(orderCode);
    setFeedback(null);
    try {
      const decision = await continueOrderPayment(orderCode);
      if (decision.success && decision.redirectUrl) {
        window.location.assign(decision.redirectUrl);
        return;
      }
      setFeedback({
        type: decision.outcome === "already_paid" ? "info" : "error",
        message: decision.message,
      });
      await fetchOrders();
    } catch {
      setFeedback({ type: "error", message: tOrders("continueUnexpectedError") });
    } finally {
      setContinuingCode(null);
    }
  };

  const handleExpiredOrder = useCallback(
    async (orderCode: string) => {
      const currentNow = Date.now();
      setNowMs(currentNow);
      const res = await syncExpiredOrderIfNeeded(orderCode);
      if (res.changed) {
        await fetchOrders();
      } else {
        notifyUnpaidOrdersChanged();
      }
    },
    [fetchOrders],
  );

  const handleCancelCompleted = async (decision: CancelOrderDecision) => {
    setFeedback({
      type: decision.success ? "info" : "error",
      message: decision.message,
    });
    await fetchOrders();
  };

  const activeUnpaidCount = countActiveUnpaidOrders(orders, nowMs);

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="text-center space-y-3">
          <Loader2 size={28} className="mx-auto animate-spin text-[#0EA5A0]" />
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            Memuat riwayat pesanan...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen" style={{ backgroundColor: "var(--bg-primary)" }}>
      {/* Header */}
      <div className="border-b" style={{ backgroundColor: "var(--bg-secondary)", borderColor: "var(--border-subtle)" }}>
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
          <Link
            href="/store"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0EA5A0] hover:underline mb-3"
          >
            <ArrowLeft size={13} />
            Kembali ke Marketplace Komponen
          </Link>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg flex items-center justify-center text-white" style={{ backgroundColor: "#0B1F3A" }}>
              <ShoppingBag size={16} />
            </div>
            <div>
              <h1 className="text-xl font-bold" style={{ color: "var(--text-primary)" }}>
                Riwayat Pesanan
              </h1>
              <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
                {orders.length > 0
                  ? `${orders.length} pesanan ditemukan`
                  : "Daftar pesanan yang telah Anda buat"}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6">
        {activeUnpaidCount > 0 && (
          <div
            role="status"
            className="mb-4 flex items-start gap-2.5 rounded-xl border border-amber-200/90 bg-amber-50/80 px-4 py-3 text-xs sm:text-sm text-amber-900 dark:border-amber-700/50 dark:bg-amber-950/30 dark:text-amber-200"
          >
            <Clock
              size={16}
              className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400"
            />
            <p className="leading-relaxed">
              {tOrders("unpaidBanner", { count: activeUnpaidCount })}
            </p>
          </div>
        )}

        {feedback && (
          <div
            className={`mb-4 rounded-xl border px-4 py-3 text-xs sm:text-sm ${
              feedback.type === "error"
                ? "border-red-200 bg-red-50 text-red-700 dark:border-red-800/70 dark:bg-red-950/30 dark:text-red-300"
                : "border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-800/70 dark:bg-teal-950/30 dark:text-teal-300"
            }`}
          >
            {feedback.message}
          </div>
        )}

        {orders.length === 0 ? (
          <EmptyState
            icon={Package}
            title="Belum ada pesanan"
            description="Mulai berbelanja komponen original bergaransi resmi untuk unit Anda."
            action={
              <Link
                href="/store"
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-sm text-sm font-bold text-white bg-[#0EA5A0] hover:bg-[#0D9E98] transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-teal-500"
              >
                Jelajahi Marketplace Komponen
                <ChevronRight size={14} />
              </Link>
            }
          />
        ) : (
          <div className="space-y-3">
            {orders.map((order) => {
              const itemCount = order.order_items?.reduce((sum, i) => sum + (i.quantity ?? 0), 0) ?? 0;
              const firstItem = order.order_items?.[0]?.product_name ?? "";
              const statusLabel = ORDER_STATUS_LABELS[order.status as OrderStatus] ?? order.status;
              const paymentLabel = PAYMENT_STATUS_LABELS[order.payment_status] ?? order.payment_status;
              const needsPaymentFollowUp = order.status === "cancelled" && order.payment_status === "paid";
              const canManagePendingMidtrans =
                order.status === "pending" &&
                order.payment_status === "pending" &&
                order.payment_method === "midtrans" &&
                order.midtrans_init_state === "ready";
              const isContinuing = continuingCode === order.order_code;

              return (
                <div
                  key={order.id}
                  className="rounded-sm border overflow-hidden transition-colors"
                  style={{
                    backgroundColor: "var(--bg-card)",
                    borderColor: "var(--border-color)",
                  }}
                >
                  <Link
                    href={`/store/orders/${order.order_code}`}
                    className="block p-3.5 transition-opacity hover:opacity-85"
                  >
                    <div className="flex flex-col sm:flex-row items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold tabular-nums break-all" style={{ color: "var(--text-primary)" }}>
                            {order.order_code}
                          </span>
                          <span className={`inline-flex items-center rounded-sm px-1.5 py-0.5 text-[10px] font-semibold ${statusBadge(order.status)}`}>
                            {statusLabel}
                          </span>
                          <span className={`inline-flex items-center rounded-sm px-1.5 py-0.5 text-[10px] font-semibold ${statusBadge(order.payment_status)}`}>
                            {paymentLabel}
                          </span>
                          {canManagePendingMidtrans && (
                            <OrderCountdown
                              compact
                              expiresAt={order.payment_expires_at}
                              createdAt={order.created_at}
                              onExpired={() => void handleExpiredOrder(order.order_code)}
                            />
                          )}
                        </div>
                        <p className="text-sm mt-2 break-words" style={{ color: "var(--text-secondary)" }}>
                          {firstItem}{itemCount > 1 ? ` +${itemCount - 1} lainnya` : ""}
                        </p>
                        {needsPaymentFollowUp && (
                          <p className="mt-1 flex items-center gap-1 text-sm font-semibold text-amber-700 dark:text-amber-400">
                            <AlertTriangle size={11} />
                            Perlu tindak lanjut pembayaran
                          </p>
                        )}
                        <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
                          {new Date(order.created_at).toLocaleDateString("id-ID", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                        </p>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <p className="text-sm font-bold text-red-600 dark:text-red-400 tabular-nums">
                          {formatRupiah(order.total)}
                        </p>
                        <ChevronRight size={14} className="ml-auto mt-1 opacity-30" style={{ color: "var(--text-secondary)" }} />
                      </div>
                    </div>
                  </Link>

                  {canManagePendingMidtrans && (
                    <div
                      className="flex flex-wrap items-center justify-end gap-2 border-t px-3.5 py-2.5"
                      style={{
                        backgroundColor: "var(--bg-secondary)",
                        borderColor: "var(--border-subtle)",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setCancelTargetCode(order.order_code)}
                        disabled={Boolean(continuingCode)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 transition-colors hover:border-red-300 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-800/70 dark:bg-slate-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
                      >
                        <XCircle size={13} />
                        <span>{tOrders("cancelOrder")}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleContinuePayment(order.order_code)}
                        disabled={Boolean(continuingCode)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0EA5A0] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#0D9E98] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {isContinuing ? (
                          <>
                            <Loader2 size={13} className="animate-spin" />
                            <span>{tOrders("continuingPayment")}</span>
                          </>
                        ) : (
                          <>
                            <CreditCard size={13} />
                            <span>{tOrders("continuePayment")}</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <CancelOrderModal
        open={Boolean(cancelTargetCode)}
        orderCode={cancelTargetCode ?? ""}
        onClose={() => setCancelTargetCode(null)}
        onCompleted={(decision) => void handleCancelCompleted(decision)}
      />
    </div>
  );
}
