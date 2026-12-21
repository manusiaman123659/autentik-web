"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Save, Wand2 } from "lucide-react";
import { upsertCareer } from "@/lib/actions/careers";
import { inputClass, labelClass, buttonClass } from "@/components/admin/ui";
import { useEditorialForm } from "./EditorialForm";
import { useToast } from "@/components/admin/Toast";
import type { CareerRow } from "@/lib/admin-data";
import { draftVersion } from "@/lib/admin-draft-recovery";
import { AdminDraftBoundary } from "./useAdminCreateIdentity";
import {
  careerLocations,
  careerTypes,
  careerBadgeColors,
} from "@/lib/validations/careerSchema";

const listToText = (arr: string[] | undefined): string =>
  (arr ?? []).join("\n");

const textToList = (text: string): string[] =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

const careerDraft = (row?: CareerRow) => [row?.slug ?? "", row?.title ?? "", row?.department ?? "", row?.location ?? "Office", row?.type ?? "Full-time", row?.type_badge_color ?? "green", row?.status ?? "open", row?.sort_order ?? 0, row?.summary ?? "", row?.description ?? "", listToText(row?.responsibilities), listToText(row?.requirements), listToText(row?.benefits)] as const;

const slugify = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[àáâäãå]/g, "a")
    .replace(/[èéêë]/g, "e")
    .replace(/[ìíîï]/g, "i")
    .replace(/[òóôöõ]/g, "o")
    .replace(/[ùúûü]/g, "u")
    .replace(/[ýÿ]/g, "y")
    .replace(/ñ/g, "n")
    .replace(/ç/g, "c")
    .replace(/œ/g, "oe")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");

export default function CareerForm({ initial }: { initial?: CareerRow }) {
  return <AdminDraftBoundary kind="career" recordId={initial?.id}>{identity => <CareerFormFields initial={initial} instanceId={identity.instanceId} />}</AdminDraftBoundary>;
}

