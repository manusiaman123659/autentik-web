"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { cancelMidtransTransaction } from "@/lib/midtrans";
import { getValidatedMidtransInquiry } from "@/lib/payments/midtransInquiry";
import {
  executeCancelCustomerOrder,
  executeContinueOrderPayment,
  type CancelOrderDecision,
  type ContinuePaymentDecision,
  type CustomerLifecycleOrder,
} from "@/lib/payments/customerOrderLifecycle";
import { isAbandonedSnapExpired } from "@/lib/payments/orderExpirySweeper";
import { reconcileSingleOrderIfNeeded } from "@/lib/payments/orderExpiryRunner";
import { regenerateMidtransPayment } from "@/lib/actions/checkout";
import { checkRateLimit } from "@/lib/rate-limit";
import { logError } from "@/lib/logger";

const LIFECYCLE_ORDER_SELECT =
  "id, order_code, user_id, status, payment_status, payment_method, midtrans_order_id, midtrans_redirect_url, midtrans_init_state, total, created_at, payment_expires_at, deleted_at";

async function loadOwnedOrder(orderCode: string) {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return { user: null, order: null, error: "unauthenticated" as const };
  }

  const { data, error } = await supabase
    .from("orders")
    .select(LIFECYCLE_ORDER_SELECT)
    .eq("order_code", orderCode)
    .eq("user_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();

  if (error || !data) {
    return { user, order: null, error: "not_found" as const };
  }

  return { user, order: data as CustomerLifecycleOrder, error: null };
}

function buildAdminReconcileDeps() {
  const admin = createAdminClient();
  return {
    inquireOrder(order: CustomerLifecycleOrder) {
      return getValidatedMidtransInquiry(order);
    },
    async applyNotification({
      orderCode,
      transactionStatus,
      paidAt,
      paymentType,
    }: {
      orderCode: string;
      transactionStatus: string;
      paidAt: string | null;
      paymentType: string | null;
    }) {
      const { data, error } = await admin.rpc("handle_midtrans_notification", {
        p_order_code: orderCode,
        p_midtrans_status: transactionStatus,
        p_payment_method: "midtrans",
        p_paid_at: paidAt,
        p_midtrans_payment_type: paymentType,
      });
      return {
        applied: data === true,
        errorCode: error?.code ?? null,
      };
    },
    async setAutoCancelReason(orderId: string, reason: string) {
      await admin
        .from("orders")
        .update({ cancel_reason: reason })
        .eq("id", orderId)
        .eq("status", "cancelled")
        .is("cancel_reason", null);
    },
  };
}

/**
 * Server Action: Lanjutkan Pembayaran untuk pesanan pending milik pelanggan.
 * Memverifikasi batas waktu kedaluwarsa (lazy expiration) sebelum mengembalikan URL Snap.
 */
export async function continueOrderPayment(
  orderCode: string,
): Promise<ContinuePaymentDecision> {
  if (!orderCode || typeof orderCode !== "string" || orderCode.trim().length === 0) {
    return { success: false, outcome: "error", message: "Kode pesanan tidak valid." };
  }

  const { user, order, error } = await loadOwnedOrder(orderCode.trim());
  if (error === "unauthenticated" || !user) {
    return {
      success: false,
      outcome: "error",
      message: "Anda harus masuk untuk melanjutkan pembayaran.",
    };
  }
  if (error === "not_found" || !order) {
    return {
      success: false,
      outcome: "not_payable",
      message: "Pesanan tidak ditemukan.",
    };
  }

  const rl = checkRateLimit(`order-continue:${user.id}`, 15, 60_000);
  if (!rl.allowed) {
    return {
      success: false,
      outcome: "error",
      message: "Terlalu banyak permintaan. Coba lagi beberapa saat.",
    };
  }

  try {
    const decision = await executeContinueOrderPayment(order, {
      isProduction: process.env.MIDTRANS_IS_PRODUCTION === "true",
      reconcileDeps: buildAdminReconcileDeps(),
    });

    if (decision.outcome === "needs_regeneration") {
      const regen = await regenerateMidtransPayment(order.order_code);
      if (regen.success && regen.redirectUrl) {
        return {
          success: true,
          outcome: "ready",
          message: "Mengarahkan ke halaman pembayaran.",
          redirectUrl: regen.redirectUrl,
        };
      }
      return {
        success: false,
        outcome: "error",
        message: regen.message || "Gagal menyiapkan tautan pembayaran.",
      };
    }

    if (decision.outcome === "expired" || decision.outcome === "already_paid") {
      revalidatePath(`/store/orders/${order.order_code}`);
      revalidatePath("/store/orders");
    }

    return decision;
  } catch (err) {
    logError("customer_orders.continue_payment", "Gagal memproses kelanjutan pembayaran.", {
      orderCode: order.order_code,
      errorType: err instanceof Error ? err.name : "UnknownError",
    });
    return {
      success: false,
      outcome: "error",
      message: "Terjadi kesalahan saat memeriksa pembayaran. Silakan coba lagi.",
    };
  }
}

