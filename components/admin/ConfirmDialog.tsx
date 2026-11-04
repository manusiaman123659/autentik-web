"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { AlertTriangle, Loader2, RotateCcw } from "lucide-react";
import { buttonClass } from "./ui";

export default function ConfirmDialog({
  title, description, confirmLabel = "Hapus", tone = "danger", onConfirm, onCancel, busy,
}: {
  title: string;
  description?: string;
  confirmLabel?: string;
  tone?: "danger" | "primary";
  onConfirm: () => Promise<void> | void;
  onCancel: () => void;
  busy?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const [localBusy, setLocalBusy] = useState(false);
  const [error, setError] = useState("");
  const id = useId();
  const isBusy = Boolean(busy || localBusy);
  const current = useRef({ isBusy, onCancel });
  useLayoutEffect(() => { current.current = { isBusy, onCancel }; }, [isBusy, onCancel]);

  useEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    // Native bubbling also covers notifications portalled into this modal.
    const handleKeys = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault(); event.stopPropagation();
        if (!current.current.isBusy && !pending.current) current.current.onCancel();
        return;
      }
      if (event.key !== "Tab" || !element) return;
      event.stopPropagation();
      const controls = Array.from(element.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], [tabindex="0"]'))
        .filter((control) => control.getClientRects().length > 0);
      const first = controls[0], last = controls[controls.length - 1];
      if (!first) { event.preventDefault(); element.focus(); }
      else if (event.shiftKey && (document.activeElement === first || document.activeElement === element)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    element?.addEventListener("keydown", handleKeys);
    element?.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      element?.close();
      element?.removeEventListener("keydown", handleKeys);
      document.body.style.overflow = overflow;
      if (opener?.isConnected) opener.focus();
    };
  }, []);

  const cancel = () => { if (!isBusy && !pending.current) onCancel(); };
  const handleConfirm = async () => {
    if (isBusy || pending.current) return;
    pending.current = true;
    setLocalBusy(true);
    setError("");
    try { await onConfirm(); }
    catch { setError("Hasil tindakan belum dapat dikonfirmasi. Periksa data sebelum mencoba kembali."); }
    finally { pending.current = false; setLocalBusy(false); }
  };

  return (
    <dialog ref={dialog} tabIndex={-1} aria-labelledby={`${id}-title`} aria-describedby={description ? `${id}-description` : undefined}
      onCancel={(event) => { event.preventDefault(); event.stopPropagation(); cancel(); }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) cancel();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto whitespace-normal rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-black/60 dark:border-slate-700 dark:bg-slate-900 dark:text-white sm:p-6"
    >
      <div className="flex flex-col items-center gap-4 text-center" aria-busy={isBusy}>
        <div aria-hidden="true" className={`flex h-12 w-12 items-center justify-center rounded-xl ${tone === "primary" ? "bg-[#0EA5A0]/10 text-[#0C8C87] dark:text-teal-300" : "bg-red-500/10 text-red-700 dark:text-red-300"}`}>
          {tone === "primary" ? <RotateCcw size={24} /> : <AlertTriangle size={24} />}
        </div>
        <h2 id={`${id}-title`} className="max-w-full break-words text-lg font-bold">{title}</h2>
        {description && <p id={`${id}-description`} className="w-full break-words text-sm leading-relaxed text-slate-600 dark:text-slate-300">{description}</p>}
        <div className="grid w-full grid-cols-2 gap-3 pt-2">
          <button type="button" autoFocus onClick={cancel} disabled={isBusy} className={buttonClass("secondary")}>Batal</button>
          <button type="button" onClick={handleConfirm} disabled={isBusy} className={buttonClass(tone === "primary" ? "primary" : "danger")}>
            {isBusy && <Loader2 size={16} className="shrink-0 animate-spin" aria-hidden="true" />}{confirmLabel}
          </button>
        </div>
      </div>
      {isBusy && <p role="status" className="mt-3 text-center text-sm text-slate-600 dark:text-slate-300">Memproses tindakan…</p>}
      {error && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
    </dialog>
  );
}
