"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Loader2, Plus, Save, Trash2, X } from "lucide-react";
import type { GroupCompanyRow } from "@/lib/admin-data";
import {
  TableShell,
  Th,
  Td,
  inputClass,
  labelClass,
  buttonClass,
} from "@/components/admin/ui";
import {
  saveGroupCompany,
  deleteGroupCompany,
  toggleGroupCompany,
} from "@/lib/actions/relasi";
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
  legalName: string;
  logoUrl: string;
  url: string;
  isVisible: boolean;
  sortOrder: number;
}

const emptyForm: FormState = {
  id: "",
  name: "",
  legalName: "",
  logoUrl: "",
  url: "",
  isVisible: true,
  sortOrder: 0,
};

const groupDraft = (row: GroupCompanyRow): FormState => ({ id: row.id, name: row.name, legalName: row.legal_name || "", logoUrl: row.logo_url || "", url: row.url || "", isVisible: row.is_visible, sortOrder: row.sort_order });

export default function GroupTab({ groups }: { groups: GroupCompanyRow[] }) {
  const [page, setPage] = useState(1);
  return <AdminRelasiBoundary kind="group" recordIds={groups.map(row => row.id)}>{identity => <GroupTabFields groups={groups} identity={identity} page={page} setPage={setPage} />}</AdminRelasiBoundary>;
}
function GroupTabFields({ groups, identity, page, setPage }: { groups: GroupCompanyRow[]; identity: DraftIdentity | null; page: number; setPage: (page: number) => void }) {
  const router = useRouter();
  const { toast } = useToast();
  const [form, setForm] = useState<FormState | null>(() => identity ? identity.recordId ? groups.find(row => row.id === identity.recordId) ? groupDraft(groups.find(row => row.id === identity.recordId)!) : { ...emptyForm, id: identity.recordId } : { ...emptyForm } : null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [formSession, setFormSession] = useState(0);
  const activeSession = useRef(0);
  const uploadBusy = useRef(false);
  const submitLock = useRef(false);
  const [pendingDelete, setPendingDelete] = useState<GroupCompanyRow | null>(null);
  const [formRef, editor] = useEditorialForm({ value: form, busy, uploading, enabled: !!form, focusOnOpen: true, errors,
    recovery: { identity: identity ?? { kind: "group", recordId: null }, version: draftVersion(groups.find(row => row.id === form?.id)),
      normalizeSource: source => groupDraft(source.record as unknown as GroupCompanyRow), apply: value => { resetUpload(); setForm(value as FormState | null); setErrors({}); } },
    ids: { logoUrl: "group-logo" }, labels: { name: "Nama grup", legalName: "Nama legal", url: "URL website", sortOrder: "Urutan", logoUrl: "Logo grup" } });

  const totalPages = Math.max(1, Math.ceil(groups.length / ITEMS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const startIndex = (safePage - 1) * ITEMS_PER_PAGE;
  const pageItems = groups.slice(startIndex, startIndex + ITEMS_PER_PAGE);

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
    try { router.push(buildCreateHref(location.pathname + location.search + location.hash, "group", crypto.randomUUID()), { scroll: false }); }
    catch { toast("error", "Identitas formulir baru belum dapat dibuat. Silakan coba kembali."); }
  };

  const openEdit = (g: GroupCompanyRow) => {
    if (form?.id === g.id) {
      if (editor.recoveryAvailable) void editor.discard();
      else { resetUpload(); const next = groupDraft(g); editor.reset(next); setForm(next); setErrors({}); }
      return;
    }
    router.push(buildRelasiSelectionHref(location.pathname + location.search + location.hash, "group", g.id), { scroll: false });
  };

  const cancel = () => {
    editor.accept();
    editor.reset(null);
    resetUpload();
    setForm(null);
    setErrors({});
    router.replace(buildRelasiSelectionHref(location.pathname + location.search + location.hash, "group", null), { scroll: false });
  };

  const submit = async () => {
    if (editor.recoverySubmitBlocked) return;
    if (!form || uploadBusy.current || submitLock.current) return;
    const session = activeSession.current;
    submitLock.current = true;
    setBusy(true);
    setErrors({});
    try {
      const result = await saveGroupCompany(form);
      if (session !== activeSession.current || !editor.isCurrent()) return;
      if (!result.success) {
        editor.report(result.message);
        setErrors(result.errors ?? {}); toast("error", result.message); return;
      }
      if (!form.id && !editor.completeCreate()) return;
      toast("success", result.message); cancel(); router.refresh();
    } catch {
      if (session === activeSession.current && editor.isCurrent()) { editor.markUnknown(); editor.report("Penyimpanan grup belum dapat dikonfirmasi. Draft tetap tersedia."); }
    } finally {
      submitLock.current = false; setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (editor.recoveryBlocked) return;
    if (!pendingDelete) return;
    setBusy(true);
    try {
      const result = await deleteGroupCompany(pendingDelete.id);
      toast(result.success ? "success" : "error", result.message);
      setPendingDelete(null);
      if (result.success) router.refresh();
    } finally { setBusy(false); }
  };

  const handleToggle = async (g: GroupCompanyRow) => {
    if (editor.recoveryBlocked) return;
    if (submitLock.current) return;
    submitLock.current = true;
    setBusy(true);
    try {
    const result = await toggleGroupCompany(g.id, !g.is_visible);
    toast(result.success ? "success" : "error", result.message);
    if (result.success) router.refresh();
    } catch { toast("error", "Status grup belum dapat diperbarui. Periksa data sebelum mencoba kembali."); }
    finally { submitLock.current = false; setBusy(false); }
  };

  const commitSort = async (g: GroupCompanyRow, next: number) => {
    if (editor.recoveryBlocked) return;
    if (next === g.sort_order || submitLock.current) return;
    submitLock.current = true;
    setBusy(true);
    try {
    const result = await saveGroupCompany({
      id: g.id,
      name: g.name,
      legalName: g.legal_name || "",
      logoUrl: g.logo_url || "",
      url: g.url || "",
      isVisible: g.is_visible,
      sortOrder: next,
    });
    toast(result.success ? "success" : "error", result.message);
    if (result.success) router.refresh();
    } catch { toast("error", "Urutan grup belum dapat disimpan. Nilai isian tetap tersedia."); }
    finally { submitLock.current = false; setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => editor.leave(openCreate, false, "new-instance")}
          data-relasi-focus="group:new"
          className={buttonClass()}
        >
          <Plus size={15} />
          Tambah Grup
        </button>
      </div>

      {form && (
        <div ref={formRef} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 shadow-sm" aria-busy={busy}>
          {editor.feedback}
          <p className="mb-3 text-xs text-slate-600 dark:text-slate-300">Tanda * wajib diisi. Logo, nama legal, dan website bersifat opsional.</p>
          <fieldset disabled={busy || editor.recoveryBlocked} className="contents">
          <div className="flex items-center justify-between mb-5">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {isEdit ? "Edit Grup Perusahaan" : "Tambah Grup Perusahaan"}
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
              <label htmlFor={editor.id("name")} className={labelClass}>Nama Grup *</label>
              <input
                {...editor.field("name", true)}
                className={inputClass}
                value={form.name}
                onChange={(e) => setField("name", e.target.value)}
                placeholder="MIKA"
              />
              {editor.error("name")}
            </div>
            <div>
              <label htmlFor={editor.id("legalName")} className={labelClass}>Nama Legal (opsional)</label>
              <input
                {...editor.field("legalName")}
                className={inputClass}
                value={form.legalName}
                onChange={(e) => setField("legalName", e.target.value)}
                placeholder="PT Mitra Karya Analitika"
              />
              {editor.error("legalName")}
            </div>
            <div className="sm:col-span-2">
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
                key={formSession} id="group-logo" disabled={busy || editor.recoveryBlocked} fieldError={errors.logoUrl}
                label="Logo Grup"
                value={form.logoUrl}
                pathPrefix="grup_kami"
                errorContext="Logo grup"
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

      {groups.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-14 text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-400 mb-4">
            <Building2 size={24} />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white mb-1">
            Belum ada grup perusahaan
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
            Tambahkan grup perusahaan afiliasi yang tampil di seksi &quot;Grup Kami&quot;.
          </p>
          <button
            type="button"
            onClick={() => editor.leave(openCreate, false, "new-instance")}
            data-relasi-focus="group:new"
            className={buttonClass()}
          >
            <Plus size={15} />
            Tambah Grup
          </button>
        </div>
      ) : (
        <TableShell>
          <thead>
            <tr>
              <Th>Grup</Th>
              <Th>Nama Legal</Th>
              <Th>Tampil</Th>
              <Th>Urutan</Th>
              <Th className="text-right">Aksi</Th>
            </tr>
          </thead>
          <tbody>
            {pageItems.map((g) => (
              <tr
                key={g.id}
                className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
              >
                <Td>
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white flex items-center justify-center overflow-hidden">
                      {g.logo_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={g.logo_url}
                          alt={g.name}
                          className="h-full w-full object-contain p-1"
                        />
                      ) : (
                        <Building2 size={16} className="text-slate-300 dark:text-slate-600" />
                      )}
                    </div>
                    <span className="font-semibold text-slate-900 dark:text-white block truncate">
                      {g.name}
                    </span>
                  </div>
                </Td>
                <Td>
                  <span className="text-sm text-slate-500 dark:text-slate-400">
                    {g.legal_name || "—"}
                  </span>
                </Td>
                <Td>
                  <VisibleToggle
                    checked={g.is_visible}
                    disabled={busy || editor.recoveryBlocked}
                    onToggle={() => handleToggle(g)}
                  />
                </Td>
                <Td>
                  <SortCell value={g.sort_order} disabled={busy || editor.recoveryBlocked} onCommit={(n) => commitSort(g, n)} />
                </Td>
                <Td className="text-right whitespace-nowrap">
                  <button
                    type="button"
                      onClick={() => editor.leave(() => openEdit(g))}
                      data-relasi-focus={`group:${g.id}`}
                    className="inline-flex mr-3 text-xs font-semibold text-[#0EA5A0] hover:underline"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={editor.recoveryBlocked} onClick={() => setPendingDelete(g)}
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
        totalItems={groups.length}
        itemsPerPage={ITEMS_PER_PAGE}
        page={safePage}
        onPageChange={setPage}
        noun="grup"
      />

      {pendingDelete && (
        <ConfirmDialog
          title={`Hapus "${pendingDelete.name}"?`}
          description="Grup perusahaan ini akan dihapus permanen dari seksi 'Grup Kami'."
          onConfirm={handleDelete}
          onCancel={() => setPendingDelete(null)}
          busy={busy}
        />
      )}
    </div>
  );
}
