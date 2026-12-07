import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AUTO_EXPIRE_CANCEL_REASON,
  sweepStaleMidtransOrders,
  verifyCronBearerToken,
  type StaleMidtransOrderCandidate,
  type OrderExpirySweeperDependencies,
} from "../lib/payments/orderExpirySweeper";
import type { ValidatedMidtransInquiry } from "../lib/payments/midtransInquiry";

const NOW_ISO = "2026-12-07T10:00:00.000Z";
const NOW_MS = Date.parse(NOW_ISO);

function makeOrder(
  overrides: Partial<StaleMidtransOrderCandidate> = {},
): StaleMidtransOrderCandidate {
  const code = overrides.order_code ?? "AKA-20261205-1001";
  return {
    id: "11111111-1111-4111-8111-111111111111",
    order_code: code,
    status: "pending",
    payment_status: "pending",
    payment_method: "midtrans",
    midtrans_order_id: code,
    midtrans_init_state: "ready",
    total: 250000,
    created_at: new Date(NOW_MS - 26 * 60 * 60 * 1000).toISOString(), // 26 jam lalu
    deleted_at: null,
    ...overrides,
  };
}

describe("Auto-Expire Unpaid Orders & Stock Release (lib/payments/orderExpirySweeper)", () => {
  it("membatalkan pesanan & memulihkan stok saat Midtrans menyatakan expire, serta menyertakan alasan batal", async () => {
    const rpcCalls: Array<Record<string, unknown>> = [];
    const cancelReasons: Array<{ orderId: string; reason: string }> = [];

    const deps: OrderExpirySweeperDependencies = {
      now: () => NOW_MS,
      listCandidates: async () => [makeOrder()],
      inquireOrder: async (): Promise<ValidatedMidtransInquiry> => ({
        actionableIntent: "failure",
        providerStatus: "expire",
        paymentType: "qris",
        paidAt: null,
        result: {
          success: true,
          category: "terminal_failure",
          message: "Midtrans: Transaksi telah berakhir.",
        },
      }),
      applyNotification: async (params) => {
        rpcCalls.push(params as unknown as Record<string, unknown>);
        return { applied: true, errorCode: null };
      },
      setAutoCancelReason: async (orderId, reason) => {
        cancelReasons.push({ orderId, reason });
      },
    };

    const summary = await sweepStaleMidtransOrders(deps);
    assert.equal(summary.scanned, 1);
    assert.equal(summary.expiredAndRestored, 1);
    assert.equal(summary.abandonedSnapExpired, 0);
    assert.equal(summary.recoveredPaid, 0);
    assert.equal(rpcCalls.length, 1);
    assert.equal(rpcCalls[0].orderCode, "AKA-20261205-1001");
    assert.equal(rpcCalls[0].transactionStatus, "expire");
    assert.equal(rpcCalls[0].paymentType, "qris");
    assert.deepEqual(cancelReasons, [
      {
        orderId: "11111111-1111-4111-8111-111111111111",
        reason: AUTO_EXPIRE_CANCEL_REASON,
      },
    ]);
  });

  it("menangani Snap yang ditutup tanpa pilih metode bayar (not_found): tunggu <25 jam, batalkan & pulihkan stok setelah >=25 jam", async () => {
    const freshSnapOrder = makeOrder({
      id: "22222222-2222-4222-8222-222222222222",
      order_code: "AKA-FRESH-SNAP",
      midtrans_order_id: "AKA-FRESH-SNAP",
      created_at: new Date(NOW_MS - 3 * 60 * 60 * 1000).toISOString(), // baru 3 jam
    });
    const staleSnapOrder = makeOrder({
      id: "33333333-3333-4333-8333-333333333333",
      order_code: "AKA-STALE-SNAP",
      midtrans_order_id: "AKA-STALE-SNAP",
      created_at: new Date(NOW_MS - 26 * 60 * 60 * 1000).toISOString(), // 26 jam (>25 jam)
    });

    const appliedCodes: string[] = [];
    const deps: OrderExpirySweeperDependencies = {
      now: () => NOW_MS,
      listCandidates: async () => [freshSnapOrder, staleSnapOrder],
      inquireOrder: async (): Promise<ValidatedMidtransInquiry> => ({
        result: {
          success: true,
          category: "not_found",
          message: "Belum ditemukan di Midtrans.",
        },
      }),
      applyNotification: async ({ orderCode }) => {
        appliedCodes.push(orderCode);
        return { applied: true, errorCode: null };
      },
      setAutoCancelReason: async () => {},
    };

    const summary = await sweepStaleMidtransOrders(deps);
    assert.equal(summary.scanned, 2);
    assert.equal(summary.stillPending, 1);
    assert.equal(summary.abandonedSnapExpired, 1);
    assert.deepEqual(appliedCodes, ["AKA-STALE-SNAP"]);
  });

  it("tidak pernah membatalkan pesanan yang ternyata SUDAH DIBAYAR (settlement) saat webhook terlewat, melainkan memulihkan ke paid", async () => {
    const appliedCalls: Array<Record<string, unknown>> = [];
    const cancelReasons: string[] = [];

    const deps: OrderExpirySweeperDependencies = {
      now: () => NOW_MS,
      listCandidates: async () => [makeOrder()],
      inquireOrder: async (): Promise<ValidatedMidtransInquiry> => ({
        actionableIntent: "success",
        providerStatus: "settlement",
        paymentType: "bank_transfer",
        paidAt: "2026-12-06T12:00:00.000Z",
        result: {
          success: true,
          category: "confirmed",
          message: "Midtrans: Pembayaran terkonfirmasi.",
        },
      }),
      applyNotification: async (params) => {
        appliedCalls.push(params as unknown as Record<string, unknown>);
        return { applied: true, errorCode: null };
      },
      setAutoCancelReason: async (orderId) => {
        cancelReasons.push(orderId);
      },
    };

    const summary = await sweepStaleMidtransOrders(deps);
    assert.equal(summary.recoveredPaid, 1);
    assert.equal(summary.expiredAndRestored, 0);
    assert.equal(appliedCalls[0].transactionStatus, "settlement");
    assert.equal(appliedCalls[0].paidAt, "2026-12-06T12:00:00.000Z");
    assert.equal(cancelReasons.length, 0);
  });

  it("fail-safe tidak membatalkan pesanan saat Midtrans masih pending (VA aktif) atau terjadi gangguan jaringan", async () => {
    const activeVaOrder = makeOrder({ id: "44444444-4444-4444-8444-444444444444", order_code: "AKA-VA" });
    const outageOrder = makeOrder({ id: "55555555-5555-5555-8555-555555555555", order_code: "AKA-ERR" });
    let rpcCount = 0;

    const deps: OrderExpirySweeperDependencies = {
      now: () => NOW_MS,
      listCandidates: async () => [activeVaOrder, outageOrder],
      inquireOrder: async (order): Promise<ValidatedMidtransInquiry> =>
        order.order_code === "AKA-VA"
          ? {
              providerStatus: "pending",
              result: { success: true, category: "pending", message: "Menunggu." },
            }
          : {
              result: { success: false, category: "error", message: "Timeout." },
            },
      applyNotification: async () => {
        rpcCount++;
        return { applied: true, errorCode: null };
      },
      setAutoCancelReason: async () => {},
    };

    const summary = await sweepStaleMidtransOrders(deps);
    assert.equal(rpcCount, 0);
    assert.equal(summary.stillPending, 1);
    assert.equal(summary.errors, 1);
  });

  it("memverifikasi Bearer token cron secara constant-time dan fail-closed bila secret kosong", () => {
    assert.equal(verifyCronBearerToken("Bearer rahasia-panjang-123", ""), false);
    assert.equal(verifyCronBearerToken(null, "rahasia-panjang-123"), false);
    assert.equal(verifyCronBearerToken("Bearer salah", "rahasia-panjang-123"), false);
    assert.equal(
      verifyCronBearerToken("Bearer rahasia-panjang-123", "rahasia-panjang-123"),
      true,
    );
  });
});
