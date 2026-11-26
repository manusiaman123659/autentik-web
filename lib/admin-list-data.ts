import "server-only";
import { cache } from "react";
import { requireCapability } from "@/lib/admin";
import { getSupabase } from "@/lib/admin-data";
import { parseAdminListQuery, type AdminListKind, type AdminListPageMeta, type AdminSearchParams } from "./admin-list";
import type { CmsCapability } from "./admin-permissions";

const SOURCES: Record<AdminListKind, { table: string; capability: CmsCapability; search: string[]; sort: string; ascending: boolean }> = {
  products: { table: "products", capability: "operations", search: ["name", "slug", "brand", "category"], sort: "sort_order", ascending: true },
  components: { table: "products", capability: "operations", search: ["name", "slug", "brand", "category", "sku"], sort: "sort_order", ascending: true },
  stock: { table: "products", capability: "operations", search: ["name", "sku", "category"], sort: "sort_order", ascending: true },
  brands: { table: "brands", capability: "content", search: ["name", "id", "segment"], sort: "sort_order", ascending: true },
  careers: { table: "careers", capability: "content", search: ["title", "slug", "department"], sort: "sort_order", ascending: true },
  inquiry: { table: "contact_messages", capability: "operations", search: ["full_name", "email", "company", "message"], sort: "created_at", ascending: false },
  leads: { table: "whatsapp_leads", capability: "operations", search: ["source", "product_slug", "page_path"], sort: "created_at", ascending: false },
  rfq: { table: "quotation_requests", capability: "operations", search: ["rfq_code", "company_name", "pic_name"], sort: "created_at", ascending: false },
  audit: { table: "audit_log", capability: "audit", search: ["action", "entity_type", "entity_id", "user_email"], sort: "created_at", ascending: false },
  staff: { table: "profiles", capability: "users", search: ["full_name", "email"], sort: "created_at", ascending: false },
  portfolio: { table: "research_portfolios", capability: "content", search: ["title", "organization_name"], sort: "sort_order", ascending: true },
};
export class AdminListReadError extends Error {
  constructor(public readonly permission = false) {
    super(permission ? "Anda tidak memiliki izin membaca data ini." : "Data belum dapat dimuat. Coba muat ulang daftar.");
    this.name = "AdminListReadError";
  }
}
export interface AdminListResult extends AdminListPageMeta {
  rows: Record<string, unknown>[];
  actorId: string;
}
export async function readAdminList(kind: AdminListKind, params: AdminSearchParams): Promise<AdminListResult> {
  const source = SOURCES[kind];
  const actor = await requireCapability(source.capability);
  const client = await getSupabase();
  const parsedFilters = parseAdminListQuery(kind, params);
  const isSuperAdmin = actor.role === "super_admin";
  const isProductLifecycleKind = kind === "products" || kind === "components";

  // Non-super_admin tidak pernah boleh melihat daftar Sampah meskipun query URL dimodifikasi manual.
  const filters = {
    ...parsedFilters,
    lifecycle:
      parsedFilters.lifecycle === "trashed" && (!isProductLifecycleKind || !isSuperAdmin)
        ? ("current" as const)
        : parsedFilters.lifecycle,
  };

  const select = kind === "rfq"
    ? "*, products!quotation_requests_product_id_fkey(name)"
    : kind === "stock"
      ? "*,variant_summary:product_variants!product_variants_product_id_fkey(count),active_variant_summary:product_variants!product_variants_product_id_fkey(count)"
      : kind === "staff"
        ? "id,email,full_name,role,is_active,created_at,updated_at"
        : "*";
  const query = (head: boolean) => {
    let builder = client.from(source.table).select(head ? "id" : select, head ? { count: "exact", head: true } : undefined);
    if (["products", "components", "stock"].includes(kind)) {
      builder = builder.eq("product_type", kind === "products" ? "b2b_system" : "sparepart");
      if (kind === "stock") {
        builder = builder.is("deleted_at", null).is("trashed_at", null);
      } else if (filters.lifecycle === "trashed") {
        builder = builder.not("deleted_at", "is", null).not("trashed_at", "is", null);
      } else if (filters.lifecycle === "archived") {
        builder = builder.not("deleted_at", "is", null).is("trashed_at", null);
      } else {
        builder = builder.is("deleted_at", null).is("trashed_at", null);
      }
    }
    if (kind === "careers" || kind === "rfq") builder = builder.is("deleted_at", null);
    if (kind === "staff") builder = builder.in("role", ["super_admin", "admin", "staff", "editor"]);
    if (kind === "stock" && !head) builder = builder.is("variant_summary.deleted_at", null).is("active_variant_summary.deleted_at", null).eq("active_variant_summary.is_active", true);
    if (filters.brand) builder = builder.eq("brand", filters.brand);
    if (filters.role !== "all") builder = builder.eq("role", filters.role);
    if (filters.status !== "all") {
      if (kind === "brands" || kind === "staff") builder = builder.eq("is_active", filters.status === "active");
      else if (kind === "inquiry") builder = builder.eq("is_read", filters.status === "read");
      else builder = builder.eq("status", filters.status);
    }
    let search = "";
    if (filters.q) {
      // Literal regex avoids PostgREST's unconditional '*' alias in LIKE patterns.
      const literal = filters.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\\/g, "\\\\").replace(/"/g, '\\"');
      search = source.search.map((column) => `${column}.imatch."${literal}"`).join(",");
    }
    if (filters.category === "custom_request") builder = builder.eq("category", "custom_request");
    if (filters.category === "general") builder = builder.or(search ? `and(or(category.eq.general,category.is.null),or(${search}))` : "category.eq.general,category.is.null");
    else if (search) builder = builder.or(search);
    return builder;
  };
  const countResult = await query(true);
  if (countResult.error || countResult.count == null) throw new AdminListReadError(countResult.error?.code === "42501");
  const total = countResult.count;
  const page = Math.min(filters.page, Math.max(1, Math.ceil(total / filters.pageSize)));
  let rows: Record<string, unknown>[] = [];
  if (total > 0) {
    const first = (page - 1) * filters.pageSize;
    const result = await query(false).order(source.sort, { ascending: source.ascending }).order("id", { ascending: true }).range(first, first + filters.pageSize - 1);
    if (result.error || !Array.isArray(result.data) || result.data.length === 0) throw new AdminListReadError(result.error?.code === "42501");
    rows = result.data as unknown as Record<string, unknown>[];
    if (kind === "stock") rows = rows.map((row) => {
      const totalVariants = Array.isArray(row.variant_summary) ? row.variant_summary[0]?.count : undefined;
      const activeVariants = Array.isArray(row.active_variant_summary) ? row.active_variant_summary[0]?.count : undefined;
      if (!Number.isSafeInteger(totalVariants) || totalVariants < 0 || !Number.isSafeInteger(activeVariants) || activeVariants < 0 || activeVariants > totalVariants) throw new AdminListReadError();
      return { ...row, variant_count: totalVariants, active_variant_count: activeVariants };
    });
    if (kind === "rfq") rows = rows.map((row) => ({ ...row, product_name: (row.products as { name?: string } | null)?.name ?? null }));
  }
  let activeSuperCount: number | undefined;
  if (kind === "staff") {
    const result = await client.from("profiles").select("id", { count: "exact", head: true }).eq("role", "super_admin").eq("is_active", true);
    if (result.error || result.count == null) throw new AdminListReadError(result.error?.code === "42501");
    activeSuperCount = result.count;
  }
  return {
    ...filters,
    page,
    total,
    rows,
    actorId: actor.id,
    ...(isProductLifecycleKind ? { canViewTrash: isSuperAdmin } : {}),
    ...(activeSuperCount === undefined ? {} : { activeSuperCount }),
  };
}
export const readAdminListDetail = cache(async (kind: "inquiry" | "rfq", id: string) => {
  await requireCapability("operations");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  const client = await getSupabase();
  let query = client.from(SOURCES[kind].table).select(kind === "rfq" ? "*, products!quotation_requests_product_id_fkey(name)" : "*").eq("id", id);
  if (kind === "rfq") query = query.is("deleted_at", null);
  const result = await query.maybeSingle();
  if (result.error) throw new AdminListReadError(result.error.code === "42501");
  if (!result.data) return null;
  const row = result.data as unknown as Record<string, unknown>;
  return kind === "rfq" ? { ...row, product_name: (row.products as { name?: string } | null)?.name ?? null } : row;
});
