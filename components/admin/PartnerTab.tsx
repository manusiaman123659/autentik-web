"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Handshake, Loader2, Plus, Save, Search, Trash2, X } from "lucide-react";
import type { PartnerRow } from "@/lib/admin-data";
import {
  TableShell,
  Th,
  Td,
  inputClass,
  labelClass,
  buttonClass,
} from "@/components/admin/ui";
import {
  savePartner,
  deletePartner,
  togglePartner,
} from "@/lib/actions/relasi";
import {
  partnerCategories,
  PARTNER_CATEGORY_LABELS,
} from "@/lib/validations/relasiSchema";
import type { PartnerCategory } from "@/types";
import { useToast } from "@/components/admin/Toast";
import ConfirmDialog from "@/components/admin/ConfirmDialog";
import MediaUploadField from "@/components/admin/MediaUploadField";
import { VisibleToggle, SortCell } from "@/components/admin/RelasiBits";
import PaginationBar from "@/components/admin/PaginationBar";
import { useEditorialForm } from "./EditorialForm";
import { draftVersion } from "@/lib/admin-draft-recovery";
import type { DraftIdentity } from "@/lib/admin-draft-recovery";
import { AdminRelasiBoundary } from "./useAdminCreateIdentity";
import { buildCreateHref, buildRelasiSelectionHref } from "@/lib/admin-create-identity";

const ITEMS_PER_PAGE = 8;

interface FormState {
  id: string;
  name: string;
  shortName: string;
  category: PartnerCategory;
  logoUrl: string;
  url: string;
  isVisible: boolean;
  sortOrder: number;
}

const emptyForm: FormState = {
  id: "",
  name: "",
  shortName: "",
  category: "industry",
  logoUrl: "",
  url: "",
  isVisible: true,
  sortOrder: 0,
};

function normalizePartnerCategory(value?: string | null): PartnerCategory {
  if (value && (partnerCategories as readonly string[]).includes(value)) {
    return value as PartnerCategory;
  }
  return "industry";
}

const partnerDraft = (row: PartnerRow): FormState => ({
  id: row.id,
  name: row.name,
  shortName: row.short_name || "",
  category: normalizePartnerCategory(row.category),
  logoUrl: row.logo_url || "",
  url: row.url || "",
  isVisible: row.is_visible,
  sortOrder: row.sort_order,
});

