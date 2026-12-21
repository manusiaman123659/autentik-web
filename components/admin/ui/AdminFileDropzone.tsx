"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import {
  Box,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Link2,
  Loader2,
  Trash2,
  Upload,
} from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { useToast } from "@/components/admin/Toast";
import { cn } from "@/lib/utils";

export type AdminDropzoneKind = "image" | "pdf" | "model3d" | "document";

export interface UploadedFileMeta {
  name: string;
  size: number;
  url: string;
}

interface AdminFileDropzoneBaseProps {
  id?: string;
  label: string;
  required?: boolean;
  kind?: AdminDropzoneKind;
  bucket?: string;
  pathPrefix: string;
  accept?: string;
  maxSizeMB?: number;
  helperText?: string;
  error?: string;
  disabled?: boolean;
  allowUrlFallback?: boolean;
  onUploadingChange?: (uploading: boolean) => void;
}

interface SingleDropzoneProps extends AdminFileDropzoneBaseProps {
  multiple?: false;
  value: string;
  filename?: string;
  onChange: (url: string, meta?: UploadedFileMeta) => void;
}

interface MultiDropzoneProps extends AdminFileDropzoneBaseProps {
  multiple: true;
  values: string[];
  onChangeMultiple: (urls: string[]) => void;
}

export type AdminFileDropzoneProps = SingleDropzoneProps | MultiDropzoneProps;

const DEFAULT_ACCEPT: Record<AdminDropzoneKind, string> = {
  image: "image/png,image/jpeg,image/webp,image/svg+xml,image/*",
  pdf: "application/pdf,.pdf",
  model3d: ".glb,.gltf,model/gltf-binary,model/gltf+json",
  document: "application/pdf,.pdf,.doc,.docx",
};

