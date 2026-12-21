"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Save, Trash2, User, X } from "lucide-react";
import type { TeamMemberRow } from "@/lib/admin-data";
import {
  Badge,
  TableShell,
  Th,
  Td,
  inputClass,
  labelClass,
  buttonClass,
} from "@/components/admin/ui";
import { roleColors } from "@/lib/validations/relasiSchema";
import {
  saveTeamMember,
  deleteTeamMember,
  toggleTeamMember,
} from "@/lib/actions/relasi";
import { useToast } from "@/components/admin/Toast";
import ConfirmDialog from "@/components/admin/ConfirmDialog";
import CroppedMediaUploadField from "@/components/admin/CroppedMediaUploadField";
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
  role: string;
  roleColor: string;
  bio: string;
  imageUrl: string;
  isVisible: boolean;
  sortOrder: number;
}

const emptyForm: FormState = {
  id: "",
  name: "",
  role: "",
  roleColor: "teal",
  bio: "",
  imageUrl: "",
  isVisible: true,
  sortOrder: 0,
};

const teamDraft = (row: TeamMemberRow): FormState => ({ id: row.id, name: row.name, role: row.role, roleColor: row.role_color || "teal", bio: row.bio || "", imageUrl: row.image_url || "", isVisible: row.is_visible, sortOrder: row.sort_order });

