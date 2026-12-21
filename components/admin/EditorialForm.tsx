"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import ConfirmDialog from "./ConfirmDialog";
import { useToast } from "@/components/admin/Toast";
import { useDraftRecovery } from "./useDraftRecovery";
import type { DraftIdentity, DraftSafety } from "@/lib/admin-draft-recovery";
import type { DraftSourceResult } from "@/lib/admin-draft-source";
import { buildCreateHref, isCreateInstanceSwitch, isEditorIdentityChange, type CreateKind, type DraftNavigationIntent } from "@/lib/admin-create-identity";

export interface EditorialRecovery {
  identity: DraftIdentity;
  version?: string;
  safety?: DraftSafety;
  apply: (value: unknown, mode: "editable" | "review" | "reset") => void;
  normalizeSource: (source: Extract<DraftSourceResult, { status: "ok" }>) => unknown;
}

interface ActiveEditor { dirty: boolean; busy: boolean; discard?: () => boolean }
const editors = new Set<ActiveEditor>();
let approvedTraversal = false;
const serialize = (value: unknown) => JSON.stringify(value) ?? "";

export function useEditorialForm({ value, busy, uploading = false, enabled = true, navigation: guardNavigation = true, focusOnOpen = false, labels, ids = {}, errors = {}, recovery }: {
  value: unknown; busy: boolean; uploading?: boolean; enabled?: boolean; navigation?: boolean; focusOnOpen?: boolean;
  labels: Record<string, string>; ids?: Record<string, string>; errors?: Record<string, string>;
  recovery?: EditorialRecovery;
}) {
  const router = useRouter();
  const routerRef = useRef(router);
  useLayoutEffect(() => { routerRef.current = router; }, [router]);
  const { toast } = useToast();
  const toastRef = useRef(toast);
  useLayoutEffect(() => { toastRef.current = toast; }, [toast]);
  const prefix = "editor-" + useId().replace(/[^a-zA-Z0-9-]/g, "-");
  const [saved, setSaved] = useState(() => serialize(value));
  const [message, setMessage] = useState("");
  const [reportVersion, setReportVersion] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [confirmIntent, setConfirmIntent] = useState<DraftNavigationIntent>("discard");
  const root = useRef<HTMLElement | null>(null);
  const summary = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (reportVersion > 0) summary.current?.focus(); }, [reportVersion]);
  const action = useRef<(() => void) | null>(null);
  const entry = useRef<ActiveEditor>({ dirty: false, busy: false });
  const fieldDirty = enabled && (serialize(value) !== saved || uploading);
  const draftRecovery = useDraftRecovery({ enabled: Boolean(recovery) && enabled, identity: recovery?.identity ?? { kind: "career", recordId: null }, value, baseline: saved ? JSON.parse(saved) : null,
    version: recovery?.version, dirty: fieldDirty, safety: busy || uploading ? "unknown" : recovery?.safety ?? "dirty", localResourceBusy: uploading && !busy,
    apply: (next, mode, baseline) => { recovery?.apply(next, mode); if (mode === "reset" || baseline !== undefined) { setSaved(serialize(mode === "reset" ? next : baseline)); setMessage(""); } },
    normalizeSource: source => recovery?.normalizeSource(source), onRestored: () => focusFirst() });
  const dirty = enabled && (fieldDirty || draftRecovery.hasResources || Boolean(draftRecovery.candidate));
  const canPark = draftRecovery.available;
  const guardedBusy = busy || (canPark && uploading);
  const tracking = enabled || guardedBusy;
  const current = useRef({ value, busy: guardedBusy, dirty });
  useLayoutEffect(() => {
    current.current = { value, busy: guardedBusy, dirty };
    entry.current.dirty = dirty;
    entry.current.busy = guardedBusy;
    entry.current.discard = draftRecovery.accept;
  }, [value, guardedBusy, dirty, enabled, draftRecovery.accept]);
  const ref = useCallback((node: HTMLElement | null) => { root.current = node; }, []);
  useLayoutEffect(() => {
    if (!enabled || !focusOnOpen) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    root.current?.querySelector<HTMLElement>('input:not([type="file"]), select, textarea')?.focus();
    return () => { if (opener?.isConnected) opener.focus(); };
  }, [enabled, focusOnOpen]);
  const focusFirst = () => requestAnimationFrame(() => root.current?.querySelector<HTMLElement>('input:not([type="file"]):not([disabled]), select:not([disabled]), textarea:not([disabled])')?.focus());
  const leave = (next: () => void, wholePage = false, intent: DraftNavigationIntent = "discard") => {
    const blocked = wholePage ? Array.from(editors).some(item => item.busy) : current.current.busy;
    if (blocked) { toast("info", "Tunggu hingga penyimpanan selesai sebelum meninggalkan form."); return; }
    const unsaved = wholePage ? Array.from(editors).some(item => item.dirty) : current.current.dirty;
    if (!unsaved) { next(); return; }
    action.current = wholePage && intent === "discard" ? () => { editors.forEach(editor => editor.discard?.()); next(); } : next;
    setConfirmIntent(intent);
    setConfirming(true);
  };
  const latestLeave = useRef(leave);
  useLayoutEffect(() => { latestLeave.current = leave; });
  useEffect(() => {
    if (!tracking || !guardNavigation) return;
    const item = entry.current;
    editors.add(item);
    const warn = (event: BeforeUnloadEvent) => {
      if (Array.from(editors).some(editor => editor.dirty || editor.busy)) { event.preventDefault(); event.returnValue = ""; }
    };
    const navigate = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
      const target = new URL(link.href, location.href);
      if (target.origin !== location.origin || !isEditorIdentityChange(new URL(location.href), target) || !Array.from(editors).some(editor => editor.dirty || editor.busy)) return;
      event.preventDefault(); event.stopPropagation();
      const createKind = link.getAttribute("data-admin-create-kind") as CreateKind | null;
      latestLeave.current(() => {
        try { routerRef.current.push(createKind ? buildCreateHref(target.pathname + target.search + target.hash, createKind, crypto.randomUUID()) : target.pathname + target.search + target.hash); }
        catch { toastRef.current("error", "Identitas formulir baru belum dapat dibuat. Silakan coba kembali."); }
      }, true, createKind && canPark ? "new-instance" : "discard");
    };
    // shortcut: SPA history protection relies on Navigation API; add draft recovery for unsupported browsers.
    const navigation = (window as Window & { navigation?: EventTarget & { traverseTo: (key: string) => { finished: Promise<unknown> } } }).navigation;
    const traverse = (event: Event) => {
      const change = event as Event & { navigationType: string; destination: { url: string; key: string } };
      if (event.defaultPrevented || approvedTraversal || !event.cancelable || change.navigationType !== "traverse" || !isEditorIdentityChange(new URL(location.href), new URL(change.destination.url)) || !Array.from(editors).some(editor => editor.dirty || editor.busy)) return;
      event.preventDefault();
      latestLeave.current(() => {
        approvedTraversal = true;
        void navigation?.traverseTo(change.destination.key).finished.catch(() => {}).finally(() => { approvedTraversal = false; });
      }, true, canPark && isCreateInstanceSwitch(new URL(location.href), new URL(change.destination.url)) ? "switch-instance" : "discard");
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", navigate, true);
    navigation?.addEventListener("navigate", traverse);
    return () => {
      editors.delete(item); action.current = null;
      window.removeEventListener("beforeunload", warn); document.removeEventListener("click", navigate, true); navigation?.removeEventListener("navigate", traverse);
      if (editors.size === 0) approvedTraversal = false;
    };
  }, [tracking, guardNavigation, canPark]);
  const id = (key: string) => ids[key] ?? `${prefix}-${key.replace(/[^a-zA-Z0-9-]/g, "-")}`;
  const focusField = (key: string) => {
    const element = document.getElementById(id(key) + "-browse") ?? document.getElementById(id(key));
    element?.focus();
  };
  return [ref, {
    dirty, leave, recoveryAvailable: draftRecovery.available, recoveryBlocked: draftRecovery.blocked, recoverySubmitBlocked: draftRecovery.submitBlocked, resource: draftRecovery.resource, focus: focusFirst,
    completeCreate: draftRecovery.completeCreate, isCurrent: draftRecovery.isCurrent, markUnknown: draftRecovery.markUnknown, discard: draftRecovery.discard,
    id,
    field: (key: string, required = false) => ({ id: id(key), "aria-required": required || undefined, "aria-invalid": Boolean(errors[key]), "aria-describedby": errors[key] ? id(key) + "-error" : undefined }),
    error: (key: string) => errors[key] ? <p id={id(key) + "-error"} className="mt-1 text-xs text-red-700 dark:text-red-300">{errors[key]}</p> : null,
    accept: () => { if (draftRecovery.accept()) { setSaved(serialize(current.current.value)); setMessage(""); } },
    reset: (next: unknown) => { setSaved(serialize(next)); setMessage(""); focusFirst(); },
    report: (text: string) => {
      setMessage(text); setReportVersion(version => version + 1);
      if (root.current && root.current.getClientRects().length === 0) toast("error", text);
    },
    feedback: <>
      {draftRecovery.feedback}
      {(message || Object.keys(errors).length > 0) && <div ref={summary} data-editorial-summary tabIndex={-1} role="alert" aria-labelledby={prefix + "-errors"} className="mb-4 space-y-2 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900 focus:outline-2 focus:outline-red-700 dark:border-red-800 dark:bg-red-950/30 dark:text-red-200">
        <h2 id={prefix + "-errors"} className="font-semibold">Perubahan belum disimpan</h2>
        {message && <p>{message}</p>}
        <ul className="space-y-1">{Object.entries(errors).map(([key, text]) => <li key={key}>{labels[key] ? <a href={"#" + id(key)} onClick={event => { event.preventDefault(); focusField(key); }} className="underline underline-offset-2">{labels[key]}: {text}</a> : <span>Periksa isian form: {text}</span>}</li>)}</ul>
        <p>Draft tetap tersedia. Periksa isian lalu simpan kembali.</p>
      </div>}
      <p role="status" className="mb-3 text-xs text-slate-600 dark:text-slate-300">{busy ? "Menyimpan…" : uploading ? "Unggahan sedang diproses. Referensi lama tetap tersedia sampai berhasil." : dirty ? "Ada perubahan yang belum disimpan." : "Tidak ada perubahan yang belum disimpan."}</p>
      {confirming && createPortal(<ConfirmDialog title="Perubahan belum disimpan" description={confirmIntent === "new-instance" ? "Buka formulir baru? Draf saat ini tetap tersedia sementara selama sesi ini." : confirmIntent === "switch-instance" ? "Buka formulir lain? Draf saat ini tetap tersedia sementara selama sesi ini." : "Perubahan atau unggahan belum disimpan. Tinggalkan form dan buang draft? Data tersimpan tidak dihapus."} confirmLabel={confirmIntent === "new-instance" ? "Buka Form Baru" : confirmIntent === "switch-instance" ? "Buka Formulir" : "Tinggalkan"} tone="primary" onCancel={() => { action.current = null; setConfirming(false); }} onConfirm={() => { const approved = confirmIntent !== "discard" || draftRecovery.accept(); const next = action.current; action.current = null; setConfirming(false); if (approved) next?.(); }} />, document.body)}
    </>,
  }] as const;
}
