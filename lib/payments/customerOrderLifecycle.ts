import type { MidtransCancelOutcome } from "@/lib/midtrans";
import { getSafeMidtransRedirectUrl } from "@/lib/payments/midtransInitialization";
import type { ValidatedMidtransInquiry } from "@/lib/payments/midtransInquiry";
import {
  isAbandonedSnapExpired,
  reconcileSinglePendingMidtransOrder,
  type ApplyNotificationInput,
  type SingleOrderReconcileDependencies,
  type StaleMidtransOrderCandidate,
} from "@/lib/payments/orderExpirySweeper";

export interface CustomerLifecycleOrder extends StaleMidtransOrderCandidate {
  user_id: string | null;
  midtrans_redirect_url: string | null;
}

export type ContinuePaymentOutcome =
  | "ready"
  | "expired"
  | "already_paid"
  | "not_payable"
  | "needs_regeneration"
  | "error";

export interface ContinuePaymentDecision {
  success: boolean;
  outcome: ContinuePaymentOutcome;
  message: string;
  redirectUrl?: string;
}

export type CancelOrderOutcome =
  | "cancelled"
  | "already_cancelled"
  | "already_paid"
  | "not_cancellable"
  | "transient_error"
  | "error";

export interface CancelOrderDecision {
  success: boolean;
  outcome: CancelOrderOutcome;
  message: string;
}

export interface ContinuePaymentDependencies {
  now?: () => number;
  isProduction: boolean;
  reconcileDeps: SingleOrderReconcileDependencies;
}

export interface CancelOrderDependencies {
  now?: () => number;
  inquireOrder(order: StaleMidtransOrderCandidate): Promise<ValidatedMidtransInquiry>;
  cancelMidtrans(orderCode: string): Promise<{ outcome: MidtransCancelOutcome; httpStatus: number | null }>;
  applyNotification(
    input: ApplyNotificationInput,
  ): Promise<{ applied: boolean; errorCode: string | null }>;
  cancelLocalOrder(params: {
    orderCode: string;
    userId: string;
    cancelReason: string | null;
  }): Promise<{ outcome: string | null; errorCode: string | null }>;
}

/**
 * Orkestrasi "Lanjutkan Pembayaran":
 * - Cek apakah pesanan masih pending & belum kedaluwarsa.
 * - Jika sudah melewati payment_expires_at, lakukan lazy expiration / rekonsiliasi
 *   menggunakan helper bersama reconcileSinglePendingMidtransOrder.
 */
export async function executeContinueOrderPayment(
  order: CustomerLifecycleOrder,
  deps: ContinuePaymentDependencies,
): Promise<ContinuePaymentDecision> {
  if (order.payment_status === "paid") {
    return {
      success: false,
      outcome: "already_paid",
      message: "Pesanan ini sudah terkonfirmasi lunas.",
    };
  }

  if (
    order.payment_method !== "midtrans" ||
    order.status !== "pending" ||
    order.payment_status !== "pending" ||
    order.midtrans_init_state === "compensated"
  ) {
    return {
      success: false,
      outcome: "not_payable",
      message: "Pesanan ini sudah tidak dapat dibayar.",
    };
  }

  const nowMs = deps.now ? deps.now() : Date.now();
  const isExpiredLocally = isAbandonedSnapExpired(order, nowMs, { bufferMs: 0 });

  if (isExpiredLocally && order.midtrans_init_state === "ready") {
    const reconciled = await reconcileSinglePendingMidtransOrder(
      order,
      deps.reconcileDeps,
      { nowMs, abandonedBufferMs: 0 },
    );

    if (reconciled === "recovered_paid") {
      return {
        success: false,
        outcome: "already_paid",
        message: "Pembayaran Anda sudah terkonfirmasi lunas.",
      };
    }

    if (
      reconciled === "expired_and_restored" ||
      reconciled === "abandoned_snap_expired"
    ) {
      return {
        success: false,
        outcome: "expired",
        message:
          "Batas waktu pembayaran telah berakhir. Pesanan dibatalkan secara otomatis dan stok telah dikembalikan.",
      };
    }

    if (reconciled !== "still_pending") {
      return {
        success: false,
        outcome: "error",
        message:
          "Status pembayaran belum dapat dipastikan saat ini. Silakan muat ulang halaman atau coba beberapa saat lagi.",
      };
    }
  }

  if (order.midtrans_init_state === "idle") {
    return {
      success: false,
      outcome: "needs_regeneration",
      message: "Tautan pembayaran belum dibuat.",
    };
  }

  const redirectUrl = getSafeMidtransRedirectUrl(
    order.midtrans_redirect_url,
    deps.isProduction,
  );
  if (!redirectUrl) {
    return {
      success: false,
      outcome: "error",
      message: "Tautan pembayaran tidak tersedia. Silakan hubungi tim kami.",
    };
  }

  return {
    success: true,
    outcome: "ready",
    message: "Mengarahkan ke halaman pembayaran.",
    redirectUrl,
  };
}

/**
 * Orkestrasi "Batalkan Pesanan" oleh pelanggan:
 * - Verifikasi status aktual di Midtrans terlebih dahulu (mencegah batal pada transaksi lunas).
 * - Panggil Midtrans Cancel API jika status di Midtrans pending.
 * - Tangani 404 (not_found pada #/payment-list) sebagai kondisi normal.
 * - Jalankan pembatalan lokal atomik & idempoten (restore stok sekali).
 */
