"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Loader2,
  Save,
  Wand2,
} from "lucide-react";
import { upsertBrand } from "@/lib/actions/brands";
import { inputClass, labelClass, buttonClass } from "@/components/admin/ui";
import { useEditorialForm } from "./EditorialForm";
import { useToast } from "@/components/admin/Toast";
import MediaUploadField from "@/components/admin/MediaUploadField";
import { brandSegments } from "@/lib/validations/brandSchema";
import type { BrandRow } from "@/lib/admin-data";
import { draftVersion } from "@/lib/admin-draft-recovery";
import { AdminDraftBoundary } from "./useAdminCreateIdentity";

const brandDraft = (row?: BrandRow) => [row?.name ?? "", row?.id ?? "", row?.segment ?? "HSE", row?.segment_color ?? "#0EA5A0", row?.tagline ?? "", row?.description ?? "", row?.accent_color ?? "#0EA5A0", row?.logo_light ?? "", row?.logo_dark ?? "", row?.is_active ?? true, row?.sort_order ?? 0] as const;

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

function ColorField({
  id,
  label,
  value,
  fallback,
  onChange,
  errorMessage,
}: {
  id: string;
  label: string;
  value: string;
  fallback: string;
  onChange: (hex: string) => void;
  errorMessage?: string;
}) {
  const normalized = /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
  return (
    <div>
      <label htmlFor={id} className={labelClass}>{label} *</label>
      <div className="flex items-stretch gap-2">
        <input
          type="color"
          aria-label={`Pilih ${label.toLowerCase()}`}
          value={normalized}
          onChange={(e) => onChange(e.target.value)}
          className="h-11 w-12 shrink-0 rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-950 p-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#0EA5A0]"
        />
        <input
          id={id} aria-required="true" aria-invalid={Boolean(errorMessage)} aria-describedby={errorMessage ? id + "-error" : undefined}
          className={inputClass}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={fallback}
        />
      </div>
      {errorMessage && <p id={id + "-error"} className="mt-1 text-xs text-red-700 dark:text-red-300">{errorMessage}</p>}
    </div>
  );
}

export default function BrandForm({ initial }: { initial?: BrandRow }) {
  return <AdminDraftBoundary kind="brand" recordId={initial?.id}>{identity => <BrandFormFields initial={initial} instanceId={identity.instanceId} />}</AdminDraftBoundary>;
}

