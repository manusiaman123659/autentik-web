"use client";

import { useLayoutEffect, useRef, useState } from "react";
import ConfirmDialog from "./ConfirmDialog";
import { buttonClass } from "./ui";
import type { DraftResource, DraftResourceBinding } from "@/lib/admin-draft-recovery";

export function DraftFileDiscardButton({ recovery, disabled = false, onDiscard }: { recovery: DraftResourceBinding; disabled?: boolean; onDiscard?: () => void }) {
  const [confirming, setConfirming] = useState(false);
  if (!recovery.snapshot || recovery.snapshot.stage === "uploaded") return null;
  return <><button type="button" disabled={disabled} className={buttonClass("secondary", "sm")} onClick={() => setConfirming(true)}>Buang File Draf</button>
    {confirming && <ConfirmDialog title="Buang file draf dari memori?" description="Pilihan ini membuang file lokal dari draf, tidak menghapus Storage dan tidak membatalkan permintaan yang sudah terkirim. Referensi tersimpan tidak diganti otomatis." confirmLabel="Buang File" onCancel={() => setConfirming(false)} onConfirm={() => { if (recovery.isCurrent && !recovery.isCurrent()) return; recovery.update(null); onDiscard?.(); setConfirming(false); }} />}
  </>;
}

export default function DraftRecoveryNotice({ review, busy, message, onRestore, onDiscard, resources = [] }: {
  review: boolean; busy: boolean; message: string; onRestore: () => Promise<void>; onDiscard: () => Promise<void>;
  resources?: [string, DraftResource][];
}) {
  const [discarding, setDiscarding] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => { if (heading.current?.getClientRects().length) heading.current.focus(); }, [review]);
  return <section aria-label="Pemulihan draf sementara" aria-busy={busy} className="space-y-3 rounded-xl border border-[#0EA5A0]/50 bg-white p-4 text-sm text-slate-800 dark:bg-slate-900 dark:text-slate-100">
    <h2 ref={heading} tabIndex={-1} className="font-semibold focus-visible:outline-2 focus-visible:outline-[#0EA5A0]">{review ? "Draf dipulihkan untuk ditinjau" : "Draf sementara tersedia"}</h2>
    <p>{message || "Perubahan sebelumnya tersedia dalam memori sesi ini. Pilih Pulihkan Draf atau Buang Draf. Belum ada perubahan yang disimpan ke server."}</p>
    {resources.length > 0 && <ul className="space-y-1 text-xs">{resources.map(([key, resource]) => <li key={key} className="[overflow-wrap:anywhere]">{resource.name || "File draf"} · {Math.ceil(resource.file.size / 1024)} KB · {resource.stage === "selected" ? "File lokal, belum dikirim" : resource.stage === "uploaded" ? "Unggahan terkonfirmasi, metadata mengikuti status editor" : "Hasil unggahan belum terkonfirmasi"}</li>)}</ul>}
    <div className="flex flex-wrap gap-2">
      {!review && <button type="button" disabled={busy} className={buttonClass()} onClick={() => void onRestore()}>{busy ? "Memeriksa data…" : "Pulihkan Draf"}</button>}
      <button type="button" disabled={busy} className={buttonClass("secondary")} onClick={() => setDiscarding(true)}>Buang Draf</button>
    </div>
    {discarding && <ConfirmDialog title="Buang draf sementara?" description="Draf ini dihapus dari memori sesi. Data server dan file Storage tidak dihapus." confirmLabel="Buang" busy={busy} onCancel={() => setDiscarding(false)} onConfirm={async () => { await onDiscard(); setDiscarding(false); }} />}
  </section>;
}
