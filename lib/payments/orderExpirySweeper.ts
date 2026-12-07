import { createHash, timingSafeEqual } from "node:crypto";
import type {
  MidtransInquiryOrder,
  ValidatedMidtransInquiry,
} from "@/lib/payments/midtransInquiry";

export const DEFAULT_CANDIDATE_MIN_AGE_MS = 60 * 60 * 1000; // 1 jam (tangkap QRIS 15m yg sudah expire)
export const DEFAULT_SNAP_ABANDONED_EXPIRY_MS = 25 * 60 * 60 * 1000; // 25 jam (> masa berlaku token Snap 24 jam)
export const DEFAULT_SWEEP_BATCH_SIZE = 25;
export const MAX_SWEEP_BATCH_SIZE = 50;
export const AUTO_EXPIRE_CANCEL_REASON =
  "Otomatis dibatalkan oleh sistem karena melewati batas waktu pembayaran.";

export interface StaleMidtransOrderCandidate extends MidtransInquiryOrder {
  midtrans_init_state: string;
  created_at: string;
}

export interface ApplyNotificationInput {
  orderCode: string;
  transactionStatus: string;
  paidAt: string | null;
  paymentType: string | null;
}

export interface OrderExpirySweeperDependencies {
  now?: () => number;
  listCandidates(params: {
    cutoffIso: string;
    limit: number;
  }): Promise<StaleMidtransOrderCandidate[]>;
  inquireOrder(order: StaleMidtransOrderCandidate): Promise<ValidatedMidtransInquiry>;
  applyNotification(
    input: ApplyNotificationInput,
  ): Promise<{ applied: boolean; errorCode: string | null }>;
  setAutoCancelReason(orderId: string, reason: string): Promise<void>;
  log?: (level: "info" | "error", event: string, meta: Record<string, unknown>) => void;
}

export interface OrderExpirySweepOptions {
  minAgeMs?: number;
  snapAbandonedExpiryMs?: number;
  batchSize?: number;
}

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

    const candidates = await deps.listCandidates({ cutoffIso, limit: batchSize });
    summary.scanned = candidates.length;

    for (const order of candidates) {
      if (
        order.payment_method !== "midtrans" ||
        order.midtrans_init_state !== "ready" ||
        order.status !== "pending" ||
        order.payment_status !== "pending" ||
        order.deleted_at !== null ||
        !order.midtrans_order_id ||
        order.midtrans_order_id !== order.order_code
      ) {
        summary.skippedForReview++;
        continue;
      }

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
          summary.errors++;
          deps.log?.("error", "order_expiry.rpc_failed", {
            orderCode: order.order_code,
            providerStatus: inquiry.providerStatus,
            errorCode: rpc.errorCode,
          });
          continue;
        }
        await deps.setAutoCancelReason(order.id, AUTO_EXPIRE_CANCEL_REASON);
        summary.expiredAndRestored++;
        continue;
      }

      // 2. Pembeli menutup Snap sebelum memilih metode bayar (404 not_found di Midtrans)
      if (inquiry.result.category === "not_found") {
        const createdMs = Date.parse(order.created_at);
        if (!Number.isFinite(createdMs) || nowMs - createdMs < snapAbandonedExpiryMs) {
          // Token Snap 24 jam masih mungkin dipakai oleh pembeli -> biarkan pending
          summary.stillPending++;
          continue;
        }

        const rpc = await deps.applyNotification({
          orderCode: order.order_code,
          transactionStatus: "expire",
          paidAt: null,
          paymentType: null,
        });
        if (rpc.errorCode || !rpc.applied) {
          summary.errors++;
          deps.log?.("error", "order_expiry.abandoned_snap_rpc_failed", {
            orderCode: order.order_code,
            errorCode: rpc.errorCode,
          });
          continue;
        }
        await deps.setAutoCancelReason(order.id, AUTO_EXPIRE_CANCEL_REASON);
        summary.abandonedSnapExpired++;
        continue;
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
          summary.errors++;
          deps.log?.("error", "order_expiry.paid_recovery_rpc_failed", {
            orderCode: order.order_code,
            providerStatus: inquiry.providerStatus,
            errorCode: rpc.errorCode,
          });
          continue;
        }
        summary.recoveredPaid++;
        continue;
      }

      // 4. VA/pembayaran masih aktif menunggu di Midtrans
      if (inquiry.result.category === "pending") {
        summary.stillPending++;
        continue;
      }

      // 5. Gangguan jaringan sementara vs anomali data yang butuh review manual
      if (inquiry.result.category === "error") {
        summary.errors++;
      } else {
        summary.skippedForReview++;
      }
    }

    return summary;
  } finally {
    activeSweep = false;
  }
}