function BrandFormFields({ initial, instanceId }: { initial?: BrandRow; instanceId?: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const isEdit = Boolean(initial);
  const initialName = initial?.name ?? "";

  const active = useRef(true);
  const submitLock = useRef(false);
  const logoBusy = useRef({ light: false, dark: false });
  const [uploadVersion, setUploadVersion] = useState(0);
  const [closing, setClosing] = useState(false);

  const [id] = useState(initial?.id ?? "");
  const [name, setName] = useState(initial?.name ?? "");
  const [slug, setSlug] = useState(initial?.id ?? "");
  const [segment, setSegment] = useState(initial?.segment ?? "HSE");
  const [segmentColor, setSegmentColor] = useState(
    initial?.segment_color ?? "#0EA5A0"
  );
  const [tagline, setTagline] = useState(initial?.tagline ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [accentColor, setAccentColor] = useState(
    initial?.accent_color ?? "#0EA5A0"
  );
  const [logoLight, setLogoLight] = useState(initial?.logo_light ?? "");
  const [logoDark, setLogoDark] = useState(initial?.logo_dark ?? "");
  const [isActive, setIsActive] = useState(initial?.is_active ?? true);
  const [sortOrder, setSortOrder] = useState(initial?.sort_order ?? 0);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [uploadingLight, setUploadingLight] = useState(false);
  const [uploadingDark, setUploadingDark] = useState(false);
  const isLogoUploading = uploadingLight || uploadingDark;
  const [formRef, editor] = useEditorialForm({ value: [name, slug, segment, segmentColor, tagline, description, accentColor, logoLight, logoDark, isActive, sortOrder], busy, uploading: isLogoUploading, errors,
    recovery: { identity: { kind: "brand", recordId: initial?.id ?? null, instanceId }, version: draftVersion(initial),
      normalizeSource: source => brandDraft(source.record as unknown as BrandRow),
      apply: value => { const next = value as ReturnType<typeof brandDraft>; setName(next[0]); setSlug(next[1]); setSegment(next[2]); setSegmentColor(next[3]); setTagline(next[4]); setDescription(next[5]); setAccentColor(next[6]); setLogoLight(next[7]); setLogoDark(next[8]); setIsActive(next[9]); setSortOrder(next[10]); setErrors({}); logoBusy.current = { light: false, dark: false }; setUploadingLight(false); setUploadingDark(false); setBusy(false); submitLock.current = false; setClosing(false); setUploadVersion(version => version + 1); } },
    labels: { name: "Nama merek", slug: "Slug", segment: "Segmen", segmentColor: "Warna segmen", accentColor: "Warna aksen", tagline: "Tagline", description: "Deskripsi", sortOrder: "Urutan", logoLight: "Logo mode terang", logoDark: "Logo mode gelap" }, ids: { logoLight: "brand-logo-light", logoDark: "brand-logo-dark" } });

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const setField = (key: string, value: string) => {
    if (key === "name") setName(value);
    if (key === "slug") setSlug(value);
    if (key === "tagline") setTagline(value);
    if (key === "description") setDescription(value);
    if (key === "logoLight") setLogoLight(value);
    if (key === "logoDark") setLogoDark(value);
    setErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const cancel = () => {
    editor.leave(() => {
      if (!active.current) return;
      active.current = false; setClosing(true);
      setUploadVersion(version => version + 1);
      router.push("/admin/merek");
    });
  };

  const handleSubmit = async () => {
    if (editor.recoverySubmitBlocked) return;
    if (!active.current || busy || isLogoUploading || logoBusy.current.light || logoBusy.current.dark || submitLock.current) return;
    submitLock.current = true;
    setBusy(true);
    setErrors({});
    try {
      const result = await upsertBrand({
        id: id || undefined, name, slug, segment, segmentColor, tagline, description,
        accentColor, logoLight, logoDark, isActive, sortOrder: Number(sortOrder) || 0,
      });
      if (!active.current || !editor.isCurrent()) return;
      if (!result.success) {
        editor.report(result.message);
        setErrors(result.errors ?? {}); toast("error", result.message); return;
      }
      toast("success", result.message);
      if (isEdit) editor.accept(); else if (!editor.completeCreate()) return;
      setUploadVersion(version => version + 1);
      if (isEdit) {
        router.refresh();
      } else {
        active.current = false; setClosing(true); router.push("/admin/merek");
      }
    } catch {
      if (active.current && editor.isCurrent()) { editor.markUnknown(); editor.report("Penyimpanan merek belum dapat dikonfirmasi. Draft tetap tersedia; periksa data sebelum mencoba kembali."); }
    } finally {
      submitLock.current = false;
      if (active.current) setBusy(false);
    }
  };

  return (
    <form ref={formRef} noValidate aria-busy={busy} onSubmit={event => { event.preventDefault(); void handleSubmit(); }} className="max-w-3xl space-y-6">
      {editor.feedback}
      <p className="text-sm text-slate-600 dark:text-slate-300">Tanda * wajib diisi. Logo bersifat opsional. Perubahan hanya berlaku setelah disimpan.</p>
      <fieldset disabled={busy || closing || editor.recoveryBlocked} className="contents">

      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
        <h2 className="text-base font-bold text-slate-900 dark:text-white mb-5">
          Informasi Merek
        </h2>
        <div className="grid sm:grid-cols-2 gap-5">
          <div>
            <label htmlFor={editor.id("name")} className={labelClass}>Nama Merek *</label>
            <input
              {...editor.field("name", true)}
              className={inputClass}
              value={name}
              onChange={(e) => setField("name", e.target.value)}
              placeholder="Talpha"
            />
            {isEdit && name.trim() !== initialName.trim() && (
              <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
                Mengubah nama merek tidak otomatis memperbarui produk yang sudah
                memakai nama lama — produk tersebut bisa berhenti muncul di
                filter brand terkait.
              </p>
            )}
            {editor.error("name")}
          </div>
          <div>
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
                placeholder="talpha"
              />
              <button
                type="button"
                onClick={() => setSlug(slugify(name))}
                disabled={!name.trim()}
                title="Generate slug otomatis dari nama merek"
                className={buttonClass("secondary", "sm")}
              >
                <Wand2 size={15} />
                Buat slug
              </button>
            </div>
            {editor.error("slug")}
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Kode unik merek: gunakan huruf kecil, angka, dan tanda hubung. Tombol Buat slug menggunakan nama merek.</p>
          </div>
          <div>
            <label htmlFor={editor.id("segment")} className={labelClass}>Segmen *</label>
            <select
              {...editor.field("segment", true)}
              className={inputClass}
              value={segment}
              onChange={(e) => setSegment(e.target.value as typeof segment)}
            >
              {brandSegments.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
            {editor.error("segment")}
          </div>
          <ColorField
            id={editor.id("segmentColor")}
            label="Warna Segmen"
            value={segmentColor}
            fallback="#0EA5A0"
            onChange={setSegmentColor}
            errorMessage={errors.segmentColor}
          />
          <ColorField
            id={editor.id("accentColor")}
            label="Warna Aksen"
            value={accentColor}
            fallback="#0EA5A0"
            onChange={setAccentColor}
            errorMessage={errors.accentColor}
          />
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
          <div className="sm:col-span-2">
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="w-4 h-4 rounded accent-[#0EA5A0]"
              />
              <span className="text-sm text-slate-700 dark:text-slate-300">
                Aktif & tampil publik (strip brand halaman utama & filter produk)
              </span>
            </label>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
        <h2 className="text-base font-bold text-slate-900 dark:text-white mb-5">
          Konten & Logo
        </h2>
        <div className="space-y-5">
          <div>
            <label htmlFor={editor.id("tagline")} className={labelClass}>Tagline (opsional)</label>
            <input
              {...editor.field("tagline")}
              className={inputClass}
              value={tagline}
              onChange={(e) => setField("tagline", e.target.value)}
              placeholder="Smart Air Quality Monitoring Devices"
            />
            {editor.error("tagline")}
          </div>
          <div>
            <label htmlFor={editor.id("description")} className={labelClass}>Deskripsi (opsional)</label>
            <textarea
              {...editor.field("description")}
              rows={4}
              className={inputClass}
              value={description}
              onChange={(e) => setField("description", e.target.value)}
              placeholder="Deskripsi singkat merek."
            />
            {editor.error("description")}
          </div>
          <div className="grid sm:grid-cols-2 gap-5">
            <MediaUploadField key={`light-${uploadVersion}`} id="brand-logo-light"
              recovery={editor.resource("logoLight")}
              label="Logo Light (mode terang)"
              value={logoLight}
              pathPrefix="brands" errorContext="Logo light merek" previewSurface="contrast"
              disabled={busy || closing || editor.recoveryBlocked} fieldError={errors.logoLight}
              onChange={url => { if (active.current) setField("logoLight", url); }}
              onUploadingChange={uploading => {
                if (!active.current) return;
                logoBusy.current.light = uploading; setUploadingLight(uploading);
              }}
            />
            <MediaUploadField key={`dark-${uploadVersion}`} id="brand-logo-dark"
              recovery={editor.resource("logoDark")}
              label="Logo Dark (mode gelap)"
              value={logoDark}
              pathPrefix="brands" errorContext="Logo dark merek" previewSurface="contrast"
              disabled={busy || closing || editor.recoveryBlocked} fieldError={errors.logoDark}
              onChange={url => { if (active.current) setField("logoDark", url); }}
              onUploadingChange={uploading => {
                if (!active.current) return;
                logoBusy.current.dark = uploading; setUploadingDark(uploading);
              }}
            />
          </div>
        </div>
      </section>

      <div className="flex items-center justify-end gap-3 pt-2 pb-10">
        <button
          type="button"
          onClick={cancel}
          className={buttonClass("secondary")}
        >
          Batal
        </button>
        <button
          type="submit"
          disabled={busy || closing || isLogoUploading || editor.recoverySubmitBlocked}
          className={buttonClass()}
        >
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
          {isEdit ? "Simpan Perubahan" : "Tambah Merek"}
        </button>
      </div>
      </fieldset>
    </form>
  );
}