function CareerFormFields({ initial, instanceId }: { initial?: CareerRow; instanceId?: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const isEdit = Boolean(initial);

  const [id] = useState(initial?.id ?? "");
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [department, setDepartment] = useState(initial?.department ?? "");
  const [location, setLocation] = useState(initial?.location ?? "Office");
  const [type, setType] = useState(initial?.type ?? "Full-time");
  const [typeBadgeColor, setTypeBadgeColor] = useState(
    initial?.type_badge_color ?? "green"
  );
  const [status, setStatus] = useState(initial?.status ?? "open");
  const [sortOrder, setSortOrder] = useState(initial?.sort_order ?? 0);
  const [summary, setSummary] = useState(initial?.summary ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [responsibilitiesText, setResponsibilitiesText] = useState(
    listToText(initial?.responsibilities)
  );
  const [requirementsText, setRequirementsText] = useState(
    listToText(initial?.requirements)
  );
  const [benefitsText, setBenefitsText] = useState(
    listToText(initial?.benefits)
  );

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const submitLock = useRef(false);
  const [formRef, editor] = useEditorialForm({ value: [slug, title, department, location, type, typeBadgeColor, status, sortOrder, summary, description, responsibilitiesText, requirementsText, benefitsText], busy, errors,
    recovery: { identity: { kind: "career", recordId: initial?.id ?? null, instanceId }, version: draftVersion(initial),
      normalizeSource: source => careerDraft(source.record as unknown as CareerRow),
      apply: value => { const next = value as ReturnType<typeof careerDraft>; setSlug(next[0]); setTitle(next[1]); setDepartment(next[2]); setLocation(next[3]); setType(next[4]); setTypeBadgeColor(next[5]); setStatus(next[6]); setSortOrder(next[7]); setSummary(next[8]); setDescription(next[9]); setResponsibilitiesText(next[10]); setRequirementsText(next[11]); setBenefitsText(next[12]); setErrors({}); setBusy(false); submitLock.current = false; } },
    labels: { slug: "Slug", title: "Judul posisi", department: "Departemen", location: "Lokasi", type: "Tipe pekerjaan", typeBadgeColor: "Warna badge", status: "Status arsip lokal", sortOrder: "Urutan", summary: "Ringkasan", description: "Deskripsi", responsibilities: "Tanggung jawab", requirements: "Persyaratan", benefits: "Fasilitas" } });

  const setField = (key: string, value: string) => {
    if (key === "slug") setSlug(value);
    if (key === "title") setTitle(value);
    if (key === "department") setDepartment(value);
    if (key === "summary") setSummary(value);
    if (key === "description") setDescription(value);
    setErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleSubmit = async () => {
    if (editor.recoverySubmitBlocked) return;
    if (submitLock.current) return;
    submitLock.current = true;
    setBusy(true);
    setErrors({});
    try {
      const result = await upsertCareer({
        id: id || undefined,
        slug,
        title,
        department,
        location,
        type,
        typeBadgeColor,
        status,
        sortOrder: Number(sortOrder) || 0,
        summary,
        description,
        responsibilities: textToList(responsibilitiesText),
        requirements: textToList(requirementsText),
        benefits: textToList(benefitsText),
      });
      if (!editor.isCurrent()) return;
      if (!result.success) {
        setErrors(result.errors ?? {});
        editor.report(result.message);
        toast("error", result.message);
        return;
      }
      toast("success", result.message);
      if (isEdit) editor.accept(); else if (!editor.completeCreate()) return;
      if (isEdit) {
        router.refresh();
      } else {
        router.push("/admin/karir");
      }
    } catch { if (editor.isCurrent()) { editor.markUnknown(); editor.report("Penyimpanan belum dapat dikonfirmasi. Draft tetap tersedia; periksa data sebelum mencoba kembali."); } }
    finally { submitLock.current = false; setBusy(false); }
  };

  return (
    <form ref={formRef} noValidate onSubmit={event => { event.preventDefault(); void handleSubmit(); }} className="max-w-3xl space-y-6" aria-busy={busy}>
      {editor.feedback}
      <p className="text-sm text-slate-600 dark:text-slate-300">Tanda * wajib diisi. Form ini mengelola arsip lokal; lowongan publik tetap berasal dari Recruitment API.</p>
      <fieldset disabled={busy || editor.recoveryBlocked} className="contents">

      {/* Inti */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
        <h2 className="text-base font-bold text-slate-900 dark:text-white mb-5">
          Informasi Posisi
        </h2>
        <div className="grid sm:grid-cols-2 gap-5">
          <div>
            <label htmlFor={editor.id("title")} className={labelClass}>Judul Posisi *</label>
            <input
              {...editor.field("title", true)}
              className={inputClass}
              value={title}
              onChange={(e) => setField("title", e.target.value)}
              placeholder="Hardware Engineer"
            />
            {editor.error("title")}
          </div>
          <div>
            <label htmlFor={editor.id("department")} className={labelClass}>Departemen *</label>
            <input
              {...editor.field("department", true)}
              className={inputClass}
              value={department}
              onChange={(e) => setField("department", e.target.value)}
              placeholder="Engineering"
            />
            {editor.error("department")}
          </div>
          <div>
            <label htmlFor={editor.id("location")} className={labelClass}>Lokasi *</label>
            <select
              {...editor.field("location", true)}
              className={inputClass}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
            >
              {careerLocations.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
            {editor.error("location")}
          </div>
          <div>
            <label htmlFor={editor.id("type")} className={labelClass}>Tipe Pekerjaan *</label>
            <select
              {...editor.field("type", true)}
              className={inputClass}
              value={type}
              onChange={(e) => setType(e.target.value)}
            >
              {careerTypes.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
            {editor.error("type")}
          </div>
          <div className="sm:col-span-2">
            <label htmlFor={editor.id("status")} className={labelClass}>Status arsip lokal</label>
            <select
              {...editor.field("status")}
              className={inputClass}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="open">Terbuka (arsip lokal)</option>
              <option value="closed">Ditutup (arsip lokal)</option>
            </select>
            {editor.error("status")}
          </div>
        </div>
      </section>

      {/* Konten */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
        <h2 className="text-base font-bold text-slate-900 dark:text-white mb-5">
          Deskripsi Posisi
        </h2>
        <div className="space-y-5">
          <div>
            <label htmlFor={editor.id("summary")} className={labelClass}>Ringkasan *</label>
            <textarea
              {...editor.field("summary", true)}
              rows={2}
              className={inputClass}
              value={summary}
              onChange={(e) => setField("summary", e.target.value)}
              placeholder="Ringkasan singkat posisi untuk tampilan list."
            />
            {editor.error("summary")}
          </div>
          <div>
            <label htmlFor={editor.id("description")} className={labelClass}>Deskripsi *</label>
            <textarea
              {...editor.field("description", true)}
              rows={5}
              className={inputClass}
              value={description}
              onChange={(e) => setField("description", e.target.value)}
              placeholder="Deskripsi lengkap pekerjaan."
            />
            {editor.error("description")}
          </div>
        </div>
      </section>

      {/* Rincian */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
        <h2 className="text-base font-bold text-slate-900 dark:text-white mb-5">
          Rincian Lowongan
        </h2>
        <div className="space-y-5">
          <div>
            <label htmlFor={editor.id("responsibilities")} className={labelClass}>Tanggung Jawab Utama (opsional)</label>
            <textarea
              {...editor.field("responsibilities")}
              rows={4}
              className={inputClass}
              value={responsibilitiesText}
              onChange={(e) => setResponsibilitiesText(e.target.value)}
              placeholder="Satu tanggung jawab per baris."
            />
            <p className="mt-1 text-xs text-slate-400">
              Tulis satu item per baris.
            </p>
          </div>
          <div>
            <label htmlFor={editor.id("requirements")} className={labelClass}>Kualifikasi & Persyaratan (opsional)</label>
            <textarea
              {...editor.field("requirements")}
              rows={4}
              className={inputClass}
              value={requirementsText}
              onChange={(e) => setRequirementsText(e.target.value)}
              placeholder="Satu persyaratan per baris."
            />
            <p className="mt-1 text-xs text-slate-400">
              Tulis satu item per baris.
            </p>
          </div>
          <div>
            <label htmlFor={editor.id("benefits")} className={labelClass}>Fasilitas & Benefit (opsional)</label>
            <textarea
              {...editor.field("benefits")}
              rows={4}
              className={inputClass}
              value={benefitsText}
              onChange={(e) => setBenefitsText(e.target.value)}
              placeholder="Satu benefit per baris."
            />
            <p className="mt-1 text-xs text-slate-400">
              Tulis satu item per baris.
            </p>
          </div>
        </div>
      </section>

      {/* Pengaturan tambahan */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
        <h2 className="text-base font-bold text-slate-900 dark:text-white mb-5">
          Pengaturan Tambahan
        </h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label htmlFor={editor.id("slug")} className={labelClass}>Slug (URL) *</label>
            <div className="flex items-stretch gap-2">
              <input
                {...editor.field("slug", true)}
                className={inputClass}
                value={slug}
                onChange={(e) =>
                  setField(
                    "slug",
                    e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-")
                  )
                }
                placeholder="hardware-engineer"
              />
              <button
                type="button"
                onClick={() => setSlug(slugify(title))}
                disabled={!title.trim()}
                title="Generate slug otomatis dari judul posisi"
                className={buttonClass("secondary", "sm")}
              >
                <Wand2 size={15} />
                Buat slug
              </button>
            </div>
            {editor.error("slug")}
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Kode arsip lokal memakai huruf kecil, angka, dan tanda hubung. Ini tidak mengubah lowongan pada Recruitment API.</p>
          </div>
          <div>
            <label htmlFor={editor.id("sortOrder")} className={labelClass}>Urutan tampilan</label>
            <input
              {...editor.field("sortOrder")}
              type="number"
              min={0}
              max={9999}
              className={inputClass}
              value={sortOrder}
              onChange={(e) => setSortOrder(Number(e.target.value) || 0)}
            />
            {editor.error("sortOrder")}
          </div>
          <div>
            <label htmlFor={editor.id("typeBadgeColor")} className={labelClass}>Warna Badge</label>
            <select
              {...editor.field("typeBadgeColor")}
              className={inputClass}
              value={typeBadgeColor}
              onChange={(e) => setTypeBadgeColor(e.target.value)}
            >
              {careerBadgeColors.map((opt) => (
                <option key={opt} value={opt}>
                  {opt === "green"
                    ? "Hijau (Full-time)"
                    : opt === "purple"
                      ? "Ungu (Magang)"
                      : "Biru"}
                </option>
              ))}
            </select>
            {editor.error("typeBadgeColor")}
          </div>
        </div>
      </section>

      <div className="flex items-center justify-end gap-3 pt-2 pb-10">
        <button
          type="button"
          onClick={() => editor.leave(() => router.push("/admin/karir"))}
          className={buttonClass("secondary")}
        >
          Batal
        </button>
        <button
          type="submit"
          disabled={busy || editor.recoverySubmitBlocked}
          className={buttonClass()}
        >
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
          {isEdit ? "Simpan Perubahan" : "Tambah Lowongan"}
        </button>
      </div>
      </fieldset>
    </form>
  );
}
