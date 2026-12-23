import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  countActiveUnpaidOrders,
  formatUnpaidBadgeCount,
  isActiveUnpaidOrder,
  type UnpaidOrderCandidate,
} from "../lib/orders/unpaidCount";

const NOW_ISO = "2026-12-23T12:00:00.000Z";
const NOW_MS = Date.parse(NOW_ISO);

function makeCandidate(
  overrides: Partial<UnpaidOrderCandidate> = {},
): UnpaidOrderCandidate {
  return {
    status: "pending",
    payment_status: "pending",
    deleted_at: null,
    created_at: new Date(NOW_MS - 10 * 60 * 1000).toISOString(),
    payment_expires_at: new Date(NOW_MS + 110 * 60 * 1000).toISOString(),
    ...overrides,
  };
}

describe("Unpaid Pending Orders Counter (lib/orders/unpaidCount)", () => {
  it("hanya menghitung pesanan pending + payment_status pending yang belum melewati payment_expires_at", () => {
    const orders: UnpaidOrderCandidate[] = [
      makeCandidate(), // aktif
      makeCandidate({ payment_expires_at: new Date(NOW_MS + 1_000).toISOString() }), // aktif (1 detik tersisa)
      makeCandidate({ payment_expires_at: new Date(NOW_MS - 1_000).toISOString() }), // sudah kedaluwarsa
      makeCandidate({ status: "cancelled", payment_status: "failed" }), // dibatalkan
      makeCandidate({ status: "processing", payment_status: "paid" }), // sudah lunas
      makeCandidate({ deleted_at: "2026-12-23T11:00:00.000Z" }), // soft-deleted
    ];

    assert.equal(countActiveUnpaidOrders(orders, NOW_MS), 2);
  });

  it("menggunakan fallback 24 jam dari created_at bila payment_expires_at kosong (pesanan lama)", () => {
    const recentLegacy = makeCandidate({
      payment_expires_at: null,
      created_at: new Date(NOW_MS - 23 * 60 * 60 * 1000).toISOString(), // 23 jam lalu -> aktif
    });
    const expiredLegacy = makeCandidate({
      payment_expires_at: null,
      created_at: new Date(NOW_MS - 25 * 60 * 60 * 1000).toISOString(), // 25 jam lalu -> kedaluwarsa
    });

    assert.equal(isActiveUnpaidOrder(recentLegacy, NOW_MS), true);
    assert.equal(isActiveUnpaidOrder(expiredLegacy, NOW_MS), false);
    assert.equal(countActiveUnpaidOrders([recentLegacy, expiredLegacy], NOW_MS), 1);
  });

  it("memformat angka badge dengan benar (1..9 dan 9+ bila lebih dari 9)", () => {
    assert.equal(formatUnpaidBadgeCount(0), "0");
    assert.equal(formatUnpaidBadgeCount(1), "1");
    assert.equal(formatUnpaidBadgeCount(9), "9");
    assert.equal(formatUnpaidBadgeCount(10), "9+");
    assert.equal(formatUnpaidBadgeCount(25), "9+");
  });
});
