"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, Building2, Loader2, MapPin, Network, Plus, Save, X } from "lucide-react";
import type { DistributionEntityRow } from "@/lib/admin-data";
import {
  deleteDistributionEntity,
  saveDistributionEntity,
  toggleDistributionEntity,
} from "@/lib/actions/relasi";
import {
  DISTRIBUTION_TYPE_LABELS,
  type DistributionType,
} from "@/lib/validations/distributionSchema";
import { Badge, TableShell, Td, Th, buttonClass, inputClass, labelClass } from "@/components/admin/ui";
import { useEditorialForm } from "./EditorialForm";
import { SortCell, VisibleToggle } from "@/components/admin/RelasiBits";
import MediaUploadField from "@/components/admin/MediaUploadField";
import ConfirmDialog from "@/components/admin/ConfirmDialog";
import PaginationBar from "@/components/admin/PaginationBar";
import { useToast } from "@/components/admin/Toast";
import { draftVersion } from "@/lib/admin-draft-recovery";
import type { DraftIdentity } from "@/lib/admin-draft-recovery";
import { AdminRelasiBoundary } from "./useAdminCreateIdentity";
import { buildCreateHref, buildRelasiSelectionHref } from "@/lib/admin-create-identity";

const ITEMS_PER_PAGE = 8;

interface FormState {
  id: string;
  name: string;
  legalName: string;
  shortName: string;
  distributionType: DistributionType;
  parentId: string;
  marketSegment: string;
  regionLabel: string;
  city: string;
  province: string;
  address: string;
  phone: string;
  email: string;
  websiteUrl: string;
  contactName: string;
  logoUrl: string;
  description: string;
  isActive: boolean;
  sortOrder: number;
}

const emptyForm: FormState = {
  id: "",
  name: "",
  legalName: "",
  shortName: "",
  distributionType: "distributor",
  parentId: "",
  marketSegment: "",
  regionLabel: "",
  city: "",
  province: "",
  address: "",
  phone: "",
  email: "",
  websiteUrl: "",
  contactName: "",
  logoUrl: "",
  description: "",
  isActive: true,
  sortOrder: 0,
};

function rowToForm(entity: DistributionEntityRow): FormState {
  return {
    id: entity.id,
    name: entity.name,
    legalName: entity.legal_name ?? "",
    shortName: entity.short_name ?? "",
    distributionType: entity.distribution_type,
    parentId: entity.parent_id ?? "",
    marketSegment: entity.market_segment ?? "",
    regionLabel: entity.region_label ?? "",
    city: entity.city ?? "",
    province: entity.province ?? "",
    address: entity.address ?? "",
    phone: entity.phone ?? "",
    email: entity.email ?? "",
    websiteUrl: entity.website_url ?? "",
    contactName: entity.contact_name ?? "",
    logoUrl: entity.logo_url ?? "",
    description: entity.description ?? "",
    isActive: entity.is_active,
    sortOrder: entity.sort_order,
  };
}

function typeTone(type: DistributionType) {
  if (type === "group_distribution") return "teal";
  if (type === "sub_distributor") return "amber";
  return "blue";
}

