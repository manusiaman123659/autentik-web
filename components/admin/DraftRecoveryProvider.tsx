"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { createAdminDraftStore, type AdminDraftStore } from "@/lib/admin-draft-recovery";

const Context = createContext<{ store: AdminDraftStore; ready: boolean; actorId: string | null } | null>(null);
export const useAdminDraftStore = () => useContext(Context)?.store ?? null;

export function DraftRecoveryProvider({ children }: { children: ReactNode }) {
  const [store] = useState(createAdminDraftStore);
  const [ready, setReady] = useState(false);
  const [actorId, setActorId] = useState<string | null>(null);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (store.hasDrafts()) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [store]);
  useEffect(() => {
    let active = true;
    let subscription: { unsubscribe: () => void } | undefined;
    void import("@/utils/supabase/client").then(({ createClient }) => {
      if (!active) return;
      const { data } = createClient().auth.onAuthStateChange((event, session) => {
        if (!active) return;
        if (event === "SIGNED_OUT" || (session?.user.id && store.getOwner() && session.user.id !== store.getOwner())) store.clearSession();
        setActorId(session?.user.id ?? null);
      });
      subscription = data.subscription;
      setReady(true);
    }).catch(() => { /* Keep the editor locked until the session observer is available. */ });
    return () => { active = false; subscription?.unsubscribe(); store.clearSession(); };
  }, [store]);
  return <Context.Provider value={{ store, ready, actorId }}>{children}</Context.Provider>;
}

/** Only a server-validated dashboard identity can enable this document's recovery store. */
export function DraftRecoverySession({ userId, children }: { userId: string; children: ReactNode }) {
  const context = useContext(Context);
  if (!context) throw new Error("Provider pemulihan draf belum tersedia.");
  const { store, ready, actorId } = context;
  useSyncExternalStore(store.subscribe, store.getSession, () => "");
  useLayoutEffect(() => {
    if (!ready || actorId !== userId) return;
    store.bindOwner(userId);
  }, [store, userId, ready, actorId]);
  if (!ready || actorId !== userId || store.getOwner() !== userId) return <p role="status">Memverifikasi sesi editor…</p>;
  return children;
}