export default function PartnerTab({ partners }: { partners: PartnerRow[] }) {
  const [page, setPage] = useState(1);
  return <AdminRelasiBoundary kind="partner" recordIds={partners.map(row => row.id)}>{identity => <PartnerTabFields partners={partners} identity={identity} page={page} setPage={setPage} />}</AdminRelasiBoundary>;
}
function PartnerTabFields({ partners, identity, page, setPage }: { partners: PartnerRow[]; identity: DraftIdentity | null; page: number; setPage: (page: number) => void }) {
  const router = useRouter();
  const { toast } = useToast();
  const [form, setForm] = useState<FormState | null>(() => identity ? identity.recordId ? partners.find(row => row.id === identity.recordId) ? partnerDraft(partners.find(row => row.id === identity.recordId)!) : { ...emptyForm, id: identity.recordId } : { ...emptyForm } : null);
  const [categoryFilter, setCategoryFilter] = useState<"all" | PartnerCategory>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [formSession, setFormSession] = useState(0);
  const activeSession = useRef(0);
  const uploadBusy = useRef(false);
  const submitLock = useRef(false);
  const [pendingDelete, setPendingDelete] = useState<PartnerRow | null>(null);
  const [formRef, editor] = useEditorialForm({ value: form, busy, uploading, enabled: !!form, focusOnOpen: true, errors,
    recovery: { identity: identity ?? { kind: "partner", recordId: null }, version: draftVersion(partners.find(row => row.id === form?.id)),
      normalizeSource: source => partnerDraft(source.record as unknown as PartnerRow), apply: value => { resetUpload(); setForm(value as FormState | null); setErrors({}); } },
    ids: { logoUrl: "partner-logo" }, labels: { name: "Nama partner", shortName: "Nama singkat", category: "Kategori partner", url: "URL website", sortOrder: "Urutan", logoUrl: "Logo partner" } });

  const categoryCounts = useMemo(() => {
    const counts: Record<"all" | PartnerCategory, number> = {
      all: partners.length,
      education: 0,
      industry: 0,
      government: 0,
      healthcare: 0,
    };
    for (const row of partners) {
      counts[normalizePartnerCategory(row.category)] += 1;
    }
    return counts;
  }, [partners]);

  const filteredPartners = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return partners.filter((row) => {
      if (categoryFilter !== "all" && normalizePartnerCategory(row.category) !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        row.name.toLowerCase().includes(q) ||
        (row.short_name ?? "").toLowerCase().includes(q) ||
        row.id.toLowerCase().includes(q)
      );
    });
  }, [partners, categoryFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredPartners.length / ITEMS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const startIndex = (safePage - 1) * ITEMS_PER_PAGE;
  const pageItems = filteredPartners.slice(startIndex, startIndex + ITEMS_PER_PAGE);

  const isEdit = Boolean(form?.id);

  const resetUpload = () => {
    activeSession.current++;
    setFormSession(activeSession.current);
    uploadBusy.current = false; setUploading(false);
  };

  const setField = (key: keyof FormState, value: string | boolean | number) => {
    setForm((f) => (f ? { ...f, [key]: value } : f));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const openCreate = () => {
    try { router.push(buildCreateHref(location.pathname + location.search + location.hash, "partner", crypto.randomUUID()), { scroll: false }); }
    catch { toast("error", "Identitas formulir baru belum dapat dibuat. Silakan coba kembali."); }
  };

  const openEdit = (p: PartnerRow) => {
    if (form?.id === p.id) {
      if (editor.recoveryAvailable) void editor.discard();
      else { resetUpload(); const next = partnerDraft(p); editor.reset(next); setForm(next); setErrors({}); }
      return;
    }
    router.push(buildRelasiSelectionHref(location.pathname + location.search + location.hash, "partner", p.id), { scroll: false });
  };

  const cancel = () => {
    editor.accept();
    editor.reset(null);
    resetUpload();
    setForm(null);
    setErrors({});
    router.replace(buildRelasiSelectionHref(location.pathname + location.search + location.hash, "partner", null), { scroll: false });
  };

  const submit = async () => {
    if (editor.recoverySubmitBlocked) return;
    if (!form || uploadBusy.current || submitLock.current) return;
    const session = activeSession.current;
    submitLock.current = true;
    setBusy(true);
    setErrors({});
    try {
      const result = await savePartner(form);
      if (session !== activeSession.current || !editor.isCurrent()) return;
      if (!result.success) {
        editor.report(result.message);
        setErrors(result.errors ?? {}); toast("error", result.message); return;
      }
      if (!form.id && !editor.completeCreate()) return;
      toast("success", result.message); cancel(); router.refresh();
    } catch {
      if (session === activeSession.current && editor.isCurrent()) { editor.markUnknown(); editor.report("Penyimpanan partner belum dapat dikonfirmasi. Draft tetap tersedia."); }
    } finally {
      submitLock.current = false; setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (editor.recoveryBlocked) return;
    if (!pendingDelete) return;
    setBusy(true);
    try {
      const result = await deletePartner(pendingDelete.id);
      toast(result.success ? "success" : "error", result.message);
      setPendingDelete(null);
      if (result.success) router.refresh();
    } finally { setBusy(false); }
  };

  const handleToggle = async (p: PartnerRow) => {
    if (editor.recoveryBlocked) return;
    if (submitLock.current) return;
    submitLock.current = true;
    setBusy(true);
    try {
    const result = await togglePartner(p.id, !p.is_visible);
    toast(result.success ? "success" : "error", result.message);
    if (result.success) router.refresh();
    } catch { toast("error", "Status partner belum dapat diperbarui. Periksa data sebelum mencoba kembali."); }
    finally { submitLock.current = false; setBusy(false); }
  };

  const commitSort = async (p: PartnerRow, next: number) => {
    if (editor.recoveryBlocked) return;
    if (next === p.sort_order || submitLock.current) return;
    submitLock.current = true;
    setBusy(true);
    try {
    const result = await savePartner({
      id: p.id,
      name: p.name,
      shortName: p.short_name || "",
      category: normalizePartnerCategory(p.category),
      logoUrl: p.logo_url || "",
      url: p.url || "",
      isVisible: p.is_visible,
      sortOrder: next,
    });
    toast(result.success ? "success" : "error", result.message);
    if (result.success) router.refresh();
    } catch { toast("error", "Urutan partner belum dapat disimpan. Nilai isian tetap tersedia."); }
    finally { submitLock.current = false; setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search
            size={15}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Cari nama partner..."
            aria-label="Cari nama partner"
            className={`${inputClass} pl-9`}
          />
        </div>
        <button
          type="button"
          onClick={() => editor.leave(openCreate, false, "new-instance")}
          data-relasi-focus="partner:new"
          className={buttonClass()}
        >
          <Plus size={15} />
          Tambah Partner
        </button>
      </div>

      {/* Filter Kategori Partner */}
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Filter kategori partner">
        {(
          [
            { key: "all", label: "Semua" },
            ...partnerCategories.map((cat) => ({ key: cat, label: PARTNER_CATEGORY_LABELS[cat] })),
          ] as { key: "all" | PartnerCategory; label: string }[]
        ).map((item) => {
          const isActive = categoryFilter === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => {
                setCategoryFilter(item.key);
                setPage(1);
              }}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                isActive
                  ? "border-[#0EA5A0] bg-[#0EA5A0]/10 text-[#0C8C87] dark:text-teal-300"
                  : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-[#0EA5A0]/60"
              }`}
            >
              <span>{item.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                  isActive
                    ? "bg-[#0EA5A0] text-white"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                }`}
              >
                {categoryCounts[item.key]}
              </span>
            </button>
          );
        })}
      </div>

      {form && (
        <div ref={formRef} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 shadow-sm" aria-busy={busy}>
          {editor.feedback}
          <p className="mb-3 text-xs text-slate-600 dark:text-slate-300">Tanda * wajib diisi. Logo, nama singkat, dan website bersifat opsional.</p>
          <fieldset disabled={busy || editor.recoveryBlocked} className="contents">
          <div className="flex items-center justify-between mb-5">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {isEdit ? "Edit Partner" : "Tambah Partner"}
            </h3>
            <button
              type="button"
              onClick={() => editor.leave(cancel)}
              aria-label="Tutup form"
              className={buttonClass("quiet")}
            >
              <X size={18} />
            </button>
          </div>
          <div className="grid sm:grid-cols-2 gap-5">
            <div>
              <label htmlFor={editor.id("name")} className={labelClass}>Nama Partner *</label>
              <input
                {...editor.field("name", true)}
                className={inputClass}
                value={form.name}
                onChange={(e) => setField("name", e.target.value)}
                placeholder="Politeknik Negeri Semarang"
              />
              {editor.error("name")}
            </div>
            <div>
              <label htmlFor={editor.id("shortName")} className={labelClass}>Nama Singkat (opsional)</label>
              <input
                {...editor.field("shortName")}
                className={inputClass}
                value={form.shortName}
                onChange={(e) => setField("shortName", e.target.value)}
                placeholder="Polines"
              />
              {editor.error("shortName")}
            </div>
            <div>
              <label htmlFor={editor.id("category")} className={labelClass}>Kategori Partner *</label>
              <select
                {...editor.field("category", true)}
                className={inputClass}
                value={form.category}
                onChange={(e) => setField("category", e.target.value)}
              >
                {partnerCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {PARTNER_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
              {editor.error("category")}
            </div>
            <div>
              <label htmlFor={editor.id("url")} className={labelClass}>URL Website (opsional)</label>
              <input
                {...editor.field("url")}
                className={inputClass}
                value={form.url}
                onChange={(e) => setField("url", e.target.value)}
                placeholder="https://example.com"
              />
              {editor.error("url")}
            </div>
            <div className="sm:col-span-2">
              <MediaUploadField
                recovery={editor.resource("logo")}
                key={formSession} id="partner-logo" disabled={busy || editor.recoveryBlocked} fieldError={errors.logoUrl}
                label="Logo Partner"
                value={form.logoUrl}
                pathPrefix="partners"
                errorContext="Logo partner"
                onChange={(url) => { if (activeSession.current === formSession) setField("logoUrl", url); }}
                onUploadingChange={(value) => {
                  if (activeSession.current !== formSession) return;
                  uploadBusy.current = value; setUploading(value);
                }}
              />
            </div>
            <div>
              <label htmlFor={editor.id("sortOrder")} className={labelClass}>Urutan tampilan</label>
              <input
                {...editor.field("sortOrder")}
                type="number"
                min={0}
                max={9999}
                className={inputClass}
                value={form.sortOrder}
                onChange={(e) => setField("sortOrder", Number(e.target.value) || 0)}
              />
              {editor.error("sortOrder")}
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isVisible}
                  onChange={(e) => setField("isVisible", e.target.checked)}
                  className="w-4 h-4 rounded accent-[#0EA5A0]"
                />
                <span className="text-sm text-slate-700 dark:text-slate-300">
                  Tampil di publik
                </span>
              </label>
            </div>
          </div>
          <div className="flex items-center justify-end gap-3 pt-5">
            <button
              type="button"
              onClick={() => editor.leave(cancel)}
              className={buttonClass("secondary")}
            >
              Batal
            </button>
            <button
              type="button"
              onClick={submit}
              disabled={busy || uploading || editor.recoverySubmitBlocked}
              className={buttonClass()}
            >
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
              {isEdit ? "Simpan Perubahan" : "Tambah"}
            </button>
          </div>
          </fieldset>
        </div>
      )}

      {partners.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-14 text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-400 mb-4">
            <Handshake size={24} />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white mb-1">
            Belum ada partner
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
            Tambahkan partner yang tampil di seksi &quot;Partner Kami&quot;.
          </p>
          <button
            type="button"
            onClick={() => editor.leave(openCreate, false, "new-instance")}
            data-relasi-focus="partner:new"
            className={buttonClass()}
          >
            <Plus size={15} />
            Tambah Partner
          </button>
        </div>
      ) : filteredPartners.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-10 text-center">
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">
            Tidak ada partner yang cocok dengan filter atau pencarian saat ini.
          </p>
          <button
            type="button"
            onClick={() => {
              setCategoryFilter("all");
              setSearchQuery("");
              setPage(1);
            }}
            className={buttonClass("secondary")}
          >
            Reset Filter
          </button>
        </div>
      ) : (
        <TableShell>
          <thead>
            <tr>
              <Th>Partner</Th>
              <Th>Kategori</Th>
              <Th>Tampil</Th>
              <Th>Urutan</Th>
              <Th className="text-right">Aksi</Th>
            </tr>
          </thead>
          <tbody>
            {pageItems.map((p) => (
              <tr
                key={p.id}
                className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
              >
                <Td>
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white flex items-center justify-center overflow-hidden">
                      {p.logo_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={p.logo_url}
                          alt={p.name}
                          className="h-full w-full object-contain p-1"
                        />
                      ) : (
                        <Handshake size={16} className="text-slate-300 dark:text-slate-600" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-900 dark:text-white block truncate">
                        {p.name}
                      </span>
                      <span className="text-xs text-slate-400">/{p.id}</span>
                    </div>
                  </div>
                </Td>
                <Td>
                  <span className="inline-flex items-center rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    {PARTNER_CATEGORY_LABELS[normalizePartnerCategory(p.category)]}
                  </span>
                </Td>
                <Td>
                  <VisibleToggle
                    checked={p.is_visible}
                    disabled={busy || editor.recoveryBlocked}
                    onToggle={() => handleToggle(p)}
                  />
                </Td>
                <Td>
                  <SortCell value={p.sort_order} disabled={busy || editor.recoveryBlocked} onCommit={(n) => commitSort(p, n)} />
                </Td>
                <Td className="text-right whitespace-nowrap">
                  <button
                    type="button"
                      onClick={() => editor.leave(() => openEdit(p))}
                      data-relasi-focus={`partner:${p.id}`}
                    className="inline-flex mr-3 text-xs font-semibold text-[#0EA5A0] hover:underline"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={editor.recoveryBlocked} onClick={() => setPendingDelete(p)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-800 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 hover:border-red-300 dark:hover:border-red-700 transition-colors"
                  >
                    <Trash2 size={13} />
                    Hapus
                  </button>
                </Td>
              </tr>
            ))}
          </tbody>
        </TableShell>
      )}

      <PaginationBar
        totalItems={filteredPartners.length}
        itemsPerPage={ITEMS_PER_PAGE}
        page={safePage}
        onPageChange={setPage}
        noun="partner"
      />

      {pendingDelete && (
        <ConfirmDialog
          title={`Hapus "${pendingDelete.name}"?`}
          description="Partner ini akan dihapus permanen dari seksi 'Partner Kami'."
          onConfirm={handleDelete}
          onCancel={() => setPendingDelete(null)}
          busy={busy}
        />
      )}
    </div>
  );
}
