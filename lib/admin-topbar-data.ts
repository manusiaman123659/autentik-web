import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { hasCapability, type CmsRole } from "@/lib/admin-permissions";

export type AdminNotificationKind = "rfq" | "order" | "inquiry";

export interface AdminNotificationItem {
  id: string;
  kind: AdminNotificationKind;
  title: string;
  subtitle: string;
  href: string;
  createdAt: string;
}

export interface AdminTopbarSummary {
  pendingRfqCount: number;
  pendingOrdersCount: number;
  unreadInquiriesCount: number;
  notifications: AdminNotificationItem[];
}

export const EMPTY_TOPBAR_SUMMARY: AdminTopbarSummary = {
  pendingRfqCount: 0,
  pendingOrdersCount: 0,
  unreadInquiriesCount: 0,
  notifications: [],
};

/**
 * Mengambil ringkasan tindak lanjut & notifikasi terbaru secara nyata dari Supabase
 * untuk Topbar Admin (menghormati RBAC role: hanya role dengan kapabilitas `operations`
 * yang membaca RFQ, pesanan, dan pesan masuk).
 */
export async function getAdminTopbarSummary(role: CmsRole): Promise<AdminTopbarSummary> {
  if (!hasCapability(role, "operations")) {
    return EMPTY_TOPBAR_SUMMARY;
  }

  try {
    const supabase = createClient(await cookies());

    const [
      rfqCountRes,
      ordersCountRes,
      inquiriesCountRes,
      rfqLatestRes,
      ordersLatestRes,
      inquiriesLatestRes,
    ] = await Promise.all([
      supabase
        .from("quotation_requests")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending")
        .is("deleted_at", null),
      supabase
        .from("orders")
        .select("id", { count: "exact", head: true })
        .in("status", ["pending", "processing"])
        .is("deleted_at", null),
      supabase
        .from("contact_messages")
        .select("id", { count: "exact", head: true })
        .eq("is_read", false),
      supabase
        .from("quotation_requests")
        .select("id, rfq_code, company_name, pic_name, created_at")
        .eq("status", "pending")
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(4),
      supabase
        .from("orders")
        .select("id, order_code, customer_name, status, payment_status, created_at")
        .in("status", ["pending", "processing"])
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(4),
      supabase
        .from("contact_messages")
        .select("id, full_name, company, category, created_at")
        .eq("is_read", false)
        .order("created_at", { ascending: false })
        .limit(4),
    ]);

    const notifications: AdminNotificationItem[] = [];

    for (const row of (rfqLatestRes.data ?? []) as {
      id: string;
      rfq_code: string;
      company_name: string | null;
      pic_name: string | null;
      created_at: string;
    }[]) {
      notifications.push({
        id: `rfq-${row.id}`,
        kind: "rfq",
        title: `RFQ ${row.rfq_code}`,
        subtitle: row.company_name || row.pic_name || "Permintaan penawaran baru",
        href: `/admin/rfq/${row.id}`,
        createdAt: row.created_at,
      });
    }

    for (const row of (ordersLatestRes.data ?? []) as {
      id: string;
      order_code: string;
      customer_name: string | null;
      status: string;
      payment_status: string | null;
      created_at: string;
    }[]) {
      const paymentLabel =
        row.payment_status === "paid" ? "Lunas · Perlu diproses" : "Menunggu pembayaran";
      notifications.push({
        id: `order-${row.id}`,
        kind: "order",
        title: `Pesanan ${row.order_code}`,
        subtitle: `${row.customer_name || "Pelanggan"} — ${paymentLabel}`,
        href: `/admin/orders/${row.id}`,
        createdAt: row.created_at,
      });
    }

    for (const row of (inquiriesLatestRes.data ?? []) as {
      id: string;
      full_name: string | null;
      company: string | null;
      category: string | null;
      created_at: string;
    }[]) {
      notifications.push({
        id: `inq-${row.id}`,
        kind: "inquiry",
        title: row.full_name || "Pesan Masuk Baru",
        subtitle: row.company
          ? `${row.company} · ${row.category === "custom_request" ? "Permintaan Khusus" : "Pesan Kontak"}`
          : row.category === "custom_request"
            ? "Permintaan Khusus"
            : "Pesan Kontak",
        href: `/admin/inquiry/${row.id}`,
        createdAt: row.created_at,
      });
    }

    notifications.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );

    return {
      pendingRfqCount: rfqCountRes.count ?? 0,
      pendingOrdersCount: ordersCountRes.count ?? 0,
      unreadInquiriesCount: inquiriesCountRes.count ?? 0,
      notifications: notifications.slice(0, 8),
    };
  } catch {
    return EMPTY_TOPBAR_SUMMARY;
  }
}
