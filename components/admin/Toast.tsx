"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, XCircle, Info, X } from "lucide-react";
import { buttonClass } from "./ui";

type ToastKind = "success" | "error" | "info";

interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

interface ToastContextValue {
  toast: (kind: ToastKind, message: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast harus dipakai di dalam <ToastProvider>");
  return ctx;
}

const STYLES: Record<ToastKind, { icon: ReactNode; ring: string; iconColor: string }> = {
  success: { icon: <CheckCircle2 size={18} />, ring: "border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900", iconColor: "text-emerald-500" },
  error: { icon: <XCircle size={18} />, ring: "border-red-200 dark:border-red-800 bg-white dark:bg-slate-900", iconColor: "text-red-500" },
  info: { icon: <Info size={18} />, ring: "border-sky-200 dark:border-sky-800 bg-white dark:bg-slate-900", iconColor: "text-sky-500" },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counter = useRef(0);

  const toast = useCallback((kind: ToastKind, message: string) => {
    const id = ++counter.current;
    if (!message.trim()) return;
    setToasts((prev) => prev.some((item) => item.kind === kind && item.message === message) ? prev : [...prev, { id, kind, message }]);
  }, []);

  const dismiss = useCallback((id: number) => setToasts((prev) => prev.filter((t) => t.id !== id)), []);

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <ToastViewport toasts={toasts} dismiss={dismiss} />
    </ToastContext.Provider>
  );
}

function ToastViewport({ toasts, dismiss }: { toasts: ToastItem[]; dismiss: (id: number) => void }) {
  const [host, setHost] = useState<Element | null>(null);
  useEffect(() => {
    // A native modal makes body-level notifications inert; follow the topmost open dialog.
    const sync = () => setHost(Array.from(document.querySelectorAll("dialog[open]")).at(-1) ?? document.body);
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["open"] });
    return () => observer.disconnect();
  }, []);
  if (!host) return null;
  return createPortal(
    <div aria-label="Notifikasi" className="fixed bottom-4 right-4 z-[120] flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-sm flex-col gap-2 overflow-y-auto">
      {toasts.map((item) => <ToastNotice key={item.id} item={item} dismiss={dismiss} />)}
    </div>, host
  );
}

function ToastNotice({ item, dismiss }: { item: ToastItem; dismiss: (id: number) => void }) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const style = STYLES[item.kind];
  useEffect(() => {
    if (item.kind === "error" || hovered || focused) return;
    const timer = setTimeout(() => dismiss(item.id), 4500);
    return () => clearTimeout(timer);
  }, [item.id, item.kind, hovered, focused, dismiss]);
  return <div role={item.kind === "error" ? "alert" : "status"} aria-atomic="true"
    onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
    onFocusCapture={() => setFocused(true)} onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
    className={`flex items-start gap-2 rounded-xl border px-3 py-3 shadow-lg ${style.ring}`}>
    <span aria-hidden="true" className={`mt-1 ${style.iconColor}`}>{style.icon}</span>
    <p className="min-w-0 flex-1 break-words text-sm font-medium text-slate-800 dark:text-slate-100">{item.message}</p>
    <button type="button" onClick={(event) => {
      if (document.activeElement === event.currentTarget) event.currentTarget.closest<HTMLDialogElement>("dialog")?.focus();
      dismiss(item.id);
    }} className={buttonClass("quiet", "sm")} aria-label="Tutup notifikasi"><X size={16} aria-hidden="true" /></button>
  </div>;
}
