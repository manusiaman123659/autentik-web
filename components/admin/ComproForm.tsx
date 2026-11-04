"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, FileText, Loader2, Save, Trash2 } from "lucide-react";
import { saveComproManifest } from "@/lib/actions/compro";
import { inputClass, labelClass, buttonClass } from "@/components/admin/ui";
import { useEditorialForm } from "./EditorialForm";
import { useToast } from "@/components/admin/Toast";
import { createClient } from "@/utils/supabase/client";
import type { ComproSettings } from "@/lib/validations/comproSchema";

const MAX_PDF_SIZE = 50 * 1024 * 1024;

export default function ComproForm({ initial }: { initial: ComproSettings }) {
  const router = useRouter();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState(initial.title);
  const [year, setYear] = useState(initial.year ?? "");
  const [pdfUrl, setPdfUrl] = useState(initial.pdfUrl ?? "");
  const [pdfFilename, setPdfFilename] = useState(initial.pdfFilename ?? "");

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const submitLock = useRef(false), uploadLock = useRef(false), mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [formRef, editor] = useEditorialForm({ value: [title, year, pdfUrl, pdfFilename], busy, uploading, errors, labels: { title: "Judul", year: "Tahun", pdfUrl: "File PDF", pdfFilename: "Nama file PDF" } });

  const setField = (key: string, value: string) => {
    if (key === "title") setTitle(value);
    if (key === "year") setYear(value);
    setErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file || busy || uploadLock.current) return;
    setUploadError("");
    if (file.type !== "application/pdf") {
      setUploadError("File harus berupa PDF.");
      return;
    }
    if (file.size > MAX_PDF_SIZE) {
      setUploadError("Ukuran file maksimal 50MB.");
      return;
    }
    uploadLock.current = true; setUploading(true);
    try {
      const supabase = createClient();

      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!mounted.current) return;
      if (!session) {
        setUploadError("Sesi Anda telah berakhir. Silakan masuk kembali.");
        return;
      }

      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-").toLowerCase();
      const path = `compro/${Date.now()}-${safeName}`;
      const { error } = await supabase.storage.from("media").upload(path, file, {
        contentType: "application/pdf",
        upsert: false,
      });
      if (!mounted.current) return;
      if (error) {
        if (error.message.toLowerCase().includes("row-level security")) {
          setUploadError(
            "Akun Anda belum memiliki izin untuk mengunggah PDF. Hubungi Super Admin."
          );
        } else {
          setUploadError("Gagal mengunggah PDF. File lama tetap tersedia; periksa koneksi dan izin akun.");
        }
        return;
      }
      const { data } = supabase.storage.from("media").getPublicUrl(path);
      if (!data.publicUrl) { setUploadError("URL PDF belum dapat dikonfirmasi. File lama tetap tersedia."); return; }
      setPdfUrl(data.publicUrl);
      setPdfFilename(file.name);
    } catch {
      if (mounted.current) setUploadError("Terjadi kesalahan saat mengunggah PDF. File lama tetap tersedia.");
    } finally {
      uploadLock.current = false;
      if (mounted.current) setUploading(false);
    }
  };

  const handleRemovePdf = () => {
    setPdfUrl("");
    setPdfFilename("");
    setUploadError("");
  };

  const handleSubmit = async () => {
    if (submitLock.current || uploadLock.current) return;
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
    } catch { editor.report("Penyimpanan belum dapat dikonfirmasi. Draft dan referensi PDF tetap tersedia."); }
    finally { submitLock.current = false; if (mounted.current) setBusy(false); }
  };

  return (
    <form ref={formRef} noValidate aria-busy={busy} onSubmit={event => { event.preventDefault(); void handleSubmit(); }} className="max-w-3xl space-y-6">
      {editor.feedback}
      <fieldset disabled={busy} className="contents">

      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
        <h2 className="text-base font-bold text-slate-900 dark:text-white mb-5">
          Informasi Company Profile
        </h2>
        <div className="grid sm:grid-cols-2 gap-5">
          <div>
            <label htmlFor={editor.id("title")} className={labelClass}>Judul *</label>
            <input
              {...editor.field("title", true)}
              className={inputClass}
              value={title}
              onChange={(e) => setField("title", e.target.value)}
              placeholder="Company Profile AKA 2026"
              maxLength={80}
            />
            {editor.error("title")}
          </div>
          <div>
            <label htmlFor={editor.id("year")} className={labelClass}>Tahun (opsional)</label>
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

        <p className="mt-6 text-xs text-slate-500 dark:text-slate-400">
          File PDF ini akan ditampilkan langsung di halaman publik /about sebagai viewer company
          profile. Jika tidak ada file kustom, situs memakai PDF bawaan.
        </p>

        <div className="mt-3">
          <label htmlFor={editor.id("pdfUrl")} className={labelClass}>File PDF (opsional)</label>
          <input
            {...editor.field("pdfUrl")}
            ref={fileInputRef}
            type="file"
            accept="application/pdf"
            className="hidden"
            onChange={(e) => {
              void handleFileChange(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <button
            id={editor.id("pdfUrl") + "-browse"}
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="w-full rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:border-[#0EA5A0] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <div className="flex flex-col items-center justify-center gap-2 py-10 px-4">
              {uploading ? (
                <Loader2 size={28} className="animate-spin text-[#0EA5A0]" />
              ) : (
                <FileText size={28} className="text-slate-400" />
              )}
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                {uploading ? "Mengunggah..." : "Pilih & Unggah PDF"}
              </p>
              <p className="text-xs text-slate-400">PDF — maksimal 50MB</p>
            </div>
          </button>
          {(uploadError || errors.pdfUrl) && <p id={editor.id("pdfUrl") + "-error"} role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">{uploadError || errors.pdfUrl}</p>}
        </div>

        {pdfUrl ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3">
            <div className="flex items-center gap-3 min-w-0">
              <FileText size={18} className="text-[#0EA5A0] flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                  {pdfFilename || "File PDF"}
                </p>
                <a
                  href={pdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-[#0EA5A0] hover:underline"
                >
                  <ExternalLink size={12} />
                  Buka file
                </a>
              </div>
            </div>
            <button
              type="button"
              onClick={handleRemovePdf}
              disabled={uploading}
              className={buttonClass("secondary", "sm")}
            >
              <Trash2 size={14} />
              Lepaskan PDF
            </button>
          </div>
        ) : (
          <p className="mt-4 text-xs text-slate-400 dark:text-slate-500">
            Belum ada file kustom — halaman /about memakai PDF bawaan.
          </p>
        )}
      </section>
      <p className="text-sm text-slate-600 dark:text-slate-300">File di Storage tidak dihapus. Melepas referensi PDF baru berlaku setelah Simpan; halaman publik kemudian menggunakan PDF bawaan.</p>

      <div className="flex justify-end pb-10">
        <button
          type="submit"
          disabled={busy || uploading}
          className={buttonClass()}
        >
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
          Simpan Perubahan
        </button>
      </div>
      </fieldset>
    </form>
  );
}