const DEFAULT_MAX_MB: Record<AdminDropzoneKind, number> = {
  image: 10,
  pdf: 50,
  model3d: 50,
  document: 25,
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function extractFilename(url: string, fallback = "Berkas terunggah"): string {
  if (!url) return fallback;
  try {
    const clean = url.split("?")[0];
    const seg = clean.split("/").pop();
    return seg ? decodeURIComponent(seg) : fallback;
  } catch {
    return fallback;
  }
}

function validateFile(file: File, kind: AdminDropzoneKind, maxSizeMB: number): string | null {
  const maxBytes = maxSizeMB * 1024 * 1024;
  if (file.size > maxBytes) {
    return `Ukuran berkas maksimal ${maxSizeMB} MB.`;
  }
  const lower = file.name.toLowerCase();
  if (kind === "image" && !file.type.startsWith("image/")) {
    return "Berkas harus berupa gambar (PNG, JPG, WebP, atau SVG).";
  }
  if (kind === "pdf" && file.type !== "application/pdf" && !lower.endsWith(".pdf")) {
    return "Berkas harus berformat PDF (.pdf).";
  }
  if (kind === "model3d" && !lower.endsWith(".glb") && !lower.endsWith(".gltf")) {
    return "Berkas model 3D harus berformat .glb atau .gltf.";
  }
  return null;
}

const CHECKERBOARD_STYLE = {
  backgroundImage:
    "conic-gradient(rgba(148,163,184,0.18) 25%, transparent 0 50%, rgba(148,163,184,0.18) 0 75%, transparent 0)",
  backgroundSize: "14px 14px",
};

export function AdminFileDropzone(props: AdminFileDropzoneProps) {
  const {
    id,
    label,
    required = false,
    kind = "image",
    bucket = "media",
    pathPrefix,
    accept = DEFAULT_ACCEPT[kind],
    maxSizeMB = DEFAULT_MAX_MB[kind],
    helperText,
    error,
    disabled = false,
    allowUrlFallback = false,
    onUploadingChange,
  } = props;

  const autoId = useId();
  const fieldId = id ?? `dropzone-${autoId}`;
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const { toast } = useToast();

  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [localError, setLocalError] = useState("");
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [urlDraft, setUrlDraft] = useState("");
  const [lastMeta, setLastMeta] = useState<{ name: string; size: number } | null>(null);

  const isMultiple = props.multiple === true;
  const blocked = disabled || uploading;
  const displayError = localError || error;

  const uploadFiles = async (files: File[]) => {
    if (blocked || files.length === 0) return;
    const queue = isMultiple ? files : [files[0]];

    for (const file of queue) {
      const validationMsg = validateFile(file, kind, maxSizeMB);
      if (validationMsg) {
        setLocalError(validationMsg);
        toast("error", validationMsg);
        return;
      }
    }

    setLocalError("");
    setUploading(true);
    onUploadingChange?.(true);

    try {
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        const msg = "Sesi Anda berakhir. Silakan masuk kembali.";
        setLocalError(msg);
        toast("error", msg);
        return;
      }

      const uploadedUrls: UploadedFileMeta[] = [];
      for (const file of queue) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-").toLowerCase();
        const path = `${pathPrefix}/${Date.now()}-${safeName}`;
        const contentType =
          file.type ||
          (kind === "pdf"
            ? "application/pdf"
            : kind === "model3d"
              ? "model/gltf-binary"
              : "application/octet-stream");

        const { error: uploadErr } = await supabase.storage
          .from(bucket)
          .upload(path, file, { contentType, upsert: false });

        if (uploadErr) {
          const msg = uploadErr.message.toLowerCase().includes("row-level security")
            ? "Akun Anda belum memiliki izin untuk mengunggah berkas ke penyimpanan."
            : "Berkas gagal diunggah. Periksa koneksi lalu coba lagi.";
          setLocalError(msg);
          toast("error", msg);
          return;
        }

        const { data } = supabase.storage.from(bucket).getPublicUrl(path);
        if (!data.publicUrl) {
          throw new Error("URL publik berkas tidak tersedia.");
        }
        uploadedUrls.push({ name: file.name, size: file.size, url: data.publicUrl });
      }

      if (isMultiple) {
        props.onChangeMultiple([...props.values, ...uploadedUrls.map((u) => u.url)]);
      } else {
        const first = uploadedUrls[0];
        setLastMeta({ name: first.name, size: first.size });
        props.onChange(first.url, first);
      }

      toast(
        "success",
        uploadedUrls.length > 1
          ? `${uploadedUrls.length} berkas berhasil diunggah.`
          : "Berkas berhasil diunggah.",
      );
    } catch {
      const msg = "Terjadi kesalahan saat mengunggah berkas. Silakan coba lagi.";
      setLocalError(msg);
      toast("error", msg);
    } finally {
      setUploading(false);
      onUploadingChange?.(false);
    }
  };

  const applyManualUrl = () => {
    const trimmed = urlDraft.trim();
    if (!trimmed) return;
    if (!trimmed.startsWith("/") && !/^https:\/\//i.test(trimmed)) {
      setLocalError("Gunakan URL HTTPS yang valid atau path diawali '/'.");
      return;
    }
    setLocalError("");
    if (isMultiple) {
      props.onChangeMultiple([...props.values, trimmed]);
    } else {
      setLastMeta(null);
      props.onChange(trimmed);
    }
    setUrlDraft("");
    setShowUrlInput(false);
  };

  const FileKindIcon = kind === "image" ? ImageIcon : kind === "model3d" ? Box : FileText;
  const singleValue = !isMultiple ? props.value : "";
  const singleFilename = !isMultiple
    ? lastMeta?.name || props.filename || extractFilename(singleValue)
    : "";

  const actionBtnClass =
    "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-teal-600 hover:text-teal-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-teal-400 dark:hover:text-teal-300 transition-colors cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40";

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={fieldId}
          className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300"
        >
          {label}
          {required && <span className="ml-0.5 text-red-500">*</span>}
        </label>
        {allowUrlFallback && !blocked && (
          <button
            type="button"
            onClick={() => setShowUrlInput((prev) => !prev)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-teal-600 dark:text-slate-400 dark:hover:text-teal-400 transition-colors cursor-pointer"
          >
            <Link2 size={12} aria-hidden="true" />
            <span>{showUrlInput ? "Tutup input URL" : "atau tempel URL langsung"}</span>
          </button>
        )}
      </div>

      {/* Dropzone Container */}
      <div
        aria-busy={uploading}
        onDragEnter={(e) => {
          if (blocked || !e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          dragDepth.current++;
          setDragging(true);
        }}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = blocked ? "none" : "copy";
        }}
        onDragLeave={() => {
          dragDepth.current = Math.max(0, dragDepth.current - 1);
          if (dragDepth.current === 0) setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          dragDepth.current = 0;
          setDragging(false);
          void uploadFiles(Array.from(e.dataTransfer.files));
        }}
        className={cn(
          "rounded-xl border-2 border-dashed p-4 transition-colors",
          dragging && !blocked
            ? "border-teal-500 bg-teal-500/10"
            : displayError
              ? "border-red-400 bg-red-50/40 dark:border-red-500/70 dark:bg-red-950/15"
              : "border-slate-300 bg-slate-50/80 dark:border-slate-700 dark:bg-slate-900/50",
        )}
      >
        {/* Single File Preview */}
        {!isMultiple && singleValue && (
          <div className="mb-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
            {kind === "image" ? (
              <div className="space-y-2.5">
                <div
                  className="flex h-40 w-full items-center justify-center rounded-lg border border-slate-200/80 p-3 dark:border-slate-700"
                  style={CHECKERBOARD_STYLE}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={singleValue}
                    alt={singleFilename}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {singleFilename}
                    </p>
                    {lastMeta && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatBytes(lastMeta.size)}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={blocked}
                      onClick={() => inputRef.current?.click()}
                      className={actionBtnClass}
                    >
                      {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                      Ganti
                    </button>
                    <button
                      type="button"
                      disabled={blocked}
                      onClick={() => {
                        setLastMeta(null);
                        setLocalError("");
                        props.onChange("");
                      }}
                      className={cn(actionBtnClass, "text-red-600 hover:border-red-500 hover:text-red-700 dark:text-red-400")}
                    >
                      <Trash2 size={14} />
                      Hapus
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-500/10 text-teal-600 dark:text-teal-400">
                    <FileKindIcon size={20} aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {singleFilename}
                    </p>
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      {lastMeta && <span>{formatBytes(lastMeta.size)}</span>}
                      <a
                        href={singleValue}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-teal-600 hover:underline dark:text-teal-400"
                      >
                        Pratinjau
                        <ExternalLink size={12} aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={blocked}
                    onClick={() => inputRef.current?.click()}
                    className={actionBtnClass}
                  >
                    {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                    Ganti
                  </button>
                  <button
                    type="button"
                    disabled={blocked}
                    onClick={() => {
                      setLastMeta(null);
                      setLocalError("");
                      props.onChange("");
                    }}
                    className={cn(actionBtnClass, "text-red-600 hover:border-red-500 hover:text-red-700 dark:text-red-400")}
                  >
                    <Trash2 size={14} />
                    Hapus
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Multi-File Preview Grid */}
        {isMultiple && props.values.length > 0 && (
          <div className="mb-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
            {props.values.map((url, idx) => (
              <div
                key={`${url}-${idx}`}
                className="group relative rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-900"
              >
                {kind === "image" ? (
                  <div
                    className="flex h-24 w-full items-center justify-center rounded-md p-1.5"
                    style={CHECKERBOARD_STYLE}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={url}
                      alt={extractFilename(url)}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                ) : (
                  <div className="flex h-24 flex-col items-center justify-center gap-1 text-center">
                    <FileKindIcon size={20} className="text-teal-600 dark:text-teal-400" />
                    <span className="max-w-full truncate px-1 text-[11px] text-slate-600 dark:text-slate-300">
                      {extractFilename(url)}
                    </span>
                  </div>
                )}
                <button
                  type="button"
                  disabled={blocked}
                  aria-label="Hapus berkas"
                  onClick={() =>
                    props.onChangeMultiple(props.values.filter((_, i) => i !== idx))
                  }
                  className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-md bg-white/90 text-red-600 shadow-sm hover:bg-red-50 dark:bg-slate-800/90 dark:text-red-400 cursor-pointer"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Click / Drag Trigger */}
        {(isMultiple || !singleValue) && (
          <button
            type="button"
            disabled={blocked}
            onClick={() => inputRef.current?.click()}
            className="flex w-full flex-col items-center justify-center gap-1.5 rounded-lg py-5 text-center transition-colors hover:bg-white/70 dark:hover:bg-slate-800/60 cursor-pointer disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40"
          >
            {uploading ? (
              <Loader2 size={24} className="animate-spin text-teal-600 dark:text-teal-400" />
            ) : (
              <FileKindIcon size={24} className="text-teal-600 dark:text-teal-400" />
            )}
            <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              {uploading
                ? "Mengunggah berkas…"
                : dragging
                  ? "Lepaskan berkas di sini"
                  : isMultiple
                    ? "Tarik beberapa berkas ke sini atau klik untuk memilih"
                    : "Tarik berkas ke sini atau klik untuk memilih"}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {helperText ?? `Maksimal ${maxSizeMB} MB`}
            </span>
          </button>
        )}

        {/* Collapsible Direct URL Fallback */}
        {allowUrlFallback && showUrlInput && (
          <div className="mt-3 flex gap-2 border-t border-slate-200/80 pt-3 dark:border-slate-700/80">
            <input
              type="url"
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
              placeholder="https://... atau /documents/..."
              className="flex-1 min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
            <button
              type="button"
              onClick={applyManualUrl}
              className={actionBtnClass}
            >
              Pakai URL
            </button>
          </div>
        )}
      </div>

      {displayError && (
        <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
          {displayError}
        </p>
      )}

      <input
        id={fieldId}
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={isMultiple}
        disabled={blocked}
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.currentTarget.files ?? []);
          e.currentTarget.value = "";
          void uploadFiles(files);
        }}
      />
    </div>
  );
}

/**
 * Wrapper drag-and-drop ringan untuk form yang mengelola upload & draft recovery sendiri
 * (mis. ProductForm & TechnicalDocsManager) agar interaksi seret-lepas tetap 100% seragam.
 */
export function AdminDropArea({
  onDropFiles,
  disabled = false,
  className,
  children,
}: {
  onDropFiles: (files: File[]) => void;
  disabled?: boolean;
  className?: string;
  children: ReactNode | ((dragging: boolean) => ReactNode);
}) {
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);

  return (
    <div
      className={cn(
        "rounded-xl border-2 border-dashed transition-colors",
        dragging && !disabled
          ? "border-teal-500 bg-teal-500/10"
          : "border-slate-300 bg-slate-50/70 hover:border-teal-500/70 dark:border-slate-700 dark:bg-slate-900/60 dark:hover:border-teal-500/60",
        className,
      )}
      onDragEnter={(e) => {
        if (disabled || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        dragDepth.current += 1;
        setDragging(true);
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = disabled ? "none" : "copy";
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        dragDepth.current = 0;
        setDragging(false);
        if (disabled) return;
        const files = Array.from(e.dataTransfer.files);
        if (files.length > 0) onDropFiles(files);
      }}
    >
      {typeof children === "function" ? children(dragging) : children}
    </div>
  );
}

export default AdminFileDropzone;
