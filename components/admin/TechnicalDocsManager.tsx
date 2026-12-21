"use client";

import { useEffect, useId, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { Loader2, Plus, Trash2, FileText, FileDown, Shield, HardDrive } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { removeStorageObjectAndVerify } from "@/lib/technical-document-media";
import { inputClass, labelClass, buttonClass } from "@/components/admin/ui";
import { AdminDropArea } from "@/components/admin/ui/AdminFileDropzone";
import ConfirmDialog from "./ConfirmDialog";
import type { DraftResource, DraftResourceBinding } from "@/lib/admin-draft-recovery";
import { DraftFileDiscardButton } from "./DraftRecoveryNotice";
import {
  FILE_TYPES,
  FILE_TYPE_LABELS,
  type FileType,
} from "@/lib/validations/rfqSchema";

export interface TechDocItem {
  _draftKey?: string;
  id?: string;
  title: string;
  fileType: string;
  fileUrl: string | null;
  storagePath: string | null;
  fileSizeKb: number | null;
  requiresLead: boolean;
}

export interface TechnicalDocsRuntime { pendingUploads: Map<string, { bucket: string; path: string }> }

interface TechnicalDocsManagerProps {
  productId: string;
  documents: TechDocItem[];
  onChange: Dispatch<SetStateAction<TechDocItem[]>>;
  onUploadingChange: (uploading: boolean) => void;
  saving: boolean;
  readonlyDocuments?: TechDocItem[];
  runtime?: TechnicalDocsRuntime;
  recovery?: (document: TechDocItem, index: number) => DraftResourceBinding;
}

const FILE_ICONS: Record<string, typeof FileText> = {
  datasheet: FileText,
  manual: FileDown,
  cad_3d: HardDrive,
  certificate: Shield,
  software_firmware: HardDrive,
};

export default function TechnicalDocsManager({
  productId,
  documents,
  onChange,
  onUploadingChange,
  saving,
  readonlyDocuments = [],
  runtime,
  recovery,
}: TechnicalDocsManagerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadTargetRef = useRef<number | null>(null);
  const pendingUploadsRef = useRef(runtime?.pendingUploads ?? new Map<string, { bucket: string; path: string }>());
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [pendingKeys, setPendingKeys] = useState<string[]>(() => Array.from(runtime?.pendingUploads.keys() ?? []));
  const [change, setChange] = useState<{ index: number; kind: "remove" | "detach" } | null>(null);
  const [uploadStatus, setUploadStatus] = useState("");
  const uploadLock = useRef(false), mounted = useRef(true);
  const id = useId();
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  function addDocument() {
    onChange((prev) => [
      ...prev,
      { _draftKey: crypto.randomUUID(), title: "", fileType: "datasheet", fileUrl: null, storagePath: null, fileSizeKb: null, requiresLead: true },
    ]);
  }

  function updateDocument(index: number, field: keyof TechDocItem, value: string | boolean | number | null) {
    onChange((prev) => prev.map((doc, i) => i === index ? { ...doc, [field]: value } : doc));
  }

  async function discardPendingUpload(doc: TechDocItem): Promise<boolean> {
    const key = doc.fileUrl ?? doc.storagePath;
    const pending = key ? pendingUploadsRef.current.get(key) : null;
    if (!pending) return true;

    setUploading(true);
    onUploadingChange(true);
    try {
      if (!await removeStorageObjectAndVerify(createClient().storage.from(pending.bucket), pending.path)) {
        setUploadError("Gagal membersihkan unggahan sementara. Dokumen belum diubah.");
        return false;
      }
      pendingUploadsRef.current.delete(key!);
      setPendingKeys(Array.from(pendingUploadsRef.current.keys()));
      return true;
    } catch {
      setUploadError("Gagal membersihkan unggahan sementara. Dokumen belum diubah.");
      return false;
    } finally {
      setUploading(false);
      onUploadingChange(false);
    }
  }

  async function removeDocument(index: number) {
    if (uploadLock.current || saving || readonlyDocuments.includes(documents[index])) return;
    if (!await discardPendingUpload(documents[index])) return;
    recovery?.(documents[index], index).update(null);
    setUploadError("");
    onChange((prev) => prev.filter((_, i) => i !== index));
  }

  async function replaceDocument(index: number, detach = false) {
    if (uploadLock.current || saving || readonlyDocuments.includes(documents[index])) return;
    const doc = documents[index];
    if (!detach && !pendingUploadsRef.current.has(doc.fileUrl ?? doc.storagePath ?? "")) {
      uploadTargetRef.current = index;
      fileInputRef.current?.click();
      return;
    }
    if (!await discardPendingUpload(documents[index])) return;
    recovery?.(documents[index], index).update(null);
    setUploadError("");
    onChange((prev) => prev.map((item, i) => i === index ? {
      ...item, fileUrl: null, storagePath: null, fileSizeKb: null,
    } : item));
  }

  function toggleLead(index: number, checked: boolean) {
    const doc = documents[index];
    if (doc.fileUrl || doc.storagePath) {
      setUploadError(checked
        ? "Dokumen harus diunggah ulang sebagai dokumen privat sebelum akses lead diaktifkan."
        : "Dokumen harus diunggah ulang sebagai dokumen publik sebelum akses lead dinonaktifkan.");
      return;
    }
    setUploadError("");
    updateDocument(index, "requiresLead", checked);
  }

  async function handleFileUpload(index: number, file: File | undefined) {
    if (!file || uploadLock.current || saving || readonlyDocuments.includes(documents[index])) return;
    setUploadError("");

    if (file.size > 50 * 1024 * 1024) {
      setUploadError("Ukuran file maksimal 50MB.");
      return;
    }
    const binding = recovery?.(documents[index], index);
    const retained: DraftResource = { kind: "document", file, name: file.name, operationId: crypto.randomUUID(), stage: "selected" };
    binding?.update(retained);
    const current = () => mounted.current && (binding?.isCurrent?.() ?? true);

    uploadLock.current = true;
    setUploading(true); setUploadStatus("Mengunggah dokumen… Referensi sebelumnya belum diganti.");
    onUploadingChange(true);
    try {
      const supabase = createClient();
      const { data: sessionData } = await supabase.auth.getSession();
      if (!current()) return;
      if (!sessionData.session) {
        setUploadError("Sesi admin berakhir. Silakan login ulang.");
        return;
      }
      if (binding?.ownerId && sessionData.session.user.id !== binding.ownerId) { setUploadError("Identitas sesi berubah. Unggahan tidak dilanjutkan."); return; }

      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const path = `documents/${productId}/${crypto.randomUUID()}-${safeName}`;
      const bucket = documents[index].requiresLead ? "technical-documents" : "media";
      binding?.update({ ...retained, bucket, path, stage: "uploading" });

      const { error: uploadErr } = await supabase.storage
        .from(bucket)
        .upload(path, file, { contentType: file.type || "application/octet-stream" });
      if (!current()) return;

      if (uploadErr) {
        setUploadError("Gagal mengunggah: " + uploadErr.message);
        return;
      }

      const publicUrl = bucket === "media"
        ? supabase.storage.from("media").getPublicUrl(path).data.publicUrl
        : null;
      if (bucket === "media" && !publicUrl) { setUploadError("URL unggahan belum dapat dikonfirmasi. Referensi dokumen sebelumnya belum diganti."); return; }
      pendingUploadsRef.current.set(publicUrl ?? path, { bucket, path });
      binding?.update({ ...retained, bucket, path, reference: publicUrl ?? path, stage: "uploaded" });
      setPendingKeys(Array.from(pendingUploadsRef.current.keys()));
      onChange((prev) => prev.map((doc, i) => i === index ? {
        ...doc,
        fileUrl: publicUrl,
        storagePath: bucket === "technical-documents" ? path : null,
        fileSizeKb: Math.round(file.size / 1024),
      } : doc));
      setUploadStatus("Unggahan berhasil. Referensi dokumen masih berupa draft sampai Simpan Produk selesai.");
    } catch {
      if (current()) setUploadError("Terjadi kesalahan saat mengunggah file. Referensi dokumen sebelumnya tetap tersedia.");
    } finally {
      uploadLock.current = false;
      if (current()) { setUploading(false); onUploadingChange(false); }
    }
  }

  return (
    <div className="space-y-4" data-technical-documents>
      <p className="text-sm text-slate-600 dark:text-slate-300">Unggah menyiapkan file; metadata disimpan melalui Simpan Produk. Penghapusan existing bukan arsip. Periksa konfirmasi sebelum melepas file sementara atau menjadwalkan penghapusan dokumen tersimpan.</p>
      {uploadError && <p role="alert" className="rounded-lg border border-red-300 p-3 text-sm text-red-700 dark:text-red-300">{uploadError}</p>}
      {uploadStatus && <p role="status" className="text-sm text-slate-600 dark:text-slate-300">{uploading ? "Mengunggah dokumen… Referensi sebelumnya belum diganti." : uploadError ? "Unggahan belum diterapkan. Periksa pesan error sebelum mencoba kembali." : uploadStatus}</p>}
      <fieldset disabled={uploading || saving} className="space-y-4">
      {documents.map((doc, index) => {
        const Icon = FILE_ICONS[doc.fileType] ?? FileText;
        const pending = pendingKeys.includes(doc.fileUrl ?? doc.storagePath ?? "");
        const readonly = readonlyDocuments.includes(doc);
        const recovered = recovery?.(doc, index).snapshot;
        return (
          <fieldset disabled={readonly}
            key={index}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Icon size={16} className="text-[#0EA5A0]" />
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Dokumen {index + 1}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setChange({ index, kind: "remove" })}
                className="inline-flex items-center gap-1 text-xs font-semibold text-red-500 hover:underline"
              >
                <Trash2 size={13} />
                {doc.id ? "Jadwalkan penghapusan" : "Batalkan dokumen baru"}
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor={`${id}-${index}-title`} className={labelClass}>Judul Dokumen *</label>
                <input
                  id={`${id}-${index}-title`} aria-required="true"
                  className={inputClass}
                  value={doc.title}
                  onChange={(e) => updateDocument(index, "title", e.target.value)}
                  placeholder="Datasheet Spesifikasi Sensor IoT"
                />
              </div>
              <div>
                <label htmlFor={`${id}-${index}-type`} className={labelClass}>Tipe File</label>
                <select
                  id={`${id}-${index}-type`}
                  className={inputClass}
                  value={doc.fileType}
                  onChange={(e) => updateDocument(index, "fileType", e.target.value)}
                >
                  {FILE_TYPES.map((ft) => (
                    <option key={ft} value={ft} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                      {FILE_TYPE_LABELS[ft as FileType]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <span className={labelClass}>File</span>
              {doc.fileUrl || doc.storagePath ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <FileText size={18} className="text-[#0EA5A0] flex-shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-700 dark:text-slate-200 truncate">
                        {doc.title || "Dokumen"}
                      </p>
                      {doc.fileSizeKb && (
                        <p className="text-xs text-slate-400">{doc.fileSizeKb} KB</p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {doc.fileUrl ? <a
                      href={doc.fileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-semibold text-[#0EA5A0] hover:underline"
                    >
                      Lihat
                    </a> : <span className="text-xs font-semibold text-[#0EA5A0]">File privat siap</span>}
                    <button
                      type="button"
                      onClick={() => { if (pending) setChange({ index, kind: "detach" }); else void replaceDocument(index); }}
                      className={buttonClass("secondary", "sm")}
                    >
                      {pending ? "Lepaskan unggahan" : "Ganti file"}
                    </button>
                    {!pending && <button type="button" className={buttonClass("secondary", "sm")} onClick={() => setChange({ index, kind: "detach" })}>Lepaskan referensi untuk ubah akses</button>}
                  </div>
                </div>
              ) : (
                <AdminDropArea
                  disabled={uploading || saving || readonly}
                  onDropFiles={(files) => {
                    if (files[0]) void handleFileUpload(index, files[0]);
                  }}
                >
                  {(dragging) => (
                    <button
                      type="button"
                      onClick={() => {
                        uploadTargetRef.current = index;
                        fileInputRef.current?.click();
                      }}
                      disabled={uploading || saving || readonly}
                      className="w-full cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <div className="flex flex-col items-center justify-center gap-2 py-6 px-4">
                        {uploading ? (
                          <Loader2 size={20} className="animate-spin text-teal-600 dark:text-teal-400" />
                        ) : (
                          <FileText size={20} className="text-teal-600 dark:text-teal-400" />
                        )}
                        <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                          {uploading
                            ? "Mengunggah..."
                            : dragging
                              ? "Lepaskan berkas di sini"
                              : "Seret & lepas berkas ke sini, atau klik untuk memilih"}
                        </p>
                        <p className="text-xs text-slate-400">PDF, DOC, STEP, ZIP — maks. 50 MB</p>
                      </div>
                    </button>
                  )}
                </AdminDropArea>
              )}
            </div>

            {recovered && <div role="status" className="space-y-2 text-xs text-slate-600 dark:text-slate-300"><p className="[overflow-wrap:anywhere]">File draf: {recovered.name}. Tidak diunggah ulang otomatis.</p>
              {recovery && <DraftFileDiscardButton key={recovered.operationId} recovery={recovery(doc, index)} disabled={uploading || saving || readonly} onDiscard={() => { setUploadError(""); setUploadStatus(""); uploadTargetRef.current = null; }} />}
              {recovered.stage === "selected" && <button type="button" disabled={uploading || saving || readonly} className={buttonClass("secondary", "sm")} onClick={() => void handleFileUpload(index, recovered.file instanceof File ? recovered.file : new File([recovered.file], recovered.name, { type: recovered.file.type }))}>Lanjutkan File Draf</button>}
            </div>}
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={doc.requiresLead}
                onChange={(e) => toggleLead(index, e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-600 text-[#0EA5A0] focus:ring-[#0EA5A0]"
              />
              <span className="text-xs text-slate-600 dark:text-slate-300">
                Butuh data lead untuk download (form kontak)
              </span>
            </label>
            {readonly && <p className="text-xs text-slate-600 dark:text-slate-300">Dokumen ini sudah dikonfirmasi tersimpan pada upaya sebelumnya. Muat ulang editor sebelum mengeditnya; retry tidak mengulang langkah yang sudah selesai.</p>}
          </fieldset>
        );
      })}

      <input
        ref={fileInputRef}
        type="file"
        aria-label="Pilih file dokumen teknis"
        accept=".pdf,.doc,.docx,.step,.stl,.stp,.zip,.rar"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          const index = uploadTargetRef.current;
          uploadTargetRef.current = null;
          if (index !== null && documents[index]) {
            void handleFileUpload(index, file);
          }
          e.target.value = "";
        }}
      />

      <button
        type="button"
        onClick={addDocument}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
      >
        <Plus size={14} />
        Tambah Dokumen
      </button>

      </fieldset>
      {change && <ConfirmDialog title={change.kind === "detach" ? "Lepaskan referensi pada draft?" : documents[change.index]?.id ? "Jadwalkan penghapusan dokumen?" : "Batalkan dokumen baru?"}
        description={change.kind === "detach" ? "Referensi pada draft dilepas agar jenis akses dapat dipilih ulang. Jika file merupakan unggahan sementara, file itu dibersihkan melalui mekanisme existing. Dokumen tersimpan tidak langsung diubah; unggah ulang wajib sebelum Simpan Produk." : documents[change.index]?.id ? "Dokumen dan file tersimpan akan dihapus melalui aksi existing saat Simpan Produk. Data lead terkait dapat terdampak. Ini bukan Arsip/Pulihkan." : "Baris draft dihapus. Jika ada unggahan sementara, file tersebut dibersihkan melalui mekanisme existing; tidak ada record baru yang dihapus dari database."}
        confirmLabel={change.kind === "detach" ? "Lepaskan" : "Lanjutkan"} busy={uploading || saving}
        onCancel={() => setChange(null)} onConfirm={async () => { if (change.kind === "detach") await replaceDocument(change.index, true); else await removeDocument(change.index); setChange(null); }} />}
    </div>
  );
}
