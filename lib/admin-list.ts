export const ADMIN_LISTS = {
  products: { path: "/admin/produk", noun: "produk", search: "Nama, slug, merek, atau kategori", status: "publication", brand: true, lifecycle: true },
  components: { path: "/admin/sparepart", noun: "komponen", search: "Nama, SKU, slug, merek, atau kategori", status: "publication", brand: true, lifecycle: true },
  brands: { path: "/admin/merek", noun: "merek", search: "Nama, ID, atau segmen", status: "active" },
  careers: { path: "/admin/karir", noun: "lowongan lokal", search: "Judul, slug, atau departemen", status: "career" },
  inquiry: { path: "/admin/inquiry", noun: "pesan", search: "Pengirim, email, perusahaan, atau pesan", status: "read", category: true },
  leads: { path: "/admin/lead", noun: "lead", search: "Sumber, slug produk, atau halaman" },
  rfq: { path: "/admin/rfq", noun: "RFQ", search: "Kode RFQ, perusahaan, atau PIC", status: "rfq" },
  audit: { path: "/admin/riwayat", noun: "aktivitas", search: "Aksi, entitas, ID entitas, atau email pelaku" },
  staff: { path: "/admin/akses-staff", noun: "staf", search: "Nama atau email", status: "active", role: true },
  stock: { path: "/admin/stok", noun: "komponen", search: "Nama, SKU, atau kategori", brand: true },
  portfolio: { path: "/admin/portfolio", noun: "entri", search: "Judul atau organisasi", status: "publication" },
} as const;
export type AdminListKind = keyof typeof ADMIN_LISTS;
export type AdminSearchParams = Record<string, string | string[] | undefined>;
export const LIST_STATUSES = {
  publication: [["published", "Tayang"], ["draft", "Draf"]],
  active: [["active", "Aktif"], ["inactive", "Nonaktif"]],
  career: [["open", "Terbuka"], ["closed", "Ditutup"]],
  read: [["new", "Belum dibaca"], ["read", "Sudah dibaca"]],
  rfq: [["pending", "Menunggu"], ["reviewed", "Ditinjau"], ["quoted", "Penawaran terkirim"], ["rejected", "Ditolak"]],
} as const;
export interface AdminListQuery {
  q: string;
  status: string;
  brand: string;
  category: string;
  lifecycle: "current" | "archived" | "trashed";
  role: string;
  page: number;
  pageSize: number;
}
export function parseAdminListQuery(kind: AdminListKind, params: AdminSearchParams): AdminListQuery {
  const spec = ADMIN_LISTS[kind];
  const text = (key: string) => (typeof params[key] === "string" ? params[key].trim() : "");
  const status = text("status");
  const validStatus = "status" in spec && LIST_STATUSES[spec.status].some(([value]) => value === status);
  const numericPage = /^\d+$/.test(text("page")) ? Number(text("page")) : 1;
  const rawLifecycle = text("lifecycle");
  const lifecycle: AdminListQuery["lifecycle"] =
    "lifecycle" in spec && (rawLifecycle === "archived" || rawLifecycle === "trashed")
      ? rawLifecycle
      : "current";
  return {
    q: text("q").replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 120),
    status: validStatus ? status : "all",
    brand: "brand" in spec ? text("brand").slice(0, 120) : "",
    category: "category" in spec && ["general", "custom_request"].includes(text("category")) ? text("category") : "all",
    lifecycle,
    role: "role" in spec && ["super_admin", "admin", "staff", "editor"].includes(text("role")) ? text("role") : "all",
    page: Number.isSafeInteger(numericPage) ? Math.max(1, numericPage) : 1,
    pageSize: [8, 25, 50].includes(Number(text("pageSize"))) ? Number(text("pageSize")) : 8,
  };
}
export function adminListHref(kind: AdminListKind, query: AdminListQuery) {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.status !== "all") params.set("status", query.status);
  if (query.brand) params.set("brand", query.brand);
  if (query.category !== "all") params.set("category", query.category);
  if (query.lifecycle === "archived" || query.lifecycle === "trashed") params.set("lifecycle", query.lifecycle);
  if (query.role !== "all") params.set("role", query.role);
  if (query.page > 1) params.set("page", String(query.page));
  if (query.pageSize !== 8) params.set("pageSize", String(query.pageSize));
  const search = params.toString();
  return ADMIN_LISTS[kind].path + (search ? "?" + search : "");
}
export function adminListReturnHref(kind: AdminListKind | readonly AdminListKind[], value: unknown) {
  const kinds = typeof kind === "string" ? [kind] : kind;
  if (typeof value === "string" && value.length <= 4096) {
    const match = kinds.find((item) => value === ADMIN_LISTS[item].path || value.startsWith(ADMIN_LISTS[item].path + "?"));
    if (match) return adminListHref(match, parseAdminListQuery(match, Object.fromEntries(new URLSearchParams(value.split("?")[1] ?? ""))));
  }
  return ADMIN_LISTS[kinds[0]].path;
}
export interface AdminListPageMeta extends AdminListQuery {
  total: number;
  activeSuperCount?: number;
  canViewTrash?: boolean;
}