export default function TeamTab({ team }: { team: TeamMemberRow[] }) {
  const [page, setPage] = useState(1);
  return <AdminRelasiBoundary kind="team" recordIds={team.map(row => row.id)}>{identity => <TeamTabFields team={team} identity={identity} page={page} setPage={setPage} />}</AdminRelasiBoundary>;
}
function TeamTabFields({ team, identity, page, setPage }: { team: TeamMemberRow[]; identity: DraftIdentity | null; page: number; setPage: (page: number) => void }) {
  const router = useRouter();
  const { toast } = useToast();
  const [form, setForm] = useState<FormState | null>(() => identity ? identity.recordId ? team.find(row => row.id === identity.recordId) ? teamDraft(team.find(row => row.id === identity.recordId)!) : { ...emptyForm, id: identity.recordId } : { ...emptyForm } : null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [formSession, setFormSession] = useState(0);
  const activeSession = useRef(0);
  const photoActivity = useRef(false);
  const submitLock = useRef(false);
  const [pendingDelete, setPendingDelete] = useState<TeamMemberRow | null>(null);
  const [formRef, editor] = useEditorialForm({ value: form, busy, uploading: photoBusy, enabled: !!form, focusOnOpen: true, errors,
    recovery: { identity: identity ?? { kind: "team", recordId: null }, version: draftVersion(team.find(row => row.id === form?.id)),
      normalizeSource: source => teamDraft(source.record as unknown as TeamMemberRow), apply: value => { resetPhoto(); setForm(value as FormState | null); setErrors({}); } },
    ids: { imageUrl: "team-photo" }, labels: { name: "Nama", role: "Jabatan", roleColor: "Warna jabatan", sortOrder: "Urutan", bio: "Bio", imageUrl: "Foto profil" } });

  const totalPages = Math.max(1, Math.ceil(team.length / ITEMS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const startIndex = (safePage - 1) * ITEMS_PER_PAGE;
  const pageItems = team.slice(startIndex, startIndex + ITEMS_PER_PAGE);

  const isEdit = Boolean(form?.id);

  const resetPhoto = () => {
    activeSession.current++;
    setFormSession(activeSession.current);
    photoActivity.current = false; setPhotoBusy(false);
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
    try { router.push(buildCreateHref(location.pathname + location.search + location.hash, "team", crypto.randomUUID()), { scroll: false }); }
    catch { toast("error", "Identitas formulir baru belum dapat dibuat. Silakan coba kembali."); }
  };

  const openEdit = (m: TeamMemberRow) => {
    if (form?.id === m.id) {
      if (editor.recoveryAvailable) void editor.discard();
      else { resetPhoto(); const next = teamDraft(m); editor.reset(next); setForm(next); setErrors({}); }
      return;
    }
    router.push(buildRelasiSelectionHref(location.pathname + location.search + location.hash, "team", m.id), { scroll: false });
  };

  const cancel = () => {
    editor.accept();
    editor.reset(null);
    resetPhoto();
    setForm(null);
    setErrors({});
    router.replace(buildRelasiSelectionHref(location.pathname + location.search + location.hash, "team", null), { scroll: false });
  };

  const submit = async () => {
    if (editor.recoverySubmitBlocked) return;
    if (!form || photoActivity.current || submitLock.current) return;
    const session = activeSession.current;
    submitLock.current = true;
    setBusy(true);
    setErrors({});
    try {
      const result = await saveTeamMember(form);
      if (session !== activeSession.current || !editor.isCurrent()) return;
      if (!result.success) { setErrors(result.errors ?? {}); editor.report(result.message); toast("error", result.message); return; }
      if (!form.id && !editor.completeCreate()) return;
      toast("success", result.message); cancel(); router.refresh();
    } catch {
      if (session === activeSession.current && editor.isCurrent()) { editor.markUnknown(); editor.report("Penyimpanan anggota tim belum dapat dikonfirmasi. Draft tetap tersedia."); }
    } finally {
      submitLock.current = false; setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (editor.recoveryBlocked) return;
    if (!pendingDelete) return;
    setBusy(true);
    try {
      const result = await deleteTeamMember(pendingDelete.id);
      toast(result.success ? "success" : "error", result.message);
      setPendingDelete(null);
      if (result.success) router.refresh();
    } finally { setBusy(false); }
  };

  const handleToggle = async (m: TeamMemberRow) => {
    if (editor.recoveryBlocked) return;
    if (submitLock.current) return;
    submitLock.current = true;
    setBusy(true);
    try {
    const result = await toggleTeamMember(m.id, !m.is_visible);
    toast(result.success ? "success" : "error", result.message);
    if (result.success) router.refresh();
    } catch { toast("error", "Status anggota tim belum dapat diperbarui. Periksa data sebelum mencoba kembali."); }
    finally { submitLock.current = false; setBusy(false); }
  };

  const commitSort = async (m: TeamMemberRow, next: number) => {
    if (editor.recoveryBlocked) return;
    if (next === m.sort_order || submitLock.current) return;
    submitLock.current = true;
    setBusy(true);
    try {
    const result = await saveTeamMember({
      ...m,
      roleColor: m.role_color || "teal",
      bio: m.bio || "",
      imageUrl: m.image_url || "",
      isVisible: m.is_visible,
      sortOrder: next,
    });
    toast(result.success ? "success" : "error", result.message);
    if (result.success) router.refresh();
    } catch { toast("error", "Urutan anggota tim belum dapat disimpan. Nilai isian tetap tersedia."); }
    finally { submitLock.current = false; setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => editor.leave(openCreate, false, "new-instance")}
          data-relasi-focus="team:new"
          className={buttonClass()}
        >
          <Plus size={15} />
          Tambah Anggota
        </button>
      </div>

      {form && (
        <div ref={formRef} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 shadow-sm" aria-busy={busy}>
          {editor.feedback}
          <p className="mb-3 text-xs text-slate-600 dark:text-slate-300">Tanda * wajib diisi. Foto dan bio bersifat opsional.</p>
          <fieldset disabled={busy || editor.recoveryBlocked} className="contents">
          <div className="flex items-center justify-between mb-5">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {isEdit ? "Edit Anggota Tim" : "Tambah Anggota Tim"}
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
              <label htmlFor={editor.id("name")} className={labelClass}>Nama *</label>
              <input
                {...editor.field("name", true)}
                className={inputClass}
                value={form.name}
                onChange={(e) => setField("name", e.target.value)}
                placeholder="Budi Santoso"
              />
              {editor.error("name")}
            </div>
            <div>
              <label htmlFor={editor.id("role")} className={labelClass}>Jabatan *</label>
              <input
                {...editor.field("role", true)}
                className={inputClass}
                value={form.role}
                onChange={(e) => setField("role", e.target.value)}
                placeholder="Chief Executive Officer"
              />
              {editor.error("role")}
            </div>
            <div>
              <label htmlFor={editor.id("roleColor")} className={labelClass}>Warna Jabatan</label>
              <select
                {...editor.field("roleColor")}
                className={inputClass}
                value={form.roleColor}
                onChange={(e) => setField("roleColor", e.target.value)}
              >
                {roleColors.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              {editor.error("roleColor")}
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
            <div className="sm:col-span-2">
              <label htmlFor={editor.id("bio")} className={labelClass}>Bio (opsional)</label>
              <textarea
                {...editor.field("bio")}
                rows={3}
                className={inputClass}
                value={form.bio}
                onChange={(e) => setField("bio", e.target.value)}
                placeholder="Deskripsi singkat anggota tim."
              />
              {editor.error("bio")}
            </div>
            <div className="sm:col-span-2">
          <CroppedMediaUploadField
            recovery={editor.resource("photo")}
            key={formSession} id="team-photo" disabled={busy || editor.recoveryBlocked} fieldError={errors.imageUrl}
            label="Foto Profil"
            value={form.imageUrl}
            pathPrefix="team"
            errorContext="Foto profil"
            onChange={(url) => { if (activeSession.current === formSession) setField("imageUrl", url); }}
            onBusyChange={(value) => {
              if (activeSession.current !== formSession) return;
              photoActivity.current = value; setPhotoBusy(value);
            }}
          />
            </div>
            <div className="sm:col-span-2">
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
              disabled={busy || photoBusy || editor.recoverySubmitBlocked}
              className={buttonClass()}
            >
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
              {isEdit ? "Simpan Perubahan" : "Tambah"}
            </button>
          </div>
          </fieldset>
        </div>
      )}

      {team.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-14 text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-400 mb-4">
            <User size={24} />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white mb-1">
            Belum ada anggota tim
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
            Tambahkan anggota tim pertama yang tampil di profil perusahaan.
          </p>
          <button
            type="button"
            onClick={() => editor.leave(openCreate, false, "new-instance")}
            data-relasi-focus="team:new"
            className={buttonClass()}
          >
            <Plus size={15} />
            Tambah Anggota
          </button>
        </div>
      ) : (
        <TableShell>
          <thead>
            <tr>
              <Th>Anggota</Th>
              <Th>Jabatan</Th>
              <Th>Tampil</Th>
              <Th>Urutan</Th>
              <Th className="text-right">Aksi</Th>
            </tr>
          </thead>
          <tbody>
            {pageItems.map((m) => (
              <tr
                key={m.id}
                className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
              >
                <Td>
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white flex items-center justify-center overflow-hidden">
                      {m.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={m.image_url}
                          alt={m.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <User size={16} className="text-slate-300 dark:text-slate-600" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <span className="font-semibold text-slate-900 dark:text-white block truncate">
                        {m.name}
                      </span>
                      <span className="text-xs text-slate-400">/{m.id}</span>
                    </div>
                  </div>
                </Td>
                <Td>
                  <Badge tone={m.role_color || "slate"}>{m.role}</Badge>
                </Td>
                <Td>
                  <VisibleToggle
                    checked={m.is_visible}
                    disabled={busy || editor.recoveryBlocked}
                    onToggle={() => handleToggle(m)}
                  />
                </Td>
                <Td>
                  <SortCell value={m.sort_order} disabled={busy || editor.recoveryBlocked} onCommit={(n) => commitSort(m, n)} />
                </Td>
                <Td className="text-right whitespace-nowrap">
                  <button
                    type="button"
                      onClick={() => editor.leave(() => openEdit(m))}
                      data-relasi-focus={`team:${m.id}`}
                    className="inline-flex mr-3 text-xs font-semibold text-[#0EA5A0] hover:underline"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={editor.recoveryBlocked} onClick={() => setPendingDelete(m)}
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
        totalItems={team.length}
        itemsPerPage={ITEMS_PER_PAGE}
        page={safePage}
        onPageChange={setPage}
        noun="anggota"
      />

      {pendingDelete && (
        <ConfirmDialog
          title={`Hapus "${pendingDelete.name}"?`}
          description="Anggota tim ini akan dihapus permanen dari profil perusahaan."
          onConfirm={handleDelete}
          onCancel={() => setPendingDelete(null)}
          busy={busy}
        />
      )}
    </div>
  );
}
