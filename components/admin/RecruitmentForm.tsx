"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Save } from "lucide-react";
import { saveRecruitmentUrl } from "@/lib/actions/recruitment";
import { inputClass, labelClass, buttonClass } from "@/components/admin/ui";
import { useEditorialForm } from "./EditorialForm";
import { useToast } from "@/components/admin/Toast";

export default function RecruitmentForm({
  initialUrl,
}: {
  initialUrl: string;
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [url, setUrl] = useState(initialUrl);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const submitLock = useRef(false);
  const [formRef, editor] = useEditorialForm({ value: url, busy, errors, labels: { url: "URL pendaftaran" } });

  const handleSubmit = async () => {
    if (submitLock.current) return;
    submitLock.current = true;
    setBusy(true);
    setErrors({});
    try {
      const result = await saveRecruitmentUrl({ url });
      if (!result.success) {
        setErrors(result.errors ?? {});
        editor.report(result.message);
        toast("error", result.message);
        return;
      }
      toast("success", result.message);
      editor.accept();
      router.refresh();
    } catch { editor.report("Penyimpanan tautan belum dapat dikonfirmasi. Draft tetap tersedia."); }
    finally { submitLock.current = false; setBusy(false); }
  };

  return (
    <form ref={formRef} noValidate aria-busy={busy} onSubmit={event => { event.preventDefault(); void handleSubmit(); }} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 shadow-sm">
      {editor.feedback}
      <fieldset disabled={busy} className="contents">
      <h2 className="text-base font-bold text-slate-900 dark:text-white mb-1">
        Pengaturan Lamaran
      </h2>
      <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
        Tautan eksternal untuk lamaran terbuka dan cadangan CTA. Detail lowongan
        mengutamakan apply_url dari Recruitment API.
      </p>
      <div className="grid sm:grid-cols-[1fr_auto] gap-3 items-start">
        <div>
          <label htmlFor={editor.id("url")} className={labelClass}>URL Pendaftaran (opsional)</label>
          <input
            {...editor.field("url")}
            className={inputClass}
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setErrors((prev) => {
                const next = { ...prev };
                delete next.url;
                return next;
              });
            }}
            placeholder="https://career.mikacares.co.id/"
          />
          {editor.error("url")}
          <p className="mt-1 text-xs text-slate-400">
            Hanya origin HTTPS career.mikacares.co.id atau recruitment.tekna.id yang diperbolehkan. Kosongkan untuk menonaktifkan tautan cadangan; URL API valid tetap digunakan.
          </p>
        </div>
        <button
          type="submit"
          disabled={busy}
          className={buttonClass() + " sm:mt-6"}
        >
          {busy ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <Save size={16} />
          )}
          Simpan
        </button>
      </div>
      </fieldset>
    </form>
  );
}