export default function DistributionTab({ entities }: { entities: DistributionEntityRow[] }) {
  const [page, setPage] = useState(1);
  return <AdminRelasiBoundary kind="distribution" recordIds={entities.map(row => row.id)}>{identity => <DistributionTabFields entities={entities} identity={identity} page={page} setPage={setPage} />}</AdminRelasiBoundary>;
}
function DistributionTabFields({ entities, identity, page, setPage }: { entities: DistributionEntityRow[]; identity: DraftIdentity | null; page: number; setPage: (page: number) => void }) {
  const router = useRouter();
  const { toast } = useToast();
  const [form, setForm] = useState<FormState | null>(() => identity ? identity.recordId ? entities.find(row => row.id === identity.recordId) ? rowToForm(entities.find(row => row.id === identity.recordId)!) : { ...emptyForm, id: identity.recordId } : { ...emptyForm } : null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [formSession, setFormSession] = useState(0);
  const activeSession = useRef(0);
  const uploadBusy = useRef(false);
  const submitLock = useRef(false);
  const [pendingDelete, setPendingDelete] = useState<DistributionEntityRow | null>(null);
  const [formRef, editor] = useEditorialForm({ value: form, busy, uploading, enabled: !!form, focusOnOpen: true, errors,
    recovery: { identity: identity ?? { kind: "distribution", recordId: null }, version: draftVersion(entities.find(row => row.id === form?.id)),
      normalizeSource: source => rowToForm(source.record as unknown as DistributionEntityRow), apply: value => { resetUpload(); setForm(value as FormState | null); setErrors({}); } },
    ids: { logoUrl: "distribution-logo" }, labels: { name: "Nama perusahaan", legalName: "Nama legal", shortName: "Nama singkat", distributionType: "Tipe", parentId: "Parent distributor", marketSegment: "Segmen pasar", regionLabel: "Label wilayah", city: "Kota", province: "Provinsi", address: "Alamat", contactName: "Nama PIC", phone: "Telepon", email: "Email", websiteUrl: "Website", description: "Deskripsi", sortOrder: "Urutan", logoUrl: "Logo perusahaan" } });

  const totalPages = Math.max(1, Math.ceil(entities.length / ITEMS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const startIndex = (safePage - 1) * ITEMS_PER_PAGE;
  const pageItems = entities.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  const entityNames = new Map(entities.map((entity) => [entity.id, entity.name]));

  const resetUpload = () => {
    activeSession.current++;
    setFormSession(activeSession.current);
    uploadBusy.current = false; setUploading(false);
  };

  const closeForm = () => { editor.accept(); editor.reset(null); resetUpload(); setForm(null); setErrors({}); router.replace(buildRelasiSelectionHref(location.pathname + location.search + location.hash, "distribution", null), { scroll: false }); };

  const setField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((current) => (current ? { ...current, [key]: value } : current));
    setErrors((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (editor.recoverySubmitBlocked) return;
    if (!form || uploadBusy.current || submitLock.current) return;
    const session = activeSession.current;
    submitLock.current = true;
    setBusy(true);
    setErrors({});
    try {
      const result = await saveDistributionEntity(form);
      if (session !== activeSession.current || !editor.isCurrent()) return;
      if (!result.success) {
        editor.report(result.message);
        setErrors(result.errors ?? {}); toast("error", result.message); return;
      }
      if (!form.id && !editor.completeCreate()) return;
      toast("success", result.message); closeForm(); router.refresh();
    } catch {
      if (session === activeSession.current && editor.isCurrent()) { editor.markUnknown(); editor.report("Penyimpanan jaringan distribusi belum dapat dikonfirmasi. Draft tetap tersedia."); }
    } finally {
      submitLock.current = false; setBusy(false);
    }
  };

  const handleToggle = async (entity: DistributionEntityRow) => {
    if (editor.recoveryBlocked) return;
    if (submitLock.current) return;
    submitLock.current = true;
    setBusy(true);
    try {
    const result = await toggleDistributionEntity(entity.id, !entity.is_active);
    toast(result.success ? "success" : "error", result.message);
    if (result.success) router.refresh();
    } catch { toast("error", "Status distribusi belum dapat diperbarui. Periksa data sebelum mencoba kembali."); }
    finally { submitLock.current = false; setBusy(false); }
  };

  const commitSort = async (entity: DistributionEntityRow, next: number) => {
    if (editor.recoveryBlocked) return;
    if (next === entity.sort_order || submitLock.current) return;
    submitLock.current = true;
    setBusy(true);
    try {
    const result = await saveDistributionEntity({ ...rowToForm(entity), sortOrder: next });
    toast(result.success ? "success" : "error", result.message);
    if (result.success) router.refresh();
    } catch { toast("error", "Urutan distribusi belum dapat disimpan. Nilai isian tetap tersedia."); }
    finally { submitLock.current = false; setBusy(false); }
  };

  const handleDelete = async () => {
    if (editor.recoveryBlocked) return;
    if (!pendingDelete) return;
    setBusy(true);
    try {
      const result = await deleteDistributionEntity(pendingDelete.id);
      toast(result.success ? "success" : "error", result.message);
      setPendingDelete(null);
      if (result.success) router.refresh();
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button
          type="button"
          data-relasi-focus="distribution:new"
          onClick={() => editor.leave(() => {
            try { router.push(buildCreateHref(location.pathname + location.search + location.hash, "distribution", crypto.randomUUID()), { scroll: false }); }
            catch { toast("error", "Identitas formulir baru belum dapat dibuat. Silakan coba kembali."); }
          }, false, "new-instance")}
          className={buttonClass()}
        >
          <Plus size={15} />
          Tambah Jaringan
        </button>
      </div>

      {form && (
        <form ref={formRef} noValidate aria-busy={busy} onSubmit={submit} className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          {editor.feedback}
          <fieldset disabled={busy || editor.recoveryBlocked} className="contents">
          <div className="mb-6 flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {form.id ? "Edit Jaringan Distribusi" : "Tambah Jaringan Distribusi"}
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Isi hanya informasi perusahaan, wilayah, dan kontak yang sudah terverifikasi.
              </p>
            </div>
            <button
              type="button"
              onClick={() => editor.leave(closeForm)}
              aria-label="Tutup form"
              className={buttonClass("quiet")}
            >
              <X size={18} />
            </button>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white sm:col-span-2">Identitas dan struktur jaringan</h4>
            <div>
              <label htmlFor={editor.id("name")} className={labelClass}>Nama Perusahaan *</label>
              <input {...editor.field("name", true)} className={inputClass} value={form.name} onChange={(e) => setField("name", e.target.value)} placeholder="PT Contoh Distribusi" />
              {editor.error("name")}
            </div>
            <div>
              <label htmlFor={editor.id("legalName")} className={labelClass}>Nama Legal (opsional)</label>
              <input {...editor.field("legalName")} className={inputClass} value={form.legalName} onChange={(e) => setField("legalName", e.target.value)} placeholder="Kosongkan jika sama dengan nama" />
              {editor.error("legalName")}
            </div>
            <div>
              <label htmlFor={editor.id("shortName")} className={labelClass}>Nama Singkat (opsional)</label>
              <input {...editor.field("shortName")} className={inputClass} value={form.shortName} onChange={(e) => setField("shortName", e.target.value)} placeholder="Contoh: MIKA" />
              {editor.error("shortName")}
            </div>
            <div>
              <label htmlFor={editor.id("distributionType")} className={labelClass}>Tipe *</label>
              <select {...editor.field("distributionType", true)} className={inputClass} value={form.distributionType} onChange={(e) => setField("distributionType", e.target.value as DistributionType)}>
                {Object.entries(DISTRIBUTION_TYPE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
              {editor.error("distributionType")}
            </div>
            <div>
              <label htmlFor={editor.id("parentId")} className={labelClass}>Parent Distributor (opsional)</label>
              <select {...editor.field("parentId")} className={inputClass} value={form.parentId} onChange={(e) => setField("parentId", e.target.value)}>
                <option value="">Tanpa parent</option>
                {entities.filter((entity) => entity.id !== form.id).map((entity) => (
                  <option key={entity.id} value={entity.id}>{entity.name}</option>
                ))}
              </select>
              {editor.error("parentId")}
            </div>
            <div>
              <label htmlFor={editor.id("marketSegment")} className={labelClass}>Segmen Pasar (opsional)</label>
              <input {...editor.field("marketSegment")} className={inputClass} value={form.marketSegment} onChange={(e) => setField("marketSegment", e.target.value)} placeholder="Isi sesuai sumber terverifikasi" />
              {editor.error("marketSegment")}
            </div>
            <div>
              <label htmlFor={editor.id("regionLabel")} className={labelClass}>Label Wilayah (opsional)</label>
              <input {...editor.field("regionLabel")} className={inputClass} value={form.regionLabel} onChange={(e) => setField("regionLabel", e.target.value)} placeholder="Contoh: Jawa Tengah" />
              {editor.error("regionLabel")}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor={editor.id("city")} className={labelClass}>Kota (opsional)</label>
                <input {...editor.field("city")} className={inputClass} value={form.city} onChange={(e) => setField("city", e.target.value)} />
                {editor.error("city")}
              </div>
              <div>
                <label htmlFor={editor.id("province")} className={labelClass}>Provinsi (opsional)</label>
                <input {...editor.field("province")} className={inputClass} value={form.province} onChange={(e) => setField("province", e.target.value)} />
                {editor.error("province")}
              </div>
            </div>
            <h4 className="border-t border-slate-200 pt-4 text-sm font-semibold text-slate-900 dark:border-slate-700 dark:text-white sm:col-span-2">Alamat dan kontak perusahaan (opsional)</h4>
            <div className="sm:col-span-2">
              <label htmlFor={editor.id("address")} className={labelClass}>Alamat (opsional)</label>
              <textarea {...editor.field("address")} className={`${inputClass} min-h-20 resize-y`} value={form.address} onChange={(e) => setField("address", e.target.value)} />
              {editor.error("address")}
            </div>
            <div>
              <label htmlFor={editor.id("contactName")} className={labelClass}>Nama PIC (opsional)</label>
              <input {...editor.field("contactName")} className={inputClass} value={form.contactName} onChange={(e) => setField("contactName", e.target.value)} />
              {editor.error("contactName")}
            </div>
            <div>
              <label htmlFor={editor.id("phone")} className={labelClass}>Telepon (opsional)</label>
              <input {...editor.field("phone")} type="tel" className={inputClass} value={form.phone} onChange={(e) => setField("phone", e.target.value)} />
              {editor.error("phone")}
            </div>
            <div>
              <label htmlFor={editor.id("email")} className={labelClass}>Email (opsional)</label>
              <input {...editor.field("email")} type="email" className={inputClass} value={form.email} onChange={(e) => setField("email", e.target.value)} />
              {editor.error("email")}
            </div>
            <div>
              <label htmlFor={editor.id("websiteUrl")} className={labelClass}>Website (opsional)</label>
              <input {...editor.field("websiteUrl")} className={inputClass} value={form.websiteUrl} onChange={(e) => setField("websiteUrl", e.target.value)} placeholder="https://example.com" />
              {editor.error("websiteUrl")}
            </div>
            <div className="sm:col-span-2">
              <label htmlFor={editor.id("description")} className={labelClass}>Deskripsi / Peran (opsional)</label>
              <textarea {...editor.field("description")} className={`${inputClass} min-h-20 resize-y`} value={form.description} onChange={(e) => setField("description", e.target.value)} placeholder="Contoh: Marketing dan Distribusi" />
              {editor.error("description")}
            </div>
            <div className="sm:col-span-2">
              <MediaUploadField key={formSession} id="distribution-logo" label="Logo Perusahaan" value={form.logoUrl}
                recovery={editor.resource("logo")}
                pathPrefix="distribution" errorContext="Logo jaringan distribusi" disabled={busy || editor.recoveryBlocked} fieldError={errors.logoUrl}
                onChange={(url) => { if (activeSession.current === formSession) setField("logoUrl", url); }}
                onUploadingChange={(value) => {
                  if (activeSession.current !== formSession) return;
                  uploadBusy.current = value; setUploading(value);
                }} />
            </div>
            <div>
              <label htmlFor={editor.id("sortOrder")} className={labelClass}>Urutan</label>
              <input {...editor.field("sortOrder")} type="number" min={0} max={9999} className={inputClass} value={form.sortOrder} onChange={(e) => setField("sortOrder", Number(e.target.value) || 0)} />
              {editor.error("sortOrder")}
            </div>
            <div className="flex items-end pb-2">
              <label className="flex cursor-pointer items-center gap-3">
                <input type="checkbox" checked={form.isActive} onChange={(e) => setField("isActive", e.target.checked)} className="h-4 w-4 rounded accent-[#0EA5A0]" />
                <span className="text-sm text-slate-700 dark:text-slate-300">Aktif dan tampil di publik</span>
              </label>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-6">
            <button type="button" onClick={() => editor.leave(closeForm)} className={buttonClass("secondary")}>Batal</button>
            <button type="submit" disabled={busy || uploading || editor.recoverySubmitBlocked} className={buttonClass()}>
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
              Simpan
            </button>
          </div>
          </fieldset>
        </form>
      )}

      {entities.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white py-14 text-center dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800">
            <Network size={24} />
          </div>
          <h3 className="mb-1 text-base font-bold text-slate-900 dark:text-white">Belum ada jaringan distribusi</h3>
          <p className="mx-auto max-w-md text-sm text-slate-500 dark:text-slate-400">Tambahkan data distributor yang sudah terverifikasi untuk ditampilkan di halaman publik.</p>
        </div>
      ) : (
        <TableShell>
          <thead><tr><Th>Perusahaan</Th><Th>Tipe</Th><Th>Parent / Wilayah</Th><Th>Aktif</Th><Th>Urutan</Th><Th className="text-right">Aksi</Th></tr></thead>
          <tbody>
            {pageItems.map((entity) => (
              <tr key={entity.id} className="transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <Td>
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700">
                      {entity.logo_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={entity.logo_url} alt={entity.name} className="h-full w-full object-contain p-1" />
                      ) : <Building2 size={16} className="text-slate-300 dark:text-slate-600" />}
                    </div>
                    <div className="min-w-0"><span className="block truncate font-semibold text-slate-900 dark:text-white">{entity.name}</span><span className="text-xs text-slate-400">{entity.short_name || entity.legal_name || "Tanpa nama singkat"}</span></div>
                  </div>
                </Td>
                <Td><Badge label={DISTRIBUTION_TYPE_LABELS[entity.distribution_type]} tone={typeTone(entity.distribution_type)} /></Td>
                <Td>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {entity.parent_id && <span className="block">Parent: {entityNames.get(entity.parent_id) ?? "Tidak ditemukan"}</span>}
                    {(entity.region_label || entity.city || entity.province) ? <span className="flex items-center gap-1"><MapPin size={12} />{entity.region_label || entity.city || entity.province}</span> : <span>Belum ada wilayah</span>}
                  </div>
                </Td>
                <Td><VisibleToggle checked={entity.is_active} disabled={busy || editor.recoveryBlocked} onToggle={() => handleToggle(entity)} /></Td>
                <Td><SortCell value={entity.sort_order} disabled={busy || editor.recoveryBlocked} onCommit={(next) => commitSort(entity, next)} /></Td>
                <Td className="whitespace-nowrap text-right">
                  <button type="button" data-relasi-focus={`distribution:${entity.id}`} onClick={() => editor.leave(() => { if (form?.id === entity.id) { if (editor.recoveryAvailable) void editor.discard(); else { resetUpload(); const next = rowToForm(entity); editor.reset(next); setForm(next); setErrors({}); } return; } router.push(buildRelasiSelectionHref(location.pathname + location.search + location.hash, "distribution", entity.id), { scroll: false }); })} className="mr-3 text-xs font-semibold text-[#0EA5A0] hover:underline">Edit</button>
                  <button type="button" disabled={editor.recoveryBlocked} onClick={() => setPendingDelete(entity)} className={buttonClass("secondary", "sm")}><Archive size={13} aria-hidden="true" />Arsipkan</button>
                </Td>
              </tr>
            ))}
          </tbody>
        </TableShell>
      )}

      <PaginationBar totalItems={entities.length} itemsPerPage={ITEMS_PER_PAGE} page={safePage} onPageChange={setPage} noun="jaringan" />

      {pendingDelete && (
        <ConfirmDialog title={`Arsipkan "${pendingDelete.name}"?`} description="Data diarsipkan dan tidak lagi tampil di halaman publik. Record tetap disimpan." confirmLabel="Arsipkan" tone="primary" onConfirm={handleDelete} onCancel={() => setPendingDelete(null)} busy={busy} />
      )}
    </div>
  );
}
