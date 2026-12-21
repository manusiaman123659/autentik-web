"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Card, buttonClass } from "./ui";

export function AdminListLoading() {
  return <div role="status" aria-live="polite" className="space-y-3"><p className="text-sm text-slate-600 dark:text-slate-300">Memuat daftar data…</p>{[0, 1, 2, 3].map(item => <div key={item} aria-hidden="true" className="h-12 rounded-lg bg-slate-200 motion-safe:animate-pulse dark:bg-slate-800" />)}</div>;
}
export function AdminListFailure({ permission = false, retry }: { permission?: boolean; retry?: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return <Card className="space-y-3 p-5"><h2 className="font-semibold text-slate-900 dark:text-white">{permission ? "Akses data tidak diizinkan" : "Daftar belum dapat dimuat"}</h2>
    <p role="alert" className="text-sm text-slate-700 dark:text-slate-200">{permission ? "Periksa izin akun Anda atau hubungi Super Admin. Tidak ada data yang diubah." : "Pengambilan data gagal. Ini bukan berarti database kosong. Anda dapat mencoba memuat ulang tanpa mengulang tindakan simpan atau arsip."}</p>
    <button type="button" className={buttonClass("secondary")} disabled={pending} onClick={() => startTransition(() => { if (retry) retry(); else router.refresh(); })}>{pending ? "Memuat ulang…" : "Coba muat ulang"}</button>
  </Card>;
}
export default function AdminListErrorBoundary({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <AdminListFailure retry={retry} />;
}
