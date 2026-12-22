// Server-only: asisten AI analitik untuk Panel Admin (/admin).
// Hanya boleh dipanggil setelah verifikasi sesi & RBAC admin yang sah di sisi server.

import { cookies } from "next/headers";
import { GoogleGenAI } from "@google/genai";
import { createClient } from "@/utils/supabase/server";
import { hasCapability, ROLE_LABELS } from "@/lib/admin-permissions";
import type { AdminUser } from "@/lib/admin-sections";
import type { ChatHistoryItem } from "@/lib/validations/chatSchema";

const MODEL = process.env.GEMINI_CHAT_MODEL?.trim() || "gemini-3.1-flash-lite";

export const ADMIN_FALLBACK_REPLY =
  "Mohon maaf, Asisten Analitik Admin sedang mengalami gangguan sementara. Silakan coba lagi beberapa saat.";

function formatRupiah(value: number): string {
  return `Rp ${Math.round(value).toLocaleString("id-ID")}`;
}

function extractSearchTerms(message: string): string[] {
  const stopWords = new Set([
    "cek", "stok", "sisa", "produk", "komponen", "berapa", "yang", "dan", "atau",
    "untuk", "dari", "bulan", "ini", "lalu", "hari", "minggu", "tahun", "omzet",
    "penjualan", "pendapatan", "transaksi", "pelanggan", "rata", "paling", "laris",
    "menipis", "habis", "rfq", "pesanan", "pending", "masih", "ada", "apa", "saja",
    "tolong", "tampilkan", "ringkasan", "sku", "varian", "dengan", "pada", "status",
  ]);
  return message
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !stopWords.has(w))
    .slice(0, 4);
}

interface OrderAnalyticsRow {
  id: string;
  order_code: string;
  customer_name: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  total: number;
  status: string;
  payment_status: string | null;
  created_at: string;
}

interface OrderItemAnalyticsRow {
  order_id: string;
  product_name: string;
  sku: string | null;
  quantity: number;
  unit_price: number;
}

interface StockProductRow {
  id: string;
  name: string;
  sku: string | null;
  brand: string | null;
  product_type: string;
  stock: number | null;
  low_stock_threshold: number | null;
  price: number | null;
}

interface StockVariantRow {
  id: string;
  product_id: string;
  label: string;
  sku: string | null;
  stock: number;
  price_override: number | null;
}

