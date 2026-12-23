import "server-only";

import { createAdminClient } from "@/utils/supabase/admin";
import { getValidatedMidtransInquiry } from "@/lib/payments/midtransInquiry";
import {
  reconcileSinglePendingMidtransOrder,
  sweepStaleMidtransOrders,
  type OrderExpirySweepOptions,
  type OrderExpirySweepSummary,
  type SingleOrderReconcileDependencies,
  type SingleOrderReconcileOutcome,
  type StaleMidtransOrderCandidate,
} from "@/lib/payments/orderExpirySweeper";

const ORDER_SWEEP_SELECT =
  "id, order_code, status, payment_status, payment_method, midtrans_order_id, midtrans_init_state, total, created_at, payment_expires_at, deleted_at";

const INITIAL_BOOT_DELAY_MS = 60_000; // 60 detik setelah container siap
const SWEEP_INTERVAL_MS = 30 * 60_000; // setiap 30 menit

declare global {
  var __akaOrderExpirySchedulerStarted: boolean | undefined;
}

function logSweeper(
  level: "info" | "error",
  event: string,
  meta: Record<string, unknown>,
) {
  const payload = JSON.stringify({
    ts: new Date().toISOString(),
    event,
    ...meta,
  });
  if (level === "error") console.error(payload);
  else console.log(payload);
}

function buildProductionSingleOrderDeps(): SingleOrderReconcileDependencies {
  const admin = createAdminClient();
  return {
    inquireOrder(order) {
      return getValidatedMidtransInquiry(order);
    },
    async applyNotification({
      orderCode,
      transactionStatus,
      paidAt,
      paymentType,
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
    async setAutoCancelReason(orderId, reason) {
      const { error } = await admin
        .from("orders")
        .update({ cancel_reason: reason })
        .eq("id", orderId)
        .eq("status", "cancelled")
        .is("cancel_reason", null);

      if (error) {
        logSweeper("error", "order_expiry.cancel_reason_failed", {
          orderId,
          code: error.code ?? "unknown",
        });
      }
    },
    log: logSweeper,
  };
}

/**
 * Lazy expiration untuk satu pesanan pending Midtrans yang sudah melewati
 * payment_expires_at (menggunakan helper rekonsiliasi yang sama dengan sweeper).
 */
export async function reconcileSingleOrderIfNeeded(
  order: StaleMidtransOrderCandidate,
  options: { abandonedBufferMs?: number } = {},
): Promise<SingleOrderReconcileOutcome> {
  return reconcileSinglePendingMidtransOrder(
    order,
    buildProductionSingleOrderDeps(),
    {
      abandonedBufferMs: options.abandonedBufferMs ?? 0,
    },
  );
}

/**
 * Menjalankan satu siklus rekonsiliasi pesanan Midtrans yang belum dibayar
 * menggunakan kredensial server (service_role + Midtrans Server Key).
 */
export async function runProductionOrderExpirySweep(
  options: OrderExpirySweepOptions = {},
): Promise<OrderExpirySweepSummary> {
  const admin = createAdminClient();
  const singleDeps = buildProductionSingleOrderDeps();

  const summary = await sweepStaleMidtransOrders(
    {
      async listCandidates({ cutoffIso, nowIso, limit }) {
        const { data, error } = await admin
          .from("orders")
          .select(ORDER_SWEEP_SELECT)
          .eq("payment_method", "midtrans")
          .eq("midtrans_init_state", "ready")
          .eq("status", "pending")
          .eq("payment_status", "pending")
          .is("deleted_at", null)
          .not("midtrans_order_id", "is", null)
          .or(`payment_expires_at.lte.${nowIso},created_at.lte.${cutoffIso}`)
          .order("created_at", { ascending: true })
          .limit(limit);

        if (error) {
          logSweeper("error", "order_expiry.query_failed", {
            code: error.code ?? "unknown",
          });
          return [];
        }

        return (data ?? []) as StaleMidtransOrderCandidate[];
      },
      ...singleDeps,
    },
    options,
  );

  if (
    summary.expiredAndRestored > 0 ||
    summary.abandonedSnapExpired > 0 ||
    summary.recoveredPaid > 0 ||
    summary.errors > 0
  ) {
    logSweeper("info", "order_expiry.sweep_completed", { ...summary });
  }

  return summary;
}

/**
 * Mengaktifkan penjadwal rekonsiliasi otomatis di background pada container
 * Node.js production (setiap 30 menit) tanpa menahan exit proses.
 */
export function startOrderExpirySchedulerIfEnabled(): void {
  if (globalThis.__akaOrderExpirySchedulerStarted) {
    return;
  }

  const explicitFlag = process.env.ENABLE_ORDER_EXPIRY_SWEEPER?.trim().toLowerCase();
  const isEnabled =
    explicitFlag === "true" ||
    (process.env.NODE_ENV === "production" && explicitFlag !== "false");

  if (!isEnabled) {
    return;
  }

  const hasRequiredEnv =
    Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()) &&
    Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) &&
    Boolean(process.env.MIDTRANS_SERVER_KEY?.trim());

  if (!hasRequiredEnv) {
    return;
  }

  globalThis.__akaOrderExpirySchedulerStarted = true;

  const runSafely = () => {
    runProductionOrderExpirySweep().catch((error) => {
      logSweeper("error", "order_expiry.scheduler_unexpected_error", {
        errorType: error instanceof Error ? error.name : "UnknownError",
      });
    });
  };

  const bootTimer = setTimeout(runSafely, INITIAL_BOOT_DELAY_MS);
  if (typeof bootTimer === "object" && "unref" in bootTimer) {
    bootTimer.unref();
  }

  const intervalTimer = setInterval(runSafely, SWEEP_INTERVAL_MS);
  if (typeof intervalTimer === "object" && "unref" in intervalTimer) {
    intervalTimer.unref();
  }
}
