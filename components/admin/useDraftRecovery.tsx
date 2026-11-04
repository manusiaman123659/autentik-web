"use client";

import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { DraftIdentity, DraftResourceBinding, DraftSafety, DraftSnapshot, DraftToken } from "@/lib/admin-draft-recovery";
import { readAdminDraftSource, type DraftSourceResult } from "@/lib/admin-draft-source";
import { useAdminDraftStore } from "./DraftRecoveryProvider";
import DraftRecoveryNotice from "./DraftRecoveryNotice";

const emptySubscribe = () => () => {};
const zero = () => 0;
const serialize = (value: unknown) => JSON.stringify(value) ?? "null";
export function useDraftRecovery<T>({ identity, value, baseline, version, dirty, safety, apply, normalizeSource, enabled = true, localResourceBusy = false, resolveRecordId, capture, onRestored }: {
  identity: DraftIdentity; value: T; baseline: T; version?: string; dirty: boolean; safety: DraftSafety;
  apply: (value: T, mode: "editable" | "review" | "reset", baseline?: T) => void;
  normalizeSource: (source: Extract<DraftSourceResult, { status: "ok" }>) => T;
  enabled?: boolean;
  localResourceBusy?: boolean;
  resolveRecordId?: (value: T) => string | undefined;
  capture?: () => T;
  onRestored?: () => void;
}) {
  const store = useAdminDraftStore();
  const revision = useSyncExternalStore(store?.subscribe ?? emptySubscribe, store?.getRevision ?? zero, zero);
  const token = useRef<DraftToken | null>(null);
  const acceptedValue = useRef<string | null>(null);
  const versionAnchor = useRef<{ key: string; session?: string; baseline: string | undefined; version?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [unavailable, setUnavailable] = useState(false);
  const key = serialize([identity.kind, identity.recordId, identity.recordId ? null : identity.instanceId, identity.locale ?? null]), valueKey = serialize(value), baselineKey = serialize(baseline);
  const current = useRef({ identity, value, baseline, version, dirty, safety, apply, normalizeSource, localResourceBusy, resolveRecordId, capture, onRestored });
  useLayoutEffect(() => { current.current = { identity, value, baseline, version, dirty, safety, apply, normalizeSource, localResourceBusy, resolveRecordId, capture, onRestored }; });
  useLayoutEffect(() => {
    if (!store || !enabled) return;
    token.current = store.open(current.current.identity);
    return () => {
      const handle = token.current;
      const item = current.current;
      if (handle && store.isCurrent(handle) && !store.get(item.identity) && store.inspect(item.identity)?.resources.size) {
        store.put(handle, { value: item.capture?.() ?? item.value, baseline: item.baseline, version: item.version, safety: "unknown" });
      }
      store.release(handle); token.current = null;
    };
  }, [store, key, enabled]);
  const entry = enabled ? store?.inspect(identity) : null;
  const snapshot = entry?.snapshot as DraftSnapshot<T> | undefined;
  useLayoutEffect(() => {
    if (!store || !enabled || !token.current || unavailable) return;
    const item = current.current, active = store.inspect(item.identity);
    if (!active || active.token !== token.current) return;
    if (active.phase === "restoring-editable" || active.phase === "restoring-review") {
      if (serialize(active.snapshot?.value) === serialize(item.value)) {
        const handle = token.current;
        store.transition(handle, active.phase === "restoring-editable" ? "editable" : "review");
        requestAnimationFrame(() => { if (store.isCurrent(handle)) current.current.onRestored?.(); });
      }
      return;
    }
    if (active.phase !== "editable") return;
    if (acceptedValue.current === serialize(item.value) && active.resources.size === 0) { store.markClean(token.current); return; }
    const resources = Array.from(active.resources.values());
    const knownLocal = item.localResourceBusy && resources.length > 0 && resources.every(resource => resource.stage === "selected");
    const uncertain = resources.some(resource => resource.stage === "uploading" || resource.stage === "unknown");
    const effectiveSafety = uncertain ? "unknown" : knownLocal ? "dirty" : item.safety;
    const anchor = versionAnchor.current;
    const originalVersion = active.snapshot && serialize(active.snapshot.baseline) === serialize(item.baseline) ? active.snapshot.version : item.version;
    const effectiveVersion = anchor?.key === key && anchor.session === store.getSession() && anchor.baseline === serialize(item.baseline) ? anchor.version : originalVersion;
    if (item.dirty || effectiveSafety !== "dirty" || active.resources.size) store.put(token.current, { value: item.capture?.() ?? item.value, baseline: item.baseline, version: effectiveVersion, safety: effectiveSafety });
    else store.markClean(token.current);
  }, [store, key, valueKey, baselineKey, dirty, safety, version, enabled, revision, unavailable, localResourceBusy]);
  const fresh = async () => {
    const item = current.current;
    const ownerSession = store?.getSession();
    const candidate = store?.get<T>(item.identity)?.snapshot;
    const recordId = item.identity.recordId ?? item.resolveRecordId?.(candidate?.value ?? item.value);
    const source = await readAdminDraftSource(recordId ? { ...item.identity, recordId } : item.identity, store?.getOwner() ?? "");
    if (source.status === "identity-changed") { if (store?.getSession() === ownerSession) store?.clearSession(); return null; }
    if (source.status === "identity-unverified") throw new Error("Sesi editor belum terverifikasi.");
    if (!recordId) return source.status === "ok" ? { value: item.baseline, version: item.version } : null;
    return source.status === "ok" ? { value: item.normalizeSource(source), version: source.version } : null;
  };
  const restore = async () => {
    const handle = token.current, candidate = store?.get<T>(current.current.identity)?.snapshot;
    if (!store || !handle || !candidate || busy) return;
    setBusy(true);
    try {
      const source = await fresh();
      if (!store.isCurrent(handle)) return;
      const review = !source || candidate.safety !== "dirty" || serialize(candidate.baseline) !== serialize(source.value) || Boolean(candidate.version && candidate.version !== source.version);
      setUnavailable(!source);
      setMessage(review ? "Data sumber berubah atau hasil operasi belum dapat dikonfirmasi. Draf hanya untuk ditinjau; penyimpanan dan unggahan dinonaktifkan." : "");
      const resources = store.inspect(current.current.identity)?.resources;
      for (const [name, resource] of resources ?? []) {
        const url = URL.createObjectURL(resource.output ?? resource.file);
        if (!store.setPreview(handle, name, url, () => URL.revokeObjectURL(url))) URL.revokeObjectURL(url);
      }
      store.transition(handle, review ? "review" : "restoring-editable");
      versionAnchor.current = { key, session: store.getSession(), baseline: serialize(candidate.baseline), version: candidate.version };
      current.current.apply(candidate.value, review ? "review" : "editable", candidate.baseline as T);
    } catch {
      if (store.isCurrent(handle)) setMessage("Data terbaru belum dapat diperiksa. Draf tetap tersedia; jangan mengulang penyimpanan secara otomatis.");
    } finally { setBusy(false); }
  };
  const discard = async () => {
    const handle = token.current;
    if (!store || !handle || busy) return;
    setBusy(true);
    try {
      const source = await fresh();
      if (!store.isCurrent(handle)) return;
      setUnavailable(!source);
      setMessage(source ? "" : "Draf sudah dibuang. Data server belum terverifikasi; muat ulang sebelum mengedit.");
      if (source) { acceptedValue.current = serialize(source.value); versionAnchor.current = { key, session: store.getSession(), baseline: serialize(source.value), version: source.version }; current.current.apply(source.value, "reset", source.value); }
      store.remove(handle);
      token.current = store.open(current.current.identity);
      const nextHandle = token.current;
      requestAnimationFrame(() => { if (store.isCurrent(nextHandle)) current.current.onRestored?.(); });
    } catch {
      if (store.isCurrent(handle)) { store.remove(handle); setUnavailable(true); setMessage("Draf sudah dibuang; muat ulang untuk membaca data server terbaru."); }
    } finally { setBusy(false); }
  };
  const renderToken = entry?.token ?? null;
  const accept = (acknowledgedValue?: T) => {
    if (!store || !enabled) return true;
    if (!renderToken || !store.isCurrent(renderToken)) return false;
    acceptedValue.current = serialize(acknowledgedValue === undefined ? current.current.value : acknowledgedValue);
    store.remove(renderToken); token.current = store.open(current.current.identity);
    return true;
  };
  const phase = entry?.phase;
  const blocked = Boolean(enabled && store && (!entry || unavailable || busy || (phase && phase !== "editable")));
  const unresolvedResources = Array.from(entry?.resources.entries() ?? []).some(([name, resource]) => !name.includes(":unconfirmed:") && resource.stage !== "uploaded");
  return {
    available: Boolean(store && enabled),
    completeCreate: (recordId?: string) => !store || !enabled || Boolean(renderToken && store.completeCreate(renderToken, recordId)),
    markUnknown: () => {
      if (!store || !enabled || !renderToken || !store.isCurrent(renderToken)) return;
      const item = current.current;
      if (!store.put(renderToken, { value: item.capture?.() ?? item.value, baseline: item.baseline, version: item.version, safety: "unknown" })) return;
      store.transition(renderToken, "review");
      setMessage("Hasil penyimpanan belum dapat dikonfirmasi. Draf hanya untuk ditinjau; jangan mengulang penyimpanan secara otomatis.");
    },
    blocked, candidate: snapshot, accept, discard, hasResources: Boolean(entry?.resources.size),
    submitBlocked: blocked || unresolvedResources,
    reviewOnly: phase === "review" || phase === "restoring-review",
    isCurrent: () => !enabled || !store || store.isCurrent(renderToken),
    resource: (name: string): DraftResourceBinding => {
      return enabled && store ? store.bindResource(entry?.token ?? null, name) : { update: () => {} };
    },
    resources: Array.from(entry?.resources.entries() ?? []),
    feedback: snapshot && phase !== "editable" ? <DraftRecoveryNotice review={phase === "review" || phase === "restoring-review"} busy={busy} message={message} onRestore={restore} onDiscard={discard} resources={Array.from(entry?.resources.entries() ?? [])} /> : unavailable ? <p role="alert">{message}</p> : null,
  };
}