async function buildAdminLiveContext(admin: AdminUser, userMessage: string): Promise<string> {
  const canOperations = hasCapability(admin.role, "operations");
  const canFinancial = hasCapability(admin.role, "audit");
  const now = new Date();
  const startOfCurrentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOfPrevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);

  const lines: string[] = [
    `WAKTU SERVER: ${now.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} WIB`,
    `PENGGUNA ADMIN: ${admin.fullName || admin.email} (Peran: ${ROLE_LABELS[admin.role]})`,
    `IZIN DATA: Operasional=${canOperations ? "YA" : "TIDAK"}, Ringkasan Keuangan/Omzet=${canFinancial ? "YA" : "TIDAK"}`,
    `CATATAN HPP/MODAL: Skema database saat ini TIDAK memiliki kolom harga modal (HPP), sehingga keuntungan bersih (profit) belum dapat dihitung — hanya omzet kotor yang tersedia.`,
  ];

  if (!canOperations) {
    lines.push(
      "",
      "BATASAN PERAN: Peran akun ini tidak memiliki izin akses operasional (pesanan, stok, RFQ, pesan masuk) maupun keuangan. Jelaskan dengan sopan jika diminta data tersebut.",
    );
    return lines.join("\n");
  }

  try {
    const supabase = createClient(await cookies());

    const [ordersRes, productsRes, variantsRes, rfqRes, inquiriesRes] = await Promise.all([
      supabase
        .from("orders")
        .select("id, order_code, customer_name, customer_email, customer_phone, total, status, payment_status, created_at")
        .is("deleted_at", null)
        .gte("created_at", startOfPrevMonth.toISOString())
        .order("created_at", { ascending: false })
        .limit(500),
      supabase
        .from("products")
        .select("id, name, sku, brand, product_type, stock, low_stock_threshold, price")
        .is("deleted_at", null)
        .limit(500),
      supabase
        .from("product_variants")
        .select("id, product_id, label, sku, stock, price_override")
        .is("deleted_at", null)
        .eq("is_active", true)
        .limit(500),
      supabase
        .from("quotation_requests")
        .select("id, rfq_code, company_name, pic_name, status, created_at")
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("contact_messages")
        .select("id, full_name, company, category, is_read, created_at")
        .eq("is_read", false)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);

    const orders = (ordersRes.data ?? []) as OrderAnalyticsRow[];
    const products = (productsRes.data ?? []) as StockProductRow[];
    const variants = (variantsRes.data ?? []) as StockVariantRow[];
    const rfqs = (rfqRes.data ?? []) as {
      id: string;
      rfq_code: string;
      company_name: string | null;
      pic_name: string | null;
      status: string;
      created_at: string;
    }[];
    const unreadInquiries = (inquiriesRes.data ?? []) as {
      id: string;
      full_name: string | null;
      company: string | null;
      category: string | null;
      created_at: string;
    }[];

    // ── 1. Operational Queue ────────────────────────────────────────────────
    const pendingRfqs = rfqs.filter((r) => r.status === "pending");
    const statusCounts: Record<string, number> = {};
    const currentMonthOrders: OrderAnalyticsRow[] = [];
    const prevMonthOrders: OrderAnalyticsRow[] = [];

    for (const o of orders) {
      statusCounts[o.status] = (statusCounts[o.status] ?? 0) + 1;
      const created = new Date(o.created_at);
      if (created >= startOfCurrentMonth) {
        currentMonthOrders.push(o);
      } else {
        prevMonthOrders.push(o);
      }
    }

    const ordersNeedingAction = orders.filter(
      (o) => o.status === "pending" || o.status === "processing",
    );

    lines.push(
      "",
      "=== ANTREAN OPERASIONAL SAAT INI ===",
      `- Permintaan Penawaran (RFQ) berstatus pending: ${pendingRfqs.length} (total RFQ tercatat: ${rfqs.length})`,
      `- Pesanan perlu diproses (status pending/processing): ${ordersNeedingAction.length}`,
      `- Pesan kontak belum dibaca: ${unreadInquiries.length}`,
    );

    if (pendingRfqs.length > 0) {
      lines.push(
        "  Daftar RFQ pending terbaru: " +
          pendingRfqs
            .slice(0, 5)
            .map((r) => `${r.rfq_code} (${r.company_name || r.pic_name || "-"})`)
            .join("; "),
      );
    }
    if (ordersNeedingAction.length > 0) {
      lines.push(
        "  Daftar pesanan pending/processing terbaru: " +
          ordersNeedingAction
            .slice(0, 5)
            .map((o) => `${o.order_code} [${o.status}/${o.payment_status || "-"}] ${o.customer_name || "-"}`)
            .join("; "),
      );
    }

    // ── 2. Sales & Financial Summary (RBAC: audit capability only) ──────────
    if (canFinancial) {
      const paidCurrent = currentMonthOrders.filter((o) => o.payment_status === "paid");
      const paidPrev = prevMonthOrders.filter((o) => o.payment_status === "paid");

      const omzetCurrent = paidCurrent.reduce((sum, o) => sum + Number(o.total || 0), 0);
      const omzetPrev = paidPrev.reduce((sum, o) => sum + Number(o.total || 0), 0);
      const aovCurrent = paidCurrent.length > 0 ? omzetCurrent / paidCurrent.length : 0;

      const uniqueCustomers = new Set(
        paidCurrent
          .map((o) => (o.customer_email || o.customer_phone || o.customer_name || o.id).trim().toLowerCase())
          .filter(Boolean),
      );
      const revPerCustomer =
        uniqueCustomers.size > 0 ? omzetCurrent / uniqueCustomers.size : 0;

      const monthStatusCounts: Record<string, number> = {};
      for (const o of currentMonthOrders) {
        monthStatusCounts[o.status] = (monthStatusCounts[o.status] ?? 0) + 1;
      }

      // Fetch order_items for paid current-month orders to identify top-selling items
      let topProductsSummary = "Belum ada item terjual (lunas) pada bulan berjalan.";
      if (paidCurrent.length > 0) {
        const paidIds = paidCurrent.map((o) => o.id).slice(0, 200);
        const { data: itemsData } = await supabase
          .from("order_items")
          .select("order_id, product_name, sku, quantity, unit_price")
          .in("order_id", paidIds);
        const items = (itemsData ?? []) as OrderItemAnalyticsRow[];
        const byProduct = new Map<string, { name: string; qty: number; revenue: number }>();
        for (const it of items) {
          const key = it.product_name.trim();
          const prev = byProduct.get(key) ?? { name: key, qty: 0, revenue: 0 };
          prev.qty += Number(it.quantity || 0);
          prev.revenue += Number(it.quantity || 0) * Number(it.unit_price || 0);
          byProduct.set(key, prev);
        }
        const sorted = Array.from(byProduct.values())
          .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)
          .slice(0, 5);
        if (sorted.length > 0) {
          topProductsSummary = sorted
            .map((p, i) => `${i + 1}. ${p.name} — ${p.qty} unit (${formatRupiah(p.revenue)})`)
            .join("\n  ");
        }
      }

      const growthNote =
        omzetPrev > 0
          ? `${(((omzetCurrent - omzetPrev) / omzetPrev) * 100).toFixed(1)}% dibanding bulan lalu`
          : omzetCurrent > 0
            ? "Naik dari Rp 0 pada bulan lalu"
            : "Belum ada transaksi lunas pada bulan ini maupun bulan lalu";

      lines.push(
        "",
        "=== RINGKASAN PENJUALAN & PENDAPATAN (BULAN BERJALAN vs BULAN LALU) ===",
        `- Omzet kotor bulan ini (pesanan lunas/paid): ${formatRupiah(omzetCurrent)} (${paidCurrent.length} pesanan lunas)`,
        `- Omzet kotor bulan lalu (pesanan lunas/paid): ${formatRupiah(omzetPrev)} (${paidPrev.length} pesanan lunas)`,
        `- Perbandingan bulanan: ${growthNote}`,
        `- Rata-rata nilai transaksi per pesanan (AOV) bulan ini: ${formatRupiah(aovCurrent)}`,
        `- Pelanggan unik (lunas) bulan ini: ${uniqueCustomers.size} pelanggan | Rata-rata pendapatan per pelanggan: ${formatRupiah(revPerCustomer)}`,
        `- Sebaran status seluruh pesanan bulan ini (${currentMonthOrders.length} pesanan): pending=${monthStatusCounts.pending ?? 0}, processing=${monthStatusCounts.processing ?? 0}, shipped=${monthStatusCounts.shipped ?? 0}, completed=${monthStatusCounts.completed ?? 0}, cancelled=${monthStatusCounts.cancelled ?? 0}`,
        `- Produk / komponen terlaris bulan ini:\n  ${topProductsSummary}`,
      );
    } else {
      lines.push(
        "",
        "=== RINGKASAN PENJUALAN & PENDAPATAN ===",
        "- Data omzet/keuangan tidak ditampilkan karena dibatasi untuk peran Admin / Super Admin.",
      );
    }

    // ── 3. Product & Component Stock Summary ────────────────────────────────
    const productById = new Map(products.map((p) => [p.id, p]));
    const variantsByProduct = new Map<string, StockVariantRow[]>();
    for (const v of variants) {
      const list = variantsByProduct.get(v.product_id) ?? [];
      list.push(v);
      variantsByProduct.set(v.product_id, list);
    }

    const spareparts = products.filter((p) => p.product_type === "sparepart");
    const b2bCount = products.filter((p) => p.product_type === "b2b_system").length;

    const outOfStock: string[] = [];
    const lowStock: string[] = [];

    for (const p of spareparts) {
      const pVars = variantsByProduct.get(p.id);
      const threshold = p.low_stock_threshold ?? 5;
      if (pVars && pVars.length > 0) {
        for (const v of pVars) {
          const label = `${p.name} — Varian ${v.label}${v.sku ? ` (SKU: ${v.sku})` : ""}: stok ${v.stock}`;
          if (v.stock <= 0) outOfStock.push(label);
          else if (v.stock <= threshold) lowStock.push(label);
        }
      } else {
        const s = p.stock ?? 0;
        const label = `${p.name}${p.sku ? ` (SKU: ${p.sku})` : ""}: stok ${s}`;
        if (s <= 0) outOfStock.push(label);
        else if (s <= threshold) lowStock.push(label);
      }
    }

    lines.push(
      "",
      "=== RINGKASAN STOK PRODUK & KOMPONEN ===",
      `- Total Produk Utama (B2B): ${b2bCount} | Total SKU Komponen: ${spareparts.length} (dengan ${variants.length} varian aktif)`,
      `- Komponen / varian stok habis (0): ${outOfStock.length}`,
      `- Komponen / varian stok menipis (<= ambang batas): ${lowStock.length}`,
    );

    if (outOfStock.length > 0) {
      lines.push("  Daftar stok habis (maks. 10):\n  - " + outOfStock.slice(0, 10).join("\n  - "));
    }
    if (lowStock.length > 0) {
      lines.push("  Daftar stok menipis (maks. 10):\n  - " + lowStock.slice(0, 10).join("\n  - "));
    }

    // Specific product/SKU search matching admin's question
    const searchTerms = extractSearchTerms(userMessage);
    if (searchTerms.length > 0) {
      const matched: string[] = [];
      for (const p of products) {
        const hay = `${p.name} ${p.sku ?? ""} ${p.brand ?? ""}`.toLowerCase();
        if (searchTerms.some((term) => hay.includes(term))) {
          const pVars = variantsByProduct.get(p.id);
          if (pVars && pVars.length > 0) {
            const varDesc = pVars
              .map((v) => `${v.label}${v.sku ? ` [${v.sku}]` : ""}: stok ${v.stock}`)
              .join(", ");
            matched.push(`${p.name} (${p.product_type}) — Varian: ${varDesc}`);
          } else {
            matched.push(
              `${p.name}${p.sku ? ` [SKU: ${p.sku}]` : ""} (${p.product_type}) — stok: ${p.stock ?? "N/A"}`,
            );
          }
        }
      }
      for (const v of variants) {
        const hay = `${v.label} ${v.sku ?? ""}`.toLowerCase();
        if (searchTerms.some((term) => hay.includes(term))) {
          const parent = productById.get(v.product_id);
          const entry = `${parent?.name ?? v.product_id} — Varian ${v.label}${v.sku ? ` [SKU: ${v.sku}]` : ""}: stok ${v.stock}`;
          if (!matched.includes(entry)) matched.push(entry);
        }
      }
      if (matched.length > 0) {
        lines.push(
          "",
          "=== HASIL PENCARIAN PRODUK / SKU TERKAIT PERTANYAAN ===",
          ...matched.slice(0, 12).map((m) => `- ${m}`),
        );
      }
    }
  } catch (err) {
    console.error("[admin-assistant] context_query_failed", err);
    lines.push("", "CATATAN: Sebagian data database sementara tidak dapat diambil.");
  }

  return lines.join("\n");
}

