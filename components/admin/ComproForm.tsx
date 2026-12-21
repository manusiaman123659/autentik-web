"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Save } from "lucide-react";
import { saveComproManifest } from "@/lib/actions/compro";
import { inputClass, labelClass, buttonClass } from "@/components/admin/ui";
import { AdminFileDropzone } from "@/components/admin/ui/AdminFileDropzone";
import { useEditorialForm } from "./EditorialForm";
import { useToast } from "@/components/admin/Toast";
import type { ComproSettings } from "@/lib/validations/comproSchema";

export default function ComproForm({ initial }: { initial: ComproSettings }) {
  const router = useRouter();
  const { toast } = useToast();

  const [title, setTitle] = useState(initial.title);
  const [year, setYear] = useState(initial.year ?? "");
  const [pdfUrl, setPdfUrl] = useState(initial.pdfUrl ?? "");
  const [pdfFilename, setPdfFilename] = useState(initial.pdfFilename ?? "");

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const submitLock = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const [formRef, editor] = useEditorialForm({
    value: [title, year, pdfUrl, pdfFilename],
    busy,
    uploading,
    errors,
    labels: {
      title: "Judul",
      year: "Tahun",
      pdfUrl: "File PDF",
      pdfFilename: "Nama file PDF",
    },
  });

  const setField = (key: string, value: string) => {
    if (key === "title") setTitle(value);
    if (key === "year") setYear(value);
    setErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleSubmit = async () => {
    if (submitLock.current || uploading) return;
    submitLock.current = true;
    setBusy(true);
    setErrors({});
    try {
      const result = await saveComproManifest({
        title,
        year,
        pdfUrl: pdfUrl || null,
        pdfFilename: pdfFilename || null,
      });
      if (!result.success) {
        setErrors(result.errors ?? {});
        editor.report(result.message);
        toast("error", result.message);
        return;
      }
      toast("success", result.message);
      editor.accept();
      router.refresh();
    } catch {
      editor.report(
        "Penyimpanan belum dapat dikonfirmasi. Draf dan referensi PDF tetap tersedia.",
      );
    } finally {
      submitLock.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <form
      ref={formRef}
      noValidate
      aria-busy={busy}
      onSubmit={(event) => {
        event.preventDefault();
        void handleSubmit();
      }}
      className="max-w-3xl space-y-6"
    >
      {editor.feedback}
      <fieldset disabled={busy} className="contents">
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
          <h2 className="text-base font-bold text-slate-900 dark:text-white mb-5">
            Informasi Company Profile
          </h2>
          <div className="grid sm:grid-cols-2 gap-5">
            <div>
              <label htmlFor={editor.id("title")} className={labelClass}>
                Judul *
              </label>
              <input
                {...editor.field("title", true)}
                className={inputClass}
                value={title}
                onChange={(e) => setField("title", e.target.value)}
                placeholder="Profil Perusahaan PT Autentik Karya Analitika 2026"
                maxLength={80}
              />
              {editor.error("title")}
            </div>
            <div>
              <label htmlFor={editor.id("year")} className={labelClass}>
                Tahun (opsional)
              </label>
              <input
                {...editor.field("year")}
                className={inputClass}
                value={year}
                onChange={(e) => setField("year", e.target.value)}
                placeholder="2026"
                maxLength={4}
              />
              {editor.error("year")}
            </div>
          </div>

          <div className="mt-6">
            <AdminFileDropzone
              id={editor.id("pdfUrl")}
              label="File PDF (opsional)"
              kind="pdf"
              pathPrefix="compro"
              maxSizeMB={50}
              value={pdfUrl}
              filename={pdfFilename}
              disabled={busy}
              allowUrlFallback
              error={errors.pdfUrl}
              helperText="File PDF ini ditampilkan langsung di halaman publik /about sebagai viewer company profile. Jika kosong, situs memakai PDF bawaan."
              onUploadingChange={setUploading}
              onChange={(url, meta) => {
                setPdfUrl(url);
                setPdfFilename(meta?.name ?? (url ? "" : ""));
                setErrors((prev) => {
                  const next = { ...prev };
                  delete next.pdfUrl;
                  return next;
                });
              }}
            />
          </div>
        </section>

        <p className="text-sm text-slate-600 dark:text-slate-300">
          File di Storage tidak dihapus. Melepas referensi PDF baru berlaku setelah Simpan; halaman publik kemudian menggunakan PDF bawaan.
        </p>

        <div className="flex justify-end pb-10">
          <button
            type="submit"
            disabled={busy || uploading}
            className={buttonClass()}
          >
            {busy ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Save size={16} />
            )}
            Simpan Perubahan
          </button>
        </div>
      </fieldset>
    </form>
  );
}
