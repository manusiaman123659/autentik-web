"use client";

import { useState } from "react";

export function VisibleToggle({
  checked,
  disabled,
  onToggle,
  label = "Tampilkan di publik",
}: {
  checked: boolean;
  disabled?: boolean;
  onToggle: () => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={checked ? "Klik untuk menyembunyikan dari publik" : "Klik untuk menampilkan di publik"}
      className="inline-flex min-h-11 w-11 shrink-0 items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0EA5A0] disabled:opacity-50"
    >
      <span className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors motion-reduce:transition-none ${checked ? "bg-[#0EA5A0]" : "bg-slate-300 dark:bg-slate-700"}`}>
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform motion-reduce:transition-none ${checked ? "translate-x-6" : "translate-x-1"}`}
      />
      </span>
    </button>
  );
}

export function SortCell({
  value,
  disabled,
  onCommit,
}: {
  value: number;
  disabled?: boolean;
  onCommit: (next: number) => void;
}) {
  const [draft, setDraft] = useState<number | null>(null);
  if (draft !== null && draft === value) setDraft(null);

  const commit = () => {
    if (draft === null) return;
    if (draft !== value) onCommit(draft);
    else setDraft(null);
  };

  return (
    <input
      type="number"
      aria-label="Urutan tampilan"
      min={0}
      max={9999}
      value={draft ?? value}
      onChange={(e) => setDraft(Number(e.target.value) || 0)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
      }}
      disabled={disabled}
      className="w-20 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0EA5A0]/50 focus:border-[#0EA5A0] transition-colors disabled:opacity-50"
    />
  );
}