function buildAdminSystemPrompt(liveContext: string): string {
  return [
    "Kamu adalah AI Agent Analitik internal untuk Panel Admin PT Autentik Karya Analitika.",
    "Tugasmu membantu tim admin/staf menganalisis penjualan, omzet, stok produk/komponen, antrean RFQ, pesanan, dan pesan masuk secara cepat dan akurat berdasarkan data aktual Supabase di bawah ini.",
    "",
    "ATURAN WAJIB:",
    "- Gunakan HANYA data aktual dari konteks di bawah. DILARANG KERAS mengarang angka, nama produk, atau status yang tidak ada di konteks.",
    "- Jika admin menanyakan keuntungan bersih / profit / margin: tampilkan omzet kotor dari konteks dan nyatakan dengan jujur bahwa data harga modal (HPP) belum tercatat di database sehingga laba bersih belum dapat dihitung.",
    "- Gunakan format mata uang Rupiah yang rapi (contoh: Rp 1.250.000), angka terformat rapi, serta susunan poin/ringkasan yang ringkas, analitis, dan mudah dipindai.",
    "- Gunakan Bahasa Indonesia baku sesuai KBBI dan hindari singkatan internal (jangan gunakan singkatan AKA atau MIKA; gunakan PT Autentik Karya Analitika atau Autentik).",
    "- Jika data yang diminta tidak tersedia dalam konteks atau dibatasi peran akun, sampaikan secara transparan dan singkat.",
    "",
    liveContext,
  ].join("\n");
}

export async function askAdminAssistant(
  admin: AdminUser,
  message: string,
  history: ChatHistoryItem[] = [],
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error("[admin-assistant] GEMINI_API_KEY is not configured");
    return ADMIN_FALLBACK_REPLY;
  }

  try {
    const liveContext = await buildAdminLiveContext(admin, message);
    const ai = new GoogleGenAI({ apiKey });

    const contents = [
      ...history.slice(-6).map((item) => ({
        role: item.role,
        parts: [{ text: item.text }],
      })),
      { role: "user" as const, parts: [{ text: message }] },
    ];

    const response = await ai.models.generateContent({
      model: MODEL,
      contents,
      config: {
        systemInstruction: buildAdminSystemPrompt(liveContext),
        maxOutputTokens: 700,
        temperature: 0.2,
      },
    });

    const text = response.text?.trim();
    return text && text.length > 0 ? text : ADMIN_FALLBACK_REPLY;
  } catch (error) {
    console.error("[admin-assistant] provider_unavailable", {
      category:
        error instanceof Error && ["Error", "TypeError", "TimeoutError"].includes(error.name)
          ? error.name
          : "unknown",
    });
    return ADMIN_FALLBACK_REPLY;
  }
}
