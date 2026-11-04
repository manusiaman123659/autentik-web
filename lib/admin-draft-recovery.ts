import { parseCreateId } from "./admin-create-identity";

export type DraftKind = "product-b2b" | "product-component" | "translation" | "career" | "brand" | "team" | "group" | "partner" | "distribution";
export interface DraftIdentity {
  kind: DraftKind;
  recordId: string | null;
  instanceId?: string;
  locale?: "en" | "zh-CN";
}
export interface DraftToken { readonly ownerId: string; readonly epoch: number; readonly key: string; readonly generation: number }
export type DraftSafety = "dirty" | "partial" | "unknown";
export interface DraftSnapshot<T> { value: T; baseline: unknown; version?: string; safety: DraftSafety }
export function draftVersion(record: unknown): string | undefined {
  if (!record || typeof record !== "object") return undefined;
  const value = (record as Record<string, unknown>).updated_at;
  return typeof value === "string" ? value : undefined;
}
export type DraftPhase = "editable" | "pending" | "review" | "restoring-editable" | "restoring-review";
export interface DraftCrop { x: number; y: number; zoom: number; rotation: number; pixels?: { x: number; y: number; width: number; height: number } }
export interface DraftResource {
  kind: "image" | "crop" | "document";
  file: File | Blob;
  name: string;
  stage: "selected" | "uploading" | "uploaded" | "unknown";
  crop?: DraftCrop;
  output?: Blob;
  bucket?: string;
  path?: string;
  reference?: string;
  previewUrl?: string;
  operationId?: string;
}
export interface DraftResourceBinding { snapshot?: DraftResource; ownerId?: string; isCurrent?: () => boolean; update: (value: DraftResource | null) => void }
interface Entry { token: DraftToken; create: boolean; snapshot?: DraftSnapshot<unknown>; phase: DraftPhase; resources: Map<string, DraftResource>; previews: Map<string, () => void>; resourceVersions: Map<string, number> }

function identityKey(identity: DraftIdentity): string | null {
  if (!identity.recordId && !parseCreateId([identity.instanceId ?? ""])) return null;
  if (identity.kind === "translation" && !identity.locale) return null;
  if (identity.kind !== "translation" && identity.locale) return null;
  return JSON.stringify([identity.kind, identity.recordId, identity.recordId ? null : identity.instanceId?.toLowerCase(), identity.locale ?? null]);
}

