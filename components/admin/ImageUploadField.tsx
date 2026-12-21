"use client";

import { useRef, useState } from "react";
import { Image as ImageIcon, Loader2, Trash2, Upload } from "lucide-react";
import { labelClass } from "@/components/admin/ui";

export type ImageUploadPhase =
  | "idle"
  | "validating"
  | "uploading"
  | "uploaded"
  | "error"
  | "removed";
export type ImagePreviewSurface = "plain" | "contrast";
export interface ImageUploadPreview {
  url: string;
  name: string;
  size: number;
  width?: number;
  height?: number;
}

const CHECKERBOARD_LIGHT =
  "repeating-conic-gradient(rgba(148,163,184,0.16) 0% 25%, transparent 0% 50%) 50% / 14px 14px";
const CHECKERBOARD_CONTRAST =
  "repeating-conic-gradient(#e2e8f0 0% 25%, #94a3b8 0% 50%) 50% / 16px 16px";

export default function ImageUploadField({
  id,
  label,
  value,
  preview,
  phase,
  accept,
  helperText,
  error,
  disabled = false,
  previewSurface = "plain",
  onFileSelected,
  onRemove,
}: {
  id: string;
  label: string;
  value: string;
  preview: ImageUploadPreview | null;
  phase: ImageUploadPhase;
  accept: string;
  helperText: string;
  error?: string;
  disabled?: boolean;
  previewSurface?: ImagePreviewSurface;
  onFileSelected: (file: File) => void;
  onRemove: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [fileError, setFileError] = useState("");
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const src = preview?.url || value;
  const busy = phase === "validating" || phase === "uploading";
  const blocked = disabled || busy;
  const message = fileError || error;
  const describedBy = `${id}-help ${id}-status${message ? ` ${id}-error` : ""}`;
  const status = {
    idle: value ? "Gambar saat ini" : "Belum ada gambar.",
    validating: "Memeriksa gambar…",
    uploading: "Mengunggah gambar…",
    uploaded: "Terunggah — belum disimpan ke entri",
    error: value
      ? "Gambar sebelumnya tetap digunakan."
      : "Belum ada gambar yang berhasil diunggah.",
    removed: "Gambar dilepas — perubahan diterapkan setelah Simpan",
  }[phase];

  function select(files: File[]) {
    if (blocked || files.length === 0) return;
    if (files.length !== 1) {
      setFileError("Pilih satu gambar saja.");
      return;
    }
    setFileError("");
    onFileSelected(files[0]);
  }

  const actionButtonClass =
    "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-teal-500 hover:text-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-teal-400 dark:hover:text-teal-300";

  return (
    <div>
      <p className={labelClass}>{label}</p>
      <div
        id={`${id}-dropzone`}
        aria-busy={busy}
        className={`min-w-0 rounded-xl border-2 border-dashed p-4 transition-colors ${
          dragging && !blocked
            ? "border-teal-500 bg-teal-500/10"
            : "border-slate-300 bg-slate-50/70 hover:border-teal-500/70 dark:border-slate-700 dark:bg-slate-950/40 dark:hover:border-teal-500/60"
        }`}
        onDragEnter={(event) => {
          if (blocked || !event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          dragDepth.current++;
          setDragging(true);
        }}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = blocked ? "none" : "copy";
        }}
        onDragLeave={() => {
          dragDepth.current = Math.max(0, dragDepth.current - 1);
          if (dragDepth.current === 0) setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          event.stopPropagation();
          dragDepth.current = 0;
          setDragging(false);
          select(Array.from(event.dataTransfer.files));
        }}
      >
        {src && (
          <div className="mb-4 min-w-0">
            {failedSrc === src ? (
              <p className="rounded-lg border border-slate-200 p-4 text-sm text-slate-600 dark:border-slate-700 dark:text-slate-300">
                Pratinjau gambar tidak tersedia. Referensi gambar tetap
                dipertahankan.
              </p>
            ) : (
              <div
                className="flex h-48 w-full items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-900"
                style={{
                  background:
                    previewSurface === "contrast"
                      ? CHECKERBOARD_CONTRAST
                      : CHECKERBOARD_LIGHT,
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- Native preview supports local blob URLs without image optimization. */}
                <img
                  key={src}
                  src={src}
                  alt={
                    preview
                      ? `Pratinjau ${preview.name}`
                      : "Pratinjau gambar saat ini"
                  }
                  className="max-h-full max-w-full object-contain"
                  onError={() => setFailedSrc(src)}
                />
              </div>
            )}
            {preview && (
              <div className="mt-2.5 min-w-0 text-sm">
                <p className="font-medium text-slate-800 [overflow-wrap:anywhere] dark:text-slate-100">
                  {preview.name}
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {preview.width && preview.height
                    ? `${preview.width} × ${preview.height} • `
                    : ""}
                  {Math.ceil(preview.size / 1024)} KB
                </p>
                {busy && value && (
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Pilihan baru diproses; gambar sebelumnya belum diganti.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
        <div className={`flex flex-wrap gap-2.5 ${src ? "" : "flex-col"}`}>
          <button
            id={`${id}-browse`}
            type="button"
            disabled={blocked}
            aria-controls={id}
            aria-describedby={describedBy}
            className={
              src
                ? actionButtonClass
                : "flex min-h-32 w-full flex-col items-center justify-center gap-2 rounded-lg py-6 px-4 text-sm font-semibold text-slate-700 transition-colors hover:text-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer dark:text-slate-200 dark:hover:text-teal-300"
            }
            onClick={() => inputRef.current?.click()}
          >
            {busy ? (
              <Loader2
                size={src ? 15 : 26}
                aria-hidden="true"
                className="animate-spin text-teal-600 dark:text-teal-400"
              />
            ) : src ? (
              <Upload size={15} aria-hidden="true" />
            ) : (
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-500/10 text-teal-600 dark:text-teal-400">
                <ImageIcon size={22} aria-hidden="true" />
              </div>
            )}
            <span>
              {src
                ? "Ganti"
                : dragging
                  ? "Lepaskan gambar di sini"
                  : "Seret & lepas gambar ke area ini"}
            </span>
            {!src && (
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                atau klik untuk memilih berkas
              </span>
            )}
          </button>
          {value && (
            <button
              type="button"
              disabled={blocked}
              className={`${actionButtonClass} border-red-200 text-red-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40`}
              onClick={() => {
                setFileError("");
                onRemove();
              }}
            >
              <Trash2 size={14} aria-hidden="true" />
              Hapus
            </button>
          )}
        </div>
        <p
          id={`${id}-help`}
          className="mt-3 text-xs text-slate-500 dark:text-slate-400"
        >
          {helperText}
        </p>
        <p
          id={`${id}-status`}
          role="status"
          aria-live="polite"
          className="mt-1.5 text-xs font-medium text-slate-600 dark:text-slate-300"
        >
          {status}
        </p>
      </div>
      {message && (
        <p
          id={`${id}-error`}
          role="alert"
          className="mt-2 text-sm text-red-600 dark:text-red-400"
        >
          {message}
        </p>
      )}
      <input
        id={id}
        ref={inputRef}
        type="file"
        accept={accept}
        disabled={blocked}
        className="hidden"
        aria-label={label}
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          select(files);
        }}
      />
    </div>
  );
}
