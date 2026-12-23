import { createHash, timingSafeEqual } from "node:crypto";
import type {
  MidtransInquiryOrder,
  ValidatedMidtransInquiry,
} from "@/lib/payments/midtransInquiry";

export const DEFAULT_CANDIDATE_MIN_AGE_MS = 60 * 60 * 1000; // 1 jam (tangkap QRIS 15m yg sudah expire)
export const DEFAULT_SNAP_ABANDONED_EXPIRY_MS = 25 * 60 * 60 * 1000; // 25 jam (fallback pesanan lama tanpa payment_expires_at)
export const DEFAULT_ABANDONED_SNAP_BUFFER_MS = 5 * 60 * 1000; // 5 menit buffer setelah payment_expires_at
export const DEFAULT_SWEEP_BATCH_SIZE = 25;
export const MAX_SWEEP_BATCH_SIZE = 50;
export const AUTO_EXPIRE_CANCEL_REASON =
  "Otomatis dibatalkan oleh sistem karena melewati batas waktu pembayaran.";

export interface StaleMidtransOrderCandidate extends MidtransInquiryOrder {
  midtrans_init_state: string;
  created_at: string;
  payment_expires_at?: string | null;
}

export interface ApplyNotificationInput {
  orderCode: string;
  transactionStatus: string;
  paidAt: string | null;
  paymentType: string | null;
}

export interface SingleOrderReconcileDependencies {
  now?: () => number;
  inquireOrder(order: StaleMidtransOrderCandidate): Promise<ValidatedMidtransInquiry>;
  applyNotification(
    input: ApplyNotificationInput,
  ): Promise<{ applied: boolean; errorCode: string | null }>;
  setAutoCancelReason(orderId: string, reason: string): Promise<void>;
  log?: (level: "info" | "error", event: string, meta: Record<string, unknown>) => void;
}

export interface OrderExpirySweeperDependencies extends SingleOrderReconcileDependencies {
  listCandidates(params: {
    cutoffIso: string;
    nowIso: string;
    limit: number;
  }): Promise<StaleMidtransOrderCandidate[]>;
}

export interface OrderExpirySweepOptions {
  minAgeMs?: number;
  snapAbandonedExpiryMs?: number;
  abandonedBufferMs?: number;
  batchSize?: number;
}

export type SingleOrderReconcileOutcome =
  | "expired_and_restored"
  | "abandoned_snap_expired"
  | "recovered_paid"
  | "still_pending"
  | "skipped_for_review"
  | "error";

export interface OrderExpirySweepSummary {
  skippedConcurrent: boolean;
  scanned: number;
  expiredAndRestored: number;
  abandonedSnapExpired: number;
  recoveredPaid: number;
  stillPending: number;
  skippedForReview: number;
  errors: number;
}

let activeSweep = false;

/**
 * Menentukan apakah sesi Snap yang belum memilih metode bayar (404 di Midtrans)
 * sudah melewati batas kedaluwarsa. Memprioritaskan payment_expires_at (+ buffer)
 * bila tersedia, dan fallback ke created_at + 25 jam untuk pesanan lama.
 */
export function isAbandonedSnapExpired(
  order: { payment_expires_at?: string | null; created_at: string },
  nowMs: number,
  options: {
    fallbackExpiryMs?: number;
    bufferMs?: number;
  } = {},
): boolean {
  const bufferMs = Math.max(0, options.bufferMs ?? DEFAULT_ABANDONED_SNAP_BUFFER_MS);
  if (order.payment_expires_at) {
    const expiresMs = Date.parse(order.payment_expires_at);
    if (Number.isFinite(expiresMs)) {
      return nowMs >= expiresMs + bufferMs;
    }
  }

  const fallbackExpiryMs = options.fallbackExpiryMs ?? DEFAULT_SNAP_ABANDONED_EXPIRY_MS;
  const createdMs = Date.parse(order.created_at);
  return Number.isFinite(createdMs) && nowMs - createdMs >= fallbackExpiryMs;
}

/**
 * Helper bersama untuk merekonsiliasi satu pesanan pending Midtrans.
 * Dipakai seragam oleh batch sweeper (orderExpirySweeper) maupun lazy expiration
 * saat halaman detail/riwayat dibuka atau tombol Lanjutkan Pembayaran diklik.
 */
