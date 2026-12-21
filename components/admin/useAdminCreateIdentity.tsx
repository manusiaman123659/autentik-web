"use client";

import { Fragment, Suspense, useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { buildCreateHref, readEditorSelection, type CreateKind, type EditorSelection } from "@/lib/admin-create-identity";
import type { DraftIdentity } from "@/lib/admin-draft-recovery";
import { useAdminDraftStore } from "./DraftRecoveryProvider";
import AdminCreateLink from "./AdminCreateLink";

const noSubscribe = () => () => {};
const zero = () => 0;
export function useAdminCreateIdentity(kind: CreateKind, recordId?: string): EditorSelection {
  const pathname = usePathname(), search = useSearchParams(), router = useRouter(), store = useAdminDraftStore();
  useSyncExternalStore(store?.subscribe ?? noSubscribe, store?.getRevision ?? zero, zero);
  const operation = useRef<string | null>(null);
  const selection: EditorSelection = recordId ? { status: "ready", identity: { kind, recordId } } : readEditorSelection(new URL(`${pathname}?${search}`, "https://admin.invalid"), kind);
  const key = `${store?.getSession()}:${pathname}?${search}`;
  useEffect(() => {
    if (selection.status !== "pending") { operation.current = null; return; }
    if (operation.current === key) return;
    const url = new URL(location.href);
    if (url.pathname !== pathname || url.searchParams.toString() !== search.toString()) return;
    try {
      let href = url.pathname + url.search + url.hash;
      if (pathname === "/admin/relasi") {
        const kinds: CreateKind[] = ["team", "group", "partner", "distribution"];
        const pending = kinds.filter(slot => readEditorSelection(url, slot).status === "pending");
        if (kind !== pending[0]) return;
        for (const slot of pending) href = buildCreateHref(href, slot, crypto.randomUUID());
      } else href = buildCreateHref(href, kind, crypto.randomUUID());
      operation.current = key;
      router.replace(href, { scroll: false });
    }
    catch { /* Keep the editor closed when no trustworthy identity can be created. */ }
  }, [key, kind, router, selection.status, pathname, search]);
  return selection;
}

function IdentityEditor({ kind, recordId, children }: { kind: CreateKind; recordId?: string; children: (identity: DraftIdentity) => ReactNode }) {
  const selection = useAdminCreateIdentity(kind, recordId), store = useAdminDraftStore();
  if (selection.status !== "ready") return selection.status === "closed" ? null : <p role="status">Identitas formulir belum tersedia. Tunggu sebentar atau muat ulang halaman.</p>;
  if (store?.isCreateCompleted(selection.identity)) return <section role="status" className="space-y-3"><p>Formulir ini sudah selesai. Buka formulir baru untuk menambah data.</p><AdminCreateLink kind={kind} href={location.pathname + location.search + location.hash}>Form Baru</AdminCreateLink></section>;
  return <Fragment key={JSON.stringify([store?.getSession(), selection.identity])}>{children(selection.identity)}</Fragment>;
}
export function AdminDraftBoundary(props: { kind: CreateKind; recordId?: string; children: (identity: DraftIdentity) => ReactNode }) {
  return <Suspense fallback={<p role="status">Menyiapkan identitas formulir…</p>}><IdentityEditor {...props} /></Suspense>;
}

function RelationIdentityEditor({ kind, recordIds, children }: { kind: CreateKind; recordIds: readonly string[]; children: (identity: DraftIdentity | null) => ReactNode }) {
  const selection = useAdminCreateIdentity(kind), store = useAdminDraftStore();
  const identity = selection.status === "ready" ? selection.identity : null;
  const previous = useRef<{ identity: DraftIdentity | null; session?: string }>({ identity: null });
  useLayoutEffect(() => {
    const old = previous.current, session = store?.getSession();
    previous.current = { identity, session };
    if (selection.status === "closed" && old.identity && old.session === session) {
      const target = `${kind}:${old.identity.recordId ?? "new"}`;
      requestAnimationFrame(() => {
        if (store?.getSession() !== session) return;
        const element = document.querySelector<HTMLElement>(`[data-relasi-focus="${CSS.escape(target)}"]`);
        if (element?.getClientRects().length) element.focus();
      });
    }
  }, [identity, selection.status, kind, store]);
  if (selection.status === "pending" || selection.status === "invalid") return <p role="status">Identitas formulir belum tersedia. Tunggu sebentar atau muat ulang halaman.</p>;
  if (identity?.recordId && !recordIds.includes(identity.recordId) && !store?.get(identity)) return <p role="status">Data yang dipilih tidak tersedia atau tidak dapat diakses.</p>;
  if (identity && store?.isCreateCompleted(identity)) return <section role="status" className="space-y-3"><p>Formulir ini sudah selesai. Buka formulir baru untuk menambah data.</p><AdminCreateLink kind={kind} href={location.pathname + location.search + location.hash}>Form Baru</AdminCreateLink></section>;
  return <Fragment key={JSON.stringify([store?.getSession(), kind, identity])}>{children(identity)}</Fragment>;
}
export function AdminRelasiBoundary(props: { kind: CreateKind; recordIds: readonly string[]; children: (identity: DraftIdentity | null) => ReactNode }) {
  return <Suspense fallback={<p role="status">Menyiapkan formulir relasi…</p>}><RelationIdentityEditor {...props} /></Suspense>;
}