/** Each provider owns an instance; never share this state between server requests. */
export function createAdminDraftStore() {
  let ownerId: string | null = null;
  let epoch = 0;
  let generation = 0;
  let revision = 0;
  let resourceGeneration = 0;
  const entries = new Map<string, Entry>();
  const completed = new Map<string, { recordId?: string }>();
  const listeners = new Set<() => void>();
  const dispose = (entry: Entry) => { entry.previews.forEach(release => { try { release(); } catch { /* Local URL cleanup only. */ } }); entry.previews.clear(); entry.resources.clear(); };
  const clear = () => { entries.forEach(dispose); entries.clear(); completed.clear(); };
  const notify = () => { revision++; listeners.forEach(listener => listener()); };
  const valid = (token: DraftToken) => token.ownerId === ownerId && token.epoch === epoch && entries.get(token.key)?.token === token;
  return {
    getOwner: () => ownerId,
    getSession: () => `${epoch}:${ownerId ?? ""}`,
    getRevision: () => revision,
    hasDrafts: () => Array.from(entries.values()).some(entry => Boolean(entry.snapshot) || entry.resources.size > 0),
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    bindOwner(nextOwner: string | null) {
      if (nextOwner === ownerId) return;
      clear(); ownerId = nextOwner; epoch++; notify();
    },
    clearSession() { clear(); ownerId = null; epoch++; notify(); },
    open(identity: DraftIdentity): DraftToken | null {
      const key = identityKey(identity);
      if (!ownerId || !key || completed.has(key)) return null;
      const previous = entries.get(key);
      const token: DraftToken = { ownerId, epoch, key, generation: ++generation };
      entries.set(key, { token, create: !identity.recordId, snapshot: previous?.snapshot, phase: previous?.snapshot ? "pending" : "editable", resources: previous?.resources ?? new Map(), previews: previous?.previews ?? new Map(), resourceVersions: previous?.resourceVersions ?? new Map() });
      notify();
      return token;
    },
    get<T>(identity: DraftIdentity): { token: DraftToken; snapshot: DraftSnapshot<T> } | null {
      const key = identityKey(identity), entry = key ? entries.get(key) : undefined;
      return ownerId && entry?.snapshot ? { token: entry.token, snapshot: entry.snapshot as DraftSnapshot<T> } : null;
    },
    put<T>(token: DraftToken | null, snapshot: DraftSnapshot<T>): boolean {
      if (!token || !valid(token) || entries.get(token.key)!.phase !== "editable") return false;
      const previous = entries.get(token.key)!.snapshot;
      if (previous && JSON.stringify(previous) === JSON.stringify(snapshot)) return true;
      entries.get(token.key)!.snapshot = snapshot;
      notify();
      return true;
    },
    remove(token: DraftToken | null): boolean {
      if (!token || !valid(token)) return false;
      dispose(entries.get(token.key)!);
      entries.delete(token.key);
      notify();
      return true;
    },
    inspect(identity: DraftIdentity): Readonly<Entry> | null {
      const key = identityKey(identity);
      return ownerId && key ? entries.get(key) ?? null : null;
    },
    isCurrent: (token: DraftToken | null) => Boolean(token && valid(token)),
    completeCreate(token: DraftToken | null, recordId?: string): boolean {
      if (!token || !valid(token) || !entries.get(token.key)!.create) return false;
      dispose(entries.get(token.key)!); entries.delete(token.key); completed.set(token.key, { recordId }); notify(); return true;
    },
    isCreateCompleted(identity: DraftIdentity): boolean {
      const key = identityKey(identity);
      return Boolean(ownerId && !identity.recordId && key && completed.has(key));
    },
    markClean(token: DraftToken | null) {
      if (!token || !valid(token)) return;
      const entry = entries.get(token.key)!;
      if (entry.phase === "editable" && entry.snapshot && entry.resources.size === 0) { entry.snapshot = undefined; notify(); }
    },
    getResource(identity: DraftIdentity, name: string): DraftResource | undefined {
      const key = identityKey(identity);
      return key ? entries.get(key)?.resources.get(name) : undefined;
    },
    setResource(token: DraftToken | null, name: string, value: DraftResource | null): boolean {
      if (!token || !valid(token) || entries.get(token.key)!.phase !== "editable") return false;
      const entry = entries.get(token.key)!;
      const previous = entry.resources.get(name);
      if (!previous && !value) return true;
      if (previous && value && previous.file === value.file && previous.output === value.output && JSON.stringify({ ...previous, previewUrl: undefined }) === JSON.stringify({ ...value, previewUrl: undefined })) return true;
      if (!value || !previous || (value.operationId && value.operationId !== previous.operationId) || (value.stage === "selected" && (previous.stage === "uploading" || previous.stage === "unknown"))) entry.resourceVersions.set(name, (entry.resourceVersions.get(name) ?? 0) + 1);
      if (previous && value?.stage === "selected" && (previous.stage === "uploading" || previous.stage === "unknown")) {
        const archive = `${name}:unconfirmed:${++resourceGeneration}`;
        entry.resources.set(archive, previous);
        const priorRelease = entry.previews.get(name);
        if (priorRelease) { entry.previews.set(archive, priorRelease); entry.previews.delete(name); }
      }
      const release = entry.previews.get(name);
      if (release) { release(); entry.previews.delete(name); }
      if (value) entry.resources.set(name, value); else entry.resources.delete(name);
      notify(); return true;
    },
    bindResource(token: DraftToken | null, name: string): DraftResourceBinding {
      let version = token ? entries.get(token.key)?.resourceVersions.get(name) ?? 0 : 0;
      const current = () => Boolean(token && valid(token) && (entries.get(token.key)!.resourceVersions.get(name) ?? 0) === version);
      const setter = this.setResource;
      return {
        snapshot: token && valid(token) ? entries.get(token.key)!.resources.get(name) : undefined,
        ownerId: token?.ownerId,
        isCurrent: current,
        update(next) {
          if (current() && setter(token, name, next) && token) version = entries.get(token.key)!.resourceVersions.get(name) ?? 0;
        },
      };
    },
    setPreview(token: DraftToken | null, name: string, url: string, release: () => void): boolean {
      if (!token || !valid(token)) return false;
      const entry = entries.get(token.key)!, resource = entry.resources.get(name);
      if (!resource) return false;
      entry.previews.get(name)?.();
      entry.previews.set(name, release); entry.resources.set(name, { ...resource, previewUrl: url }); notify(); return true;
    },
    transition(token: DraftToken | null, phase: DraftPhase) {
      if (!token || !valid(token)) return false;
      entries.get(token.key)!.phase = phase; notify(); return true;
    },
    release(token: DraftToken | null) {
      if (!token || !valid(token)) return;
      const entry = entries.get(token.key)!;
      if (entry.snapshot) entries.set(token.key, { ...entry, token: { ...token, generation: ++generation }, phase: "pending" });
      else { dispose(entry); entries.delete(token.key); }
      notify();
    },
  };
}
export type AdminDraftStore = ReturnType<typeof createAdminDraftStore>;
