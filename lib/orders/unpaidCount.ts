import type { SupabaseClient } from "@supabase/supabase-js";

export const LEGACY_UNPAID_FALLBACK_MS = 24 * 60 * 60 * 1000;
export const UNPAID_ORDERS_CHANGED_EVENT = "autentik:unpaid-orders-changed";
export const UNPAID_FOCUS_THROTTLE_MS = 30_000;

export interface UnpaidOrderCandidate {
  status: string | null;
  payment_status: string | null;
  deleted_at?: string | null;
  payment_expires_at?: string | null;
  created_at: string;
}

/**
 * Menentukan apakah sebuah pesanan merupakan tagihan belum dibayar yang masih aktif
 * (status = 'pending', payment_status = 'pending', deleted_at IS NULL, dan belum melewati
 * batas waktu bayar). Untuk pesanan lama tanpa payment_expires_at, digunakan fallback
 * created_at + 24 jam.
 */
export function isActiveUnpaidOrder(
  order: UnpaidOrderCandidate,
  nowMs = Date.now(),
): boolean {
  if (order.deleted_at !== undefined && order.deleted_at !== null) {
    return false;
  }
  if (order.status !== "pending" || order.payment_status !== "pending") {
    return false;
  }

  if (order.payment_expires_at) {
    const expiresMs = Date.parse(order.payment_expires_at);
    return Number.isFinite(expiresMs) && expiresMs > nowMs;
  }

  const createdMs = Date.parse(order.created_at);
  return Number.isFinite(createdMs) && createdMs + LEGACY_UNPAID_FALLBACK_MS > nowMs;
}

/**
 * Menghitung jumlah pesanan belum dibayar yang masih aktif dari daftar pesanan.
 */
export function countActiveUnpaidOrders(
  orders: readonly UnpaidOrderCandidate[],
  nowMs = Date.now(),
): number {
  let count = 0;
  for (const order of orders) {
    if (isActiveUnpaidOrder(order, nowMs)) {
      count += 1;
    }
  }
  return count;
}

/**
 * Memformat angka badge agar ringkas (1..9, atau 9+ bila > 9).
 */
export function formatUnpaidBadgeCount(count: number): string {
  if (count <= 0) return "0";
  return count > 9 ? "9+" : String(count);
}

/**
 * Memberi tahu komponen lintas halaman (Navbar/Dropdown) bahwa jumlah pesanan
 * belum dibayar berubah sehingga indikator diperbarui seketika tanpa refresh manual.
 */
export function notifyUnpaidOrdersChanged(count?: number): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<{ count?: number }>(UNPAID_ORDERS_CHANGED_EVENT, {
      detail: { count },
    }),
  );
}

/**
 * Berlangganan event perubahan jumlah pesanan belum dibayar.
 */
export function subscribeUnpaidOrdersChanged(
  handler: (count?: number) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const listener = (event: Event) => {
    const custom = event as CustomEvent<{ count?: number }>;
    handler(custom.detail?.count);
  };
  window.addEventListener(UNPAID_ORDERS_CHANGED_EVENT, listener);
  return () => {
    window.removeEventListener(UNPAID_ORDERS_CHANGED_EVENT, listener);
  };
}

/**
 * Kueri ringan untuk mengambil jumlah pesanan belum dibayar aktif milik user login.
 * Tidak boleh dipanggil untuk pengunjung guest (userId kosong).
 */
export async function fetchActiveUnpaidOrderCount(
  supabase: SupabaseClient,
  userId: string,
  nowMs = Date.now(),
): Promise<number> {
  if (!userId) return 0;

  const { data, error } = await supabase
    .from("orders")
    .select("status, payment_status, payment_expires_at, created_at, deleted_at")
    .eq("user_id", userId)
    .eq("status", "pending")
    .eq("payment_status", "pending")
    .is("deleted_at", null)
    .limit(20);

  if (error || !data) return 0;
  return countActiveUnpaidOrders(data as UnpaidOrderCandidate[], nowMs);
}
