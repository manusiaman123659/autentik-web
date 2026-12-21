"use client";

import { useEffect, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { ArrowDown, ArrowUp, Loader2, Plus, Trash2, X } from "lucide-react";
import { PageHeader, buttonClass } from "@/components/admin/ui";
import { cn } from "@/lib/utils";

export { PageHeader as AdminPageHeader };

const BASE_INPUT_CLASS =
  "w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500/20 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-teal-400";

export function AdminField({
  id,
  label,
  required = false,
  helperText,
  error,
  children,
}: {
  id?: string;
  label: string;
  required?: boolean;
  helperText?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label
        htmlFor={id}
        className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300"
      >
        {label}
        {required && <span className="ml-0.5 text-red-500">*</span>}
      </label>
      {children}
      {helperText && !error && (
        <p className="text-xs text-slate-500 dark:text-slate-400">{helperText}</p>
      )}
      {error && (
        <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}

export function AdminInput({
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(BASE_INPUT_CLASS, className)} />;
}

export function AdminTextarea({
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={cn(BASE_INPUT_CLASS, "min-h-24 resize-y", className)}
    />
  );
}

export function AdminSelect({
  className,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cn(BASE_INPUT_CLASS, "cursor-pointer", className)} />;
}

export function AdminSwitch({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}) {
  const switchId = useId();
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-slate-900/60">
      <div className="min-w-0">
        <label
          htmlFor={switchId}
          className="block text-sm font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
        >
          {label}
        </label>
        {description && (
          <p className="text-xs text-slate-500 dark:text-slate-400">{description}</p>
        )}
      </div>
      <button
        id={switchId}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40",
          checked ? "bg-teal-600" : "bg-slate-300 dark:bg-slate-700",
        )}
      >
        <span
          className={cn(
            "inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform",
            checked ? "translate-x-6" : "translate-x-1",
          )}
        />
      </button>
    </div>
  );
}

export function AdminFormModal({
  open,
  title,
  description,
  onClose,
  onSubmit,
  submitLabel = "Simpan",
  cancelLabel = "Batal",
  busy = false,
  maxWidthClass = "max-w-2xl",
  children,
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  onSubmit?: () => void;
  submitLabel?: string;
  cancelLabel?: string;
  busy?: boolean;
  maxWidthClass?: string;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
    >
      <div
        className={cn(
          "flex max-h-[88vh] w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900",
          maxWidthClass,
        )}
      >
        {/* Sticky Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4 dark:border-slate-800 shrink-0">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">{title}</h2>
            {description && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{description}</p>
            )}
          </div>
          <button
            type="button"
            disabled={busy}
            aria-label="Tutup jendela"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin px-6 py-5 space-y-5">
          {children}
        </div>

        {/* Sticky Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50/80 px-6 py-3.5 dark:border-slate-800 dark:bg-slate-900/90 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className={buttonClass("secondary")}
          >
            {cancelLabel}
          </button>
          {onSubmit && (
            <button
              type="button"
              disabled={busy}
              onClick={onSubmit}
              className={buttonClass("primary")}
            >
              {busy && <Loader2 size={15} className="animate-spin" />}
              {submitLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export type AdminLocaleCode = "id" | "en" | "zh-CN";

const LOCALE_LABELS: { code: AdminLocaleCode; label: string }[] = [
  { code: "id", label: "Indonesia (ID)" },
  { code: "en", label: "English (EN)" },
  { code: "zh-CN", label: "中文 (ZH)" },
];

export function AdminLocaleTabs({
  value,
  onChange,
  emptyLocales = [],
}: {
  value: AdminLocaleCode;
  onChange: (locale: AdminLocaleCode) => void;
  emptyLocales?: AdminLocaleCode[];
}) {
  const emptySet = new Set(emptyLocales);
  return (
    <div
      role="tablist"
      aria-label="Pilihan bahasa konten"
      className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-900"
    >
      {LOCALE_LABELS.map((item) => {
        const active = value === item.code;
        const isEmpty = emptySet.has(item.code);
        return (
          <button
            key={item.code}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.code)}
            className={cn(
              "inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40",
              active
                ? "bg-white text-slate-900 shadow-xs dark:bg-teal-600 dark:text-white"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white",
            )}
          >
            <span>{item.label}</span>
            {isEmpty && (
              <span
                title="Terjemahan belum diisi"
                className="h-1.5 w-1.5 rounded-full bg-amber-500"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

export function AdminRepeaterList({
  label,
  items,
  onChange,
  placeholder = "Masukkan poin…",
  addLabel = "Tambah Poin",
  disabled = false,
}: {
  label: string;
  items: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  addLabel?: string;
  disabled?: boolean;
}) {
  const move = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
          {label}
        </span>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange([...items, ""])}
          className={buttonClass("secondary", "sm")}
        >
          <Plus size={14} />
          {addLabel}
        </button>
      </div>

      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-3 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
          Belum ada item. Klik &ldquo;{addLabel}&rdquo; untuk menambahkan baris baru.
        </p>
      ) : (
        <div className="space-y-2">
          {items.map((item, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <AdminInput
                value={item}
                disabled={disabled}
                placeholder={placeholder}
                onChange={(e) => {
                  const next = [...items];
                  next[idx] = e.target.value;
                  onChange(next);
                }}
              />
              <button
                type="button"
                disabled={disabled || idx === 0}
                aria-label="Naikkan urutan"
                onClick={() => move(idx, -1)}
                className="flex h-10 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ArrowUp size={14} />
              </button>
              <button
                type="button"
                disabled={disabled || idx === items.length - 1}
                aria-label="Turunkan urutan"
                onClick={() => move(idx, 1)}
                className="flex h-10 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ArrowDown size={14} />
              </button>
              <button
                type="button"
                disabled={disabled}
                aria-label="Hapus baris"
                onClick={() => onChange(items.filter((_, i) => i !== idx))}
                className="flex h-10 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-300 text-red-600 hover:bg-red-50 disabled:opacity-40 dark:border-slate-700 dark:text-red-400 dark:hover:bg-red-950/30 cursor-pointer"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