/**
 * Server Action: Batalkan Pesanan pending milik pelanggan secara aman.
 * Memverifikasi status ke Midtrans, memanggil Cancel API bila pending,
 * dan mengembalikan stok secara atomik + idempoten.
 */
export async function cancelCustomerOrder(
  orderCode: string,
  reason?: string | null,
): Promise<CancelOrderDecision> {
  if (!orderCode || typeof orderCode !== "string" || orderCode.trim().length === 0) {
    return { success: false, outcome: "error", message: "Kode pesanan tidak valid." };
  }

  const { user, order, error } = await loadOwnedOrder(orderCode.trim());
  if (error === "unauthenticated" || !user) {
    return {
      success: false,
      outcome: "error",
      message: "Anda harus masuk untuk membatalkan pesanan.",
    };
  }
  if (error === "not_found" || !order) {
    return {
      success: false,
      outcome: "error",
      message: "Pesanan tidak ditemukan.",
    };
  }

  const rl = checkRateLimit(`order-cancel:${user.id}`, 10, 60_000);
  if (!rl.allowed) {
    return {
      success: false,
      outcome: "transient_error",
      message: "Terlalu banyak percobaan pembatalan. Tunggu sebentar sebelum mencoba lagi.",
    };
  }

  const admin = createAdminClient();
  const reconcileDeps = buildAdminReconcileDeps();

  try {
    const decision = await executeCancelCustomerOrder(order, user.id, reason, {
      inquireOrder: reconcileDeps.inquireOrder,
      cancelMidtrans: cancelMidtransTransaction,
      applyNotification: reconcileDeps.applyNotification,
      async cancelLocalOrder({ orderCode: code, userId, cancelReason }) {
        const { data, error: rpcErr } = await admin.rpc(
          "cancel_customer_pending_order",
          {
            p_order_code: code,
            p_user_id: userId,
            p_cancel_reason: cancelReason,
          },
        );
        const outcome =
          data && typeof data === "object" && "outcome" in data
            ? String((data as { outcome?: unknown }).outcome ?? "")
            : null;
        return {
          outcome,
          errorCode: rpcErr?.code ?? null,
        };
      },
    });

    if (
      decision.outcome === "cancelled" ||
      decision.outcome === "already_cancelled" ||
      decision.outcome === "already_paid"
    ) {
      revalidatePath(`/store/orders/${order.order_code}`);
      revalidatePath("/store/orders");
    }

    return decision;
  } catch (err) {
    logError("customer_orders.cancel", "Gagal membatalkan pesanan pelanggan.", {
      orderCode: order.order_code,
      errorType: err instanceof Error ? err.name : "UnknownError",
    });
    return {
      success: false,
      outcome: "error",
      message: "Terjadi kesalahan saat membatalkan pesanan. Silakan coba lagi.",
    };
  }
}

/**
 * Server Action: Lazy expiration untuk pesanan pending yang sudah lewat batas waktu
 * (dipanggil saat countdown mencapai 00:00:00 atau saat memuat riwayat/detail pesanan).
 */
export async function syncExpiredOrderIfNeeded(
  orderCode: string,
): Promise<{ changed: boolean; status?: string; paymentStatus?: string }> {
  if (!orderCode || typeof orderCode !== "string") return { changed: false };
  const { user, order } = await loadOwnedOrder(orderCode.trim());
  if (
    !user ||
    !order ||
    order.status !== "pending" ||
    order.payment_status !== "pending" ||
    order.payment_method !== "midtrans" ||
    order.midtrans_init_state !== "ready"
  ) {
    return { changed: false };
  }

  if (!checkRateLimit(`order-sync:${user.id}`, 15, 60_000).allowed) {
    return { changed: false };
  }

  if (!isAbandonedSnapExpired(order, Date.now(), { bufferMs: 0 })) {
    return { changed: false };
  }

  const outcome = await reconcileSingleOrderIfNeeded(order, { abandonedBufferMs: 0 });
  if (
    outcome === "expired_and_restored" ||
    outcome === "abandoned_snap_expired"
  ) {
    revalidatePath(`/store/orders/${order.order_code}`);
    revalidatePath("/store/orders");
    return { changed: true, status: "cancelled", paymentStatus: "failed" };
  }
  if (outcome === "recovered_paid") {
    revalidatePath(`/store/orders/${order.order_code}`);
    revalidatePath("/store/orders");
    return { changed: true, status: "processing", paymentStatus: "paid" };
  }

  return { changed: false };
}