export async function executeCancelCustomerOrder(
  order: CustomerLifecycleOrder,
  userId: string,
  rawReason: string | null | undefined,
  deps: CancelOrderDependencies,
): Promise<CancelOrderDecision> {
  if (order.payment_status === "paid" || order.payment_status === "refunded") {
    return {
      success: false,
      outcome: "already_paid",
      message:
        "Pembayaran Anda sudah terkonfirmasi lunas, sehingga pesanan tidak dapat dibatalkan.",
    };
  }

  if (order.status === "cancelled") {
    return {
      success: true,
      outcome: "already_cancelled",
      message: "Pesanan ini sudah dibatalkan sebelumnya.",
    };
  }

  if (order.status !== "pending" || order.payment_status !== "pending") {
    return {
      success: false,
      outcome: "not_cancellable",
      message: "Pesanan yang sedang diproses atau dikirim tidak dapat dibatalkan.",
    };
  }

  const nowMs = deps.now ? deps.now() : Date.now();
  const hasMidtransRef =
    order.payment_method === "midtrans" &&
    order.midtrans_init_state === "ready" &&
    Boolean(order.midtrans_order_id) &&
    order.midtrans_order_id === order.order_code;

  if (hasMidtransRef) {
    const inquiry = await deps.inquireOrder(order);

    // 1. Jika ternyata sudah terlanjur lunas di Midtrans -> sinkronkan ke paid & tolak batal
    if (inquiry.actionableIntent === "success" && inquiry.providerStatus) {
      await deps.applyNotification({
        orderCode: order.order_code,
        transactionStatus: inquiry.providerStatus,
        paidAt: inquiry.paidAt ?? new Date(nowMs).toISOString(),
        paymentType: inquiry.paymentType ?? null,
      });
      return {
        success: false,
        outcome: "already_paid",
        message:
          "Pembayaran Anda sudah terkonfirmasi lunas, sehingga pesanan tidak dapat dibatalkan.",
      };
    }

    // 2. Jika masih pending aktif di Midtrans -> panggil Midtrans Cancel API
    if (inquiry.result.category === "pending") {
      const cancelRes = await deps.cancelMidtrans(order.order_code);

      if (cancelRes.outcome === "precondition_failed") {
        // 412 bisa berarti baru saja lunas atau baru saja expire -> cek ulang status Midtrans
        const recheck = await deps.inquireOrder(order);
        if (recheck.actionableIntent === "success" && recheck.providerStatus) {
          await deps.applyNotification({
            orderCode: order.order_code,
            transactionStatus: recheck.providerStatus,
            paidAt: recheck.paidAt ?? new Date(nowMs).toISOString(),
            paymentType: recheck.paymentType ?? null,
          });
          return {
            success: false,
            outcome: "already_paid",
            message:
              "Pembayaran Anda sudah terkonfirmasi lunas, sehingga pesanan tidak dapat dibatalkan.",
          };
        }
        if (
          recheck.actionableIntent !== "failure" &&
          recheck.result.category !== "not_found"
        ) {
          return {
            success: false,
            outcome: "transient_error",
            message:
              "Status transaksi sedang berubah di penyedia pembayaran. Silakan coba lagi beberapa saat.",
          };
        }
      } else if (cancelRes.outcome === "transient_error") {
        return {
          success: false,
          outcome: "transient_error",
          message:
            "Gagal menghubungi penyedia pembayaran untuk membatalkan transaksi. Silakan coba lagi.",
        };
      }
      // "cancelled" dan "not_found" -> lanjut ke pembatalan lokal
    } else if (
      inquiry.result.category !== "not_found" &&
      inquiry.actionableIntent !== "failure"
    ) {
      // Error jaringan / timeout / anomali -> fail-closed agar tidak terjadi konflik uang vs stok
      return {
        success: false,
        outcome: "transient_error",
        message:
          "Status pembayaran belum dapat diverifikasi saat ini. Silakan coba lagi beberapa saat.",
      };
    }
    // Catatan: category === "not_found" (404 di #/payment-list) atau actionableIntent === "failure"
    // langsung lanjut ke pembatalan lokal atomik.
  }

  const trimmedReason = rawReason?.trim() ? rawReason.trim().slice(0, 300) : null;
  const localResult = await deps.cancelLocalOrder({
    orderCode: order.order_code,
    userId,
    cancelReason: trimmedReason,
  });

  if (localResult.errorCode) {
    return {
      success: false,
      outcome: "error",
      message: "Gagal membatalkan pesanan di sistem. Silakan coba lagi.",
    };
  }

  switch (localResult.outcome) {
    case "cancelled":
      return {
        success: true,
        outcome: "cancelled",
        message: "Pesanan berhasil dibatalkan dan stok telah dikembalikan.",
      };
    case "already_cancelled":
      return {
        success: true,
        outcome: "already_cancelled",
        message: "Pesanan ini sudah dibatalkan sebelumnya.",
      };
    case "already_paid":
      return {
        success: false,
        outcome: "already_paid",
        message:
          "Pembayaran Anda sudah terkonfirmasi lunas, sehingga pesanan tidak dapat dibatalkan.",
      };
    case "not_cancellable":
      return {
        success: false,
        outcome: "not_cancellable",
        message: "Pesanan dengan status saat ini tidak dapat dibatalkan.",
      };
    default:
      return {
        success: false,
        outcome: "error",
        message: "Pesanan tidak ditemukan atau tidak dapat dibatalkan.",
      };
  }
}