export async function reconcileSinglePendingMidtransOrder(
  order: StaleMidtransOrderCandidate,
  deps: SingleOrderReconcileDependencies,
  options: {
    nowMs?: number;
    snapAbandonedExpiryMs?: number;
    abandonedBufferMs?: number;
  } = {},
): Promise<SingleOrderReconcileOutcome> {
  if (
    order.payment_method !== "midtrans" ||
    order.midtrans_init_state !== "ready" ||
    order.status !== "pending" ||
    order.payment_status !== "pending" ||
    order.deleted_at !== null ||
    !order.midtrans_order_id ||
    order.midtrans_order_id !== order.order_code
  ) {
    return "skipped_for_review";
  }

  const nowMs = options.nowMs ?? (deps.now ? deps.now() : Date.now());
  const inquiry = await deps.inquireOrder(order);

  // 1. Midtrans menyatakan gagal/kedaluwarsa -> batalkan & pulihkan stok
  if (inquiry.actionableIntent === "failure" && inquiry.providerStatus) {
    const rpc = await deps.applyNotification({
      orderCode: order.order_code,
      transactionStatus: inquiry.providerStatus,
      paidAt: null,
      paymentType: inquiry.paymentType ?? null,
    });
    if (rpc.errorCode || !rpc.applied) {
      deps.log?.("error", "order_expiry.rpc_failed", {
        orderCode: order.order_code,
        providerStatus: inquiry.providerStatus,
        errorCode: rpc.errorCode,
      });
      return "error";
    }
    await deps.setAutoCancelReason(order.id, AUTO_EXPIRE_CANCEL_REASON);
    return "expired_and_restored";
  }

  // 2. Pembeli menutup Snap sebelum memilih metode bayar (404 not_found di Midtrans)
  if (inquiry.result.category === "not_found") {
    const expired = isAbandonedSnapExpired(order, nowMs, {
      fallbackExpiryMs: options.snapAbandonedExpiryMs,
      bufferMs: options.abandonedBufferMs,
    });
    if (!expired) {
      return "still_pending";
    }

    const rpc = await deps.applyNotification({
      orderCode: order.order_code,
      transactionStatus: "expire",
      paidAt: null,
      paymentType: null,
    });
    if (rpc.errorCode || !rpc.applied) {
      deps.log?.("error", "order_expiry.abandoned_snap_rpc_failed", {
        orderCode: order.order_code,
        errorCode: rpc.errorCode,
      });
      return "error";
    }
    await deps.setAutoCancelReason(order.id, AUTO_EXPIRE_CANCEL_REASON);
    return "abandoned_snap_expired";
  }

  // 3. Ternyata pembeli SUDAH membayar (settlement/capture) namun webhook sempat gagal
  if (inquiry.actionableIntent === "success" && inquiry.providerStatus) {
    const rpc = await deps.applyNotification({
      orderCode: order.order_code,
      transactionStatus: inquiry.providerStatus,
      paidAt: inquiry.paidAt ?? new Date(nowMs).toISOString(),
      paymentType: inquiry.paymentType ?? null,
    });
    if (rpc.errorCode || !rpc.applied) {
      deps.log?.("error", "order_expiry.paid_recovery_rpc_failed", {
        orderCode: order.order_code,
        providerStatus: inquiry.providerStatus,
        errorCode: rpc.errorCode,
      });
      return "error";
    }
    return "recovered_paid";
  }

  // 4. VA/pembayaran masih aktif menunggu di Midtrans
  if (inquiry.result.category === "pending") {
    return "still_pending";
  }

  // 5. Gangguan jaringan sementara vs anomali data yang butuh review manual
  return inquiry.result.category === "error" ? "error" : "skipped_for_review";
}

/**
 * Verifikasi Bearer secret secara constant-time (SHA-256 digest comparison).
 * Fail-closed bila secret belum dikonfigurasi atau header kosong.
 */
export function verifyCronBearerToken(
  authorizationHeader: string | null | undefined,
  expectedSecret: string | null | undefined,
): boolean {
  const secret = expectedSecret?.trim() ?? "";
  if (secret.length < 16 || !authorizationHeader) {
    return false;
  }

  const match = authorizationHeader.match(/^Bearer\s+(\S+)$/i);
  if (!match?.[1]) {
    return false;
  }

  const incomingDigest = createHash("sha256").update(match[1]).digest();
  const expectedDigest = createHash("sha256").update(secret).digest();
  return timingSafeEqual(incomingDigest, expectedDigest);
}

/**
 * Menyapu pesanan Midtrans berstatus pending yang lewat batas waktu dengan
 * memverifikasi status aktual ke Midtrans terlebih dahulu sebelum membatalkan
 * dan mengembalikan stok produk/varian via RPC handle_midtrans_notification.
 */
export async function sweepStaleMidtransOrders(
  deps: OrderExpirySweeperDependencies,
  options: OrderExpirySweepOptions = {},
): Promise<OrderExpirySweepSummary> {
  const summary: OrderExpirySweepSummary = {
    skippedConcurrent: false,
    scanned: 0,
    expiredAndRestored: 0,
    abandonedSnapExpired: 0,
    recoveredPaid: 0,
    stillPending: 0,
    skippedForReview: 0,
    errors: 0,
  };

  if (activeSweep) {
    summary.skippedConcurrent = true;
    return summary;
  }

  activeSweep = true;
  try {
    const nowMs = deps.now ? deps.now() : Date.now();
    const minAgeMs = Math.max(60_000, options.minAgeMs ?? DEFAULT_CANDIDATE_MIN_AGE_MS);
    const snapAbandonedExpiryMs = Math.max(
      minAgeMs,
      options.snapAbandonedExpiryMs ?? DEFAULT_SNAP_ABANDONED_EXPIRY_MS,
    );
    const batchSize = Math.min(
      MAX_SWEEP_BATCH_SIZE,
      Math.max(1, options.batchSize ?? DEFAULT_SWEEP_BATCH_SIZE),
    );
    const cutoffIso = new Date(nowMs - minAgeMs).toISOString();
    const nowIso = new Date(nowMs).toISOString();

    const candidates = await deps.listCandidates({
      cutoffIso,
      nowIso,
      limit: batchSize,
    });
    summary.scanned = candidates.length;

    for (const order of candidates) {
      const outcome = await reconcileSinglePendingMidtransOrder(order, deps, {
        nowMs,
        snapAbandonedExpiryMs,
        abandonedBufferMs: options.abandonedBufferMs,
      });

      switch (outcome) {
        case "expired_and_restored":
          summary.expiredAndRestored++;
          break;
        case "abandoned_snap_expired":
          summary.abandonedSnapExpired++;
          break;
        case "recovered_paid":
          summary.recoveredPaid++;
          break;
        case "still_pending":
          summary.stillPending++;
          break;
        case "error":
          summary.errors++;
          break;
        default:
          summary.skippedForReview++;
          break;
      }
    }

    return summary;
  } finally {
    activeSweep = false;
  }
}
