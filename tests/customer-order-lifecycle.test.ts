import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  executeCancelCustomerOrder,
  executeContinueOrderPayment,
  type CustomerLifecycleOrder,
} from "../lib/payments/customerOrderLifecycle";
import { formatMidtransStartTime } from "../lib/midtrans";
import { isAbandonedSnapExpired } from "../lib/payments/orderExpirySweeper";
import type { ValidatedMidtransInquiry } from "../lib/payments/midtransInquiry";

const NOW_ISO = "2026-12-23T10:00:00.000Z";
const NOW_MS = Date.parse(NOW_ISO);
const USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function makeLifecycleOrder(
  overrides: Partial<CustomerLifecycleOrder> = {},
): CustomerLifecycleOrder {
  const code = overrides.order_code ?? "ORD-20261223-9001";
  return {
    id: "11111111-1111-4111-8111-111111111111",
    order_code: code,
    user_id: USER_ID,
    status: "pending",
    payment_status: "pending",
    payment_method: "midtrans",
    midtrans_order_id: code,
    midtrans_redirect_url: "https://app.sandbox.midtrans.com/snap/v4/redirection/abc-123",
    midtrans_init_state: "ready",
    total: 117500,
    created_at: new Date(NOW_MS - 30 * 60 * 1000).toISOString(), // 30 menit lalu
    payment_expires_at: new Date(NOW_MS + 90 * 60 * 1000).toISOString(), // masih 90 menit
    deleted_at: null,
    ...overrides,
  };
}

describe("Midtrans start_time formatting & payment_expires_at helper", () => {
  it("memformat start_time ke zona waktu WIB (+0700) dengan format YYYY-MM-DD HH:mm:ss +0700", () => {
    const utcDate = new Date("2026-12-23T07:08:09.000Z");
    assert.equal(formatMidtransStartTime(utcDate), "2026-12-23 14:08:09 +0700");
  });

  it("memprioritaskan payment_expires_at + buffer saat mengecek kedaluwarsa Snap yang ditinggalkan", () => {
    const order = makeLifecycleOrder({
      payment_expires_at: new Date(NOW_MS - 6 * 60 * 1000).toISOString(), // lewat 6 menit
    });
    assert.equal(isAbandonedSnapExpired(order, NOW_MS), true);

    const withinBuffer = makeLifecycleOrder({
      payment_expires_at: new Date(NOW_MS - 2 * 60 * 1000).toISOString(), // lewat 2 menit (< 5 menit buffer)
    });
    assert.equal(isAbandonedSnapExpired(withinBuffer, NOW_MS), false);
    assert.equal(isAbandonedSnapExpired(withinBuffer, NOW_MS, { bufferMs: 0 }), true);
  });
});

describe("Customer Continue Payment (executeContinueOrderPayment)", () => {
  it("mengembalikan redirectUrl tersimpan tanpa membuat pesanan baru selama belum kedaluwarsa", async () => {
    let inquired = false;
    const result = await executeContinueOrderPayment(makeLifecycleOrder(), {
      now: () => NOW_MS,
      isProduction: false,
      reconcileDeps: {
        inquireOrder: async () => {
          inquired = true;
          return { result: { success: true, category: "not_found", message: "" } };
        },
        applyNotification: async () => ({ applied: true, errorCode: null }),
        setAutoCancelReason: async () => {},
      },
    });

    assert.equal(result.success, true);
    assert.equal(result.outcome, "ready");
    assert.equal(
      result.redirectUrl,
      "https://app.sandbox.midtrans.com/snap/v4/redirection/abc-123",
    );
    assert.equal(inquired, false);
  });

  it("melakukan lazy expiration dan mengembalikan stok saat payment_expires_at sudah lewat & Midtrans 404", async () => {
    const expiredOrder = makeLifecycleOrder({
      payment_expires_at: new Date(NOW_MS - 60_000).toISOString(),
    });
    const applied: Array<Record<string, unknown>> = [];

    const result = await executeContinueOrderPayment(expiredOrder, {
      now: () => NOW_MS,
      isProduction: false,
      reconcileDeps: {
        inquireOrder: async (): Promise<ValidatedMidtransInquiry> => ({
          result: { success: true, category: "not_found", message: "Not found" },
        }),
        applyNotification: async (input) => {
          applied.push(input as unknown as Record<string, unknown>);
          return { applied: true, errorCode: null };
        },
        setAutoCancelReason: async () => {},
      },
    });

    assert.equal(result.success, false);
    assert.equal(result.outcome, "expired");
    assert.equal(applied.length, 1);
    assert.equal(applied[0].transactionStatus, "expire");
  });
});

