import type { DraftIdentity, DraftKind } from "./admin-draft-recovery";

export type CreateKind = Exclude<DraftKind, "translation">;
export type DraftNavigationIntent = "discard" | "new-instance" | "switch-instance";
export type EditorSelection = { status: "pending" } | { status: "closed" } | { status: "invalid"; reason: "route" | "record" } | { status: "ready"; identity: DraftIdentity };
const routes: Record<CreateKind, string> = {
  brand: "/admin/merek", career: "/admin/karir", "product-b2b": "/admin/produk", "product-component": "/admin/sparepart",
  team: "/admin/relasi", group: "/admin/relasi", partner: "/admin/relasi", distribution: "/admin/relasi",
};
export function parseCreateId(values: readonly string[]): string | null {
  return values.length === 1 && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(values[0]) ? values[0].toLowerCase() : null;
}
export function readEditorSelection(url: URL, kind: CreateKind, recordId?: string): EditorSelection {
  if (!Object.hasOwn(routes, kind)) return { status: "invalid", reason: "route" };
  const base = routes[kind];
  if (base !== "/admin/relasi") {
    if (recordId && url.pathname === `${base}/${encodeURIComponent(recordId)}`) return { status: "ready", identity: { kind, recordId } };
    if (url.pathname !== `${base}/new`) return { status: "invalid", reason: "route" };
    const id = parseCreateId(url.searchParams.getAll("create"));
    return id ? { status: "ready", identity: { kind, recordId: null, instanceId: id } } : { status: "pending" };
  }
  if (url.pathname !== base) return { status: "invalid", reason: "route" };
  const values = url.searchParams.getAll(`form_${kind}`);
  if (!values.length) return { status: "closed" };
  if (values.length !== 1) return { status: "invalid", reason: "record" };
  if (values[0].startsWith("new:")) {
    const id = parseCreateId([values[0].slice(4)]);
    return id ? { status: "ready", identity: { kind, recordId: null, instanceId: id } } : { status: "pending" };
  }
  const id = values[0].startsWith("edit:") ? values[0].slice(5) : "";
  return /^[a-z0-9][a-z0-9_-]{0,127}$/i.test(id) ? { status: "ready", identity: { kind, recordId: id } } : { status: "invalid", reason: "record" };
}
export function buildCreateHref(href: string, kind: CreateKind, id: string): string {
  const origin = "https://admin.invalid";
  const url = new URL(href, origin), canonical = parseCreateId([id]);
  if (url.origin !== origin || !Object.hasOwn(routes, kind) || !canonical || url.pathname !== (routes[kind] === "/admin/relasi" ? routes[kind] : `${routes[kind]}/new`)) throw new Error("Tujuan formulir baru tidak valid.");
  url.searchParams.set(routes[kind] === "/admin/relasi" ? `form_${kind}` : "create", routes[kind] === "/admin/relasi" ? `new:${canonical}` : canonical);
  return url.pathname + url.search + url.hash;
}
function identities(url: URL) {
  return Object.keys(routes).map((key): EditorSelection => {
    const kind = key as CreateKind, base = routes[kind];
    let recordId: string | undefined;
    if (base !== "/admin/relasi" && url.pathname.startsWith(base + "/") && url.pathname !== base + "/new") {
      try { recordId = decodeURIComponent(url.pathname.slice(base.length + 1)); } catch { return { status: "invalid", reason: "record" }; }
    }
    return readEditorSelection(url, kind, recordId);
  });
}
export function isEditorIdentityChange(from: URL, to: URL): boolean {
  return from.pathname !== to.pathname || JSON.stringify(identities(from)) !== JSON.stringify(identities(to));
}
export function isCreateInstanceSwitch(from: URL, to: URL): boolean {
  const next = identities(to);
  return identities(from).some((selection, index) => {
    const destination = next[index];
    return selection.status === "ready" && destination.status === "ready" && !selection.identity.recordId && !destination.identity.recordId && selection.identity.instanceId !== destination.identity.instanceId;
  });
}
export function buildRelasiSelectionHref(href: string, kind: CreateKind, recordId: string | null): string {
  const url = new URL(href, "https://admin.invalid");
  if (url.origin !== "https://admin.invalid" || !Object.hasOwn(routes, kind) || routes[kind] !== "/admin/relasi" || url.pathname !== "/admin/relasi" || (recordId !== null && !/^[a-z0-9][a-z0-9_-]{0,127}$/i.test(recordId))) throw new Error("Pilihan formulir relasi tidak valid.");
  if (recordId === null) url.searchParams.delete(`form_${kind}`); else url.searchParams.set(`form_${kind}`, `edit:${recordId}`);
  return url.pathname + url.search + url.hash;
}
