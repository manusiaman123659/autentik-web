"use client";

import type { DraftIdentity } from "./admin-draft-recovery";
import { hasCapability, isCmsRole } from "./admin-permissions";

export type DraftSourceResult = { status: "ok"; record: Record<string, unknown>; children: Record<string, unknown[]>; version?: string }
  | { status: "missing" | "denied" | "unavailable" | "identity-changed" | "identity-unverified" };

export async function readAdminDraftSource(identity: DraftIdentity, ownerId: string): Promise<DraftSourceResult> {
  const tables = { "product-b2b": "products", "product-component": "products", translation: "products", career: "careers", brand: "brands", team: "team_members", group: "group_companies", partner: "partners", distribution: "distribution_entities" } as const;
  if (!Object.hasOwn(tables, identity.kind)) return { status: "unavailable" };
  if (!ownerId) return { status: "identity-unverified" };
  try {
    const { createClient } = await import("@/utils/supabase/client");
    const client = createClient();
    {
      let auth;
      try { auth = await client.auth.getUser(); } catch { return { status: "identity-unverified" }; }
      if (auth.error && (!auth.error.status || auth.error.status >= 500)) return { status: "identity-unverified" };
      if (!auth.data.user || auth.data.user.id !== ownerId) return { status: "identity-changed" };
      const profile = await client.from("profiles").select("id,role,is_active").eq("id", ownerId).maybeSingle();
      if (profile.error || !profile.data || typeof profile.data.id !== "string" || typeof profile.data.is_active !== "boolean" || typeof profile.data.role !== "string") return { status: "identity-unverified" };
      if (profile.data.id !== ownerId || !profile.data.is_active || !isCmsRole(profile.data.role)) return { status: "identity-changed" };
      const capability = identity.kind === "translation" || identity.kind.startsWith("product-") ? "operations" : "content";
      if (!hasCapability(profile.data.role, capability)) return { status: "denied" };
      if (!identity.recordId) return { status: "ok", record: {}, children: {} };
    }
    if (!identity.recordId) return { status: "unavailable" };
    let query = client.from(tables[identity.kind]).select("*").eq("id", identity.recordId);
    if (["product-b2b", "product-component", "translation", "career"].includes(identity.kind)) query = query.is("deleted_at", null);
    if (identity.kind === "product-b2b") query = query.eq("product_type", "b2b_system");
    if (identity.kind === "product-component") query = query.eq("product_type", "sparepart");
    const result = await query.maybeSingle();
    if (result.error) return { status: result.error.code === "42501" ? "denied" : "unavailable" };
    if (!result.data) return { status: "missing" };
    const children: Record<string, unknown[]> = {};
    const childTables = identity.kind === "translation" ? ["product_translations"] : identity.kind === "product-b2b" ? ["technical_documents", "product_hotspots", "product_photo_hotspots"] : identity.kind === "product-component" ? ["product_variants"] : [];
    for (const table of childTables) {
      let child = client.from(table).select("*").eq("product_id", identity.recordId);
      if (table !== "product_translations" && table !== "technical_documents") child = child.is("deleted_at", null);
      if (table !== "product_translations") child = child.order(table === "technical_documents" ? "created_at" : "sort_order").order("id");
      const response = await child;
      if (response.error || !Array.isArray(response.data)) return { status: "unavailable" };
      children[table] = response.data;
    }
    return { status: "ok", record: result.data, children, version: typeof result.data.updated_at === "string" ? result.data.updated_at : undefined };
  } catch { return { status: "unavailable" }; }
}