describe("Customer Cancel Order (executeCancelCustomerOrder)", () => {
  it("membatalkan pesanan dengan aman saat Midtrans mengembalikan 404 (#/payment-list belum pilih metode)", async () => {
    let cancelMidtransCalled = false;
    const localCancelCalls: Array<Record<string, unknown>> = [];

    const result = await executeCancelCustomerOrder(
      makeLifecycleOrder(),
      USER_ID,
      "Berubah pikiran",
      {
        now: () => NOW_MS,
        inquireOrder: async (): Promise<ValidatedMidtransInquiry> => ({
          result: { success: true, category: "not_found", message: "404" },
        }),
        cancelMidtrans: async () => {
          cancelMidtransCalled = true;
          return { outcome: "cancelled", httpStatus: 200 };
        },
        applyNotification: async () => ({ applied: true, errorCode: null }),
        cancelLocalOrder: async (params) => {
          localCancelCalls.push(params as unknown as Record<string, unknown>);
          return { outcome: "cancelled", errorCode: null };
        },
      },
    );

    assert.equal(result.success, true);
    assert.equal(result.outcome, "cancelled");
    assert.equal(cancelMidtransCalled, false);
    assert.equal(localCancelCalls.length, 1);
    assert.equal(localCancelCalls[0].cancelReason, "Berubah pikiran");
  });

  it("memanggil Midtrans Cancel API lalu membatalkan lokal saat transaksi berstatus pending di Midtrans", async () => {
    const cancelMidtransCodes: string[] = [];
    let localCancelled = false;

    const result = await executeCancelCustomerOrder(
      makeLifecycleOrder(),
      USER_ID,
      null,
      {
        now: () => NOW_MS,
        inquireOrder: async (): Promise<ValidatedMidtransInquiry> => ({
          providerStatus: "pending",
          paymentType: "bank_transfer",
          result: { success: true, category: "pending", message: "Pending" },
        }),
        cancelMidtrans: async (orderCode) => {
          cancelMidtransCodes.push(orderCode);
          return { outcome: "cancelled", httpStatus: 200 };
        },
        applyNotification: async () => ({ applied: true, errorCode: null }),
        cancelLocalOrder: async () => {
          localCancelled = true;
          return { outcome: "cancelled", errorCode: null };
        },
      },
    );

    assert.equal(result.success, true);
    assert.equal(result.outcome, "cancelled");
    assert.deepEqual(cancelMidtransCodes, ["ORD-20261223-9001"]);
    assert.equal(localCancelled, true);
  });

  it("menolak pembatalan dan menyinkronkan ke lunas jika transaksi di Midtrans ternyata sudah settlement", async () => {
    const syncedPaid: Array<Record<string, unknown>> = [];
    let localCancelled = false;

    const result = await executeCancelCustomerOrder(
      makeLifecycleOrder(),
      USER_ID,
      "Berubah pikiran",
      {
        now: () => NOW_MS,
        inquireOrder: async (): Promise<ValidatedMidtransInquiry> => ({
          actionableIntent: "success",
          providerStatus: "settlement",
          paymentType: "qris",
          paidAt: NOW_ISO,
          result: { success: true, category: "confirmed", message: "Paid" },
        }),
        cancelMidtrans: async () => ({ outcome: "cancelled", httpStatus: 200 }),
        applyNotification: async (input) => {
          syncedPaid.push(input as unknown as Record<string, unknown>);
          return { applied: true, errorCode: null };
        },
        cancelLocalOrder: async () => {
          localCancelled = true;
          return { outcome: "cancelled", errorCode: null };
        },
      },
    );

    assert.equal(result.success, false);
    assert.equal(result.outcome, "already_paid");
    assert.equal(localCancelled, false);
    assert.equal(syncedPaid.length, 1);
    assert.equal(syncedPaid[0].transactionStatus, "settlement");
  });

  it("fail-closed: tidak membatalkan pesanan lokal jika terjadi gangguan jaringan saat verifikasi ke Midtrans", async () => {
    let localCancelled = false;

    const result = await executeCancelCustomerOrder(
      makeLifecycleOrder(),
      USER_ID,
      null,
      {
        now: () => NOW_MS,
        inquireOrder: async (): Promise<ValidatedMidtransInquiry> => ({
          result: { success: false, category: "error", message: "Timeout" },
        }),
        cancelMidtrans: async () => ({ outcome: "transient_error", httpStatus: null }),
        applyNotification: async () => ({ applied: true, errorCode: null }),
        cancelLocalOrder: async () => {
          localCancelled = true;
          return { outcome: "cancelled", errorCode: null };
        },
      },
    );

    assert.equal(result.success, false);
    assert.equal(result.outcome, "transient_error");
    assert.equal(localCancelled, false);
  });
});
