"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { PDFDocumentProxy } from "pdfjs-dist";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

export interface PdfPreviewLabels {
  subtitle: string;
  openNewTab: string;
  download: string;
  close: string;
  loading: string;
  errorTitle: string;
  errorDescription: string;
  previousPage: string;
  nextPage: string;
  zoomIn: string;
  zoomOut: string;
  pageAriaLabel: string; // e.g. "Halaman {current} dari {total}"
}

const DEFAULT_LABELS: PdfPreviewLabels = {
  subtitle: "Brosur / Katalog Produk (PDF)",
  openNewTab: "Buka di Tab Baru",
  download: "Unduh PDF",
  close: "Tutup",
  loading: "Memuat pratinjau brosur...",
  errorTitle: "Pratinjau langsung tidak tersedia",
  errorDescription:
    "Browser tidak dapat menampilkan dokumen ini secara langsung. Anda tetap dapat membukanya di tab baru atau mengunduhnya.",
  previousPage: "Halaman sebelumnya",
  nextPage: "Halaman berikutnya",
  zoomIn: "Perbesar",
  zoomOut: "Perkecil",
  pageAriaLabel: "Halaman {current} dari {total}",
};

/**
 * Strips any ?download=... query parameter (such as Supabase Storage forced download)
 * so the preview always renders inline instead of triggering auto-download.
 */
export function toInlinePdfUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl, typeof window !== "undefined" ? window.location.origin : "https://autentik.co.id");
    parsed.searchParams.delete("download");
    return rawUrl.startsWith("/") ? `${parsed.pathname}${parsed.search}${parsed.hash}` : parsed.toString();
  } catch {
    return rawUrl.replace(/[?&]download=[^&#]*/g, "");
  }
}

/**
 * Builds an explicit download URL with a tidy filename for Supabase Storage objects.
 */
export function toDownloadPdfUrl(rawUrl: string, filename: string): string {
  const safeName = filename
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const finalName = safeName.toLowerCase().endsWith(".pdf")
    ? safeName
    : `${safeName || "brosur-produk"}.pdf`;
  try {
    const parsed = new URL(rawUrl, typeof window !== "undefined" ? window.location.origin : "https://autentik.co.id");
    const isSupabaseStorage = parsed.pathname.includes("/storage/v1/object/public/");
    if (isSupabaseStorage) {
      parsed.searchParams.set("download", finalName);
      return parsed.toString();
    }
    return toInlinePdfUrl(rawUrl);
  } catch {
    return rawUrl;
  }
}

function deriveFilename(url: string, title: string): string {
  const baseFromUrl = toInlinePdfUrl(url).split("?")[0].split("/").pop() ?? "";
  try {
    const decoded = decodeURIComponent(baseFromUrl);
    if (decoded.toLowerCase().endsWith(".pdf")) return decoded;
  } catch {
    // Ignore malformed URI sequence
  }
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${slug || "brosur-produk"}.pdf`;
}

export default function PdfPreviewModal({
  open,
  url,
  title,
  filename,
  labels,
  onClose,
}: {
  open: boolean;
  url: string;
  title: string;
  filename?: string;
  labels?: Partial<PdfPreviewLabels>;
  onClose: () => void;
}) {
  const text: PdfPreviewLabels = { ...DEFAULT_LABELS, ...labels };
  const inlineUrl = toInlinePdfUrl(url);
  const resolvedFilename = filename || deriveFilename(url, title);
  const downloadUrl = toDownloadPdfUrl(url, resolvedFilename);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [containerWidth, setContainerWidth] = useState(820);

  // Lock body scroll & close on Escape
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  // Observe available viewport width for crisp responsive scaling
  useEffect(() => {
    if (!open) return;
    const el = scrollAreaRef.current;
    if (!el) return;
    const updateWidth = () => {
      const next = Math.max(240, Math.floor(el.clientWidth) - 32);
      setContainerWidth(next);
    };
    updateWidth();
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open]);

  // Load PDF document via pdfjs-dist (works reliably on desktop & mobile Safari/Android)
  useEffect(() => {
    if (!open || !inlineUrl) return;
    let cancelled = false;
    let loadedDoc: PDFDocumentProxy | null = null;

    (async () => {
      try {
        setStatus("loading");
        setCurrentPage(1);
        setNumPages(0);
        setZoom(1);
        const pdfjs = await import("pdfjs-dist");
        if (!pdfjs.GlobalWorkerOptions.workerSrc) {
          pdfjs.GlobalWorkerOptions.workerSrc = new URL(
            "pdfjs-dist/build/pdf.worker.min.mjs",
            import.meta.url,
          ).toString();
        }
        const task = pdfjs.getDocument({ url: inlineUrl });
        const doc = await task.promise;
        if (cancelled) {
          void doc.cleanup().catch(() => {});
          return;
        }
        loadedDoc = doc;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setStatus("ready");
      } catch {
        if (!cancelled) {
          setPdfDoc(null);
          setStatus("error");
        }
      }
    })();

    return () => {
      cancelled = true;
      if (loadedDoc) void loadedDoc.cleanup().catch(() => {});
    };
  }, [open, inlineUrl]);

  // Render active page to canvas
  useEffect(() => {
    if (!open || !pdfDoc || status !== "ready") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    (async () => {
      try {
        const page = await pdfDoc.getPage(currentPage);
        if (cancelled) return;
        const baseViewport = page.getViewport({ scale: 1 });
        const fitScale = Math.min(2.2, containerWidth / baseViewport.width);
        const scale = Math.max(0.4, fitScale * zoom);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale });

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, viewport.width, viewport.height);

        renderTask = page.render({ canvasContext: ctx, viewport, canvas });
        await renderTask.promise;
      } catch {
        // Ignore cancelled render task errors
      }
    })();

    return () => {
      cancelled = true;
      if (renderTask) renderTask.cancel();
    };
  }, [open, pdfDoc, status, currentPage, zoom, containerWidth]);

  if (!open || typeof document === "undefined") return null;

  const pageAriaLabel = text.pageAriaLabel
    .replace("{current}", String(currentPage))
    .replace("{total}", String(numPages));

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-preview-modal-title"
      className="fixed inset-0 z-[90] flex items-center justify-center p-2 sm:p-4"
    >
      {/* Backdrop */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 bg-slate-950/70 backdrop-blur-xs"
      />

      {/* Modal Panel */}
      <div className="relative z-10 flex h-[88vh] max-h-[840px] w-[95vw] max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700/80 dark:bg-slate-900">
        {/* Sticky Header */}
        <div className="flex shrink-0 flex-col gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-5 lg:flex-row lg:items-center lg:justify-between lg:gap-4 dark:border-slate-800 dark:bg-slate-900">
          {/* Title Row (on < lg includes pinned top-right close button) */}
          <div className="flex min-w-0 flex-1 items-start justify-between gap-3 lg:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0EA5A0]/10 text-[#0EA5A0]">
                <FileText size={18} aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <h2
                  id="pdf-preview-modal-title"
                  title={title}
                  className="truncate text-sm font-bold text-slate-900 sm:text-base dark:text-white"
                >
                  {title}
                </h2>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {text.subtitle}
                </p>
              </div>
            </div>

            {/* Close Button — pinned top-right on tablet/mobile (< lg) */}
            <button
              type="button"
              onClick={onClose}
              aria-label={text.close}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-all duration-150 cursor-pointer hover:border-red-200 hover:bg-red-50 hover:text-red-600 active:scale-95 active:border-red-600 active:bg-red-600 active:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500/40 lg:hidden dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400 dark:hover:border-red-500/30 dark:hover:bg-red-500/15 dark:hover:text-red-400 dark:active:border-red-500 dark:active:bg-red-600 dark:active:text-white"
            >
              <X size={18} />
            </button>
          </div>

          {/* Right Controls */}
          <div className="flex flex-wrap items-center justify-end gap-2 lg:ml-auto lg:shrink-0 lg:flex-nowrap">
            {status === "ready" && numPages > 0 && (
              <div className="hidden items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1 sm:inline-flex dark:border-slate-700 dark:bg-slate-800/70">
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage <= 1}
                  aria-label={text.previousPage}
                  className="flex h-7 w-7 items-center justify-center rounded text-slate-600 transition-colors hover:bg-white hover:text-slate-900 disabled:opacity-40 cursor-pointer dark:text-slate-300 dark:hover:bg-slate-700"
                >
                  <ChevronLeft size={15} />
                </button>
                <span
                  aria-label={pageAriaLabel}
                  className="min-w-[3.25rem] whitespace-nowrap text-center text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200"
                >
                  {currentPage} / {numPages}
                </span>
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
                  disabled={currentPage >= numPages}
                  aria-label={text.nextPage}
                  className="flex h-7 w-7 items-center justify-center rounded text-slate-600 transition-colors hover:bg-white hover:text-slate-900 disabled:opacity-40 cursor-pointer dark:text-slate-300 dark:hover:bg-slate-700"
                >
                  <ChevronRight size={15} />
                </button>
                <div className="mx-1 h-4 w-px bg-slate-200 dark:bg-slate-700" />
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.2).toFixed(1)))}
                  disabled={zoom <= 0.6}
                  aria-label={text.zoomOut}
                  className="flex h-7 w-7 items-center justify-center rounded text-slate-600 transition-colors hover:bg-white hover:text-slate-900 disabled:opacity-40 cursor-pointer dark:text-slate-300 dark:hover:bg-slate-700"
                >
                  <ZoomOut size={14} />
                </button>
                <span className="min-w-[2.75rem] text-center text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(2.0, +(z + 0.2).toFixed(1)))}
                  disabled={zoom >= 2.0}
                  aria-label={text.zoomIn}
                  className="flex h-7 w-7 items-center justify-center rounded text-slate-600 transition-colors hover:bg-white hover:text-slate-900 disabled:opacity-40 cursor-pointer dark:text-slate-300 dark:hover:bg-slate-700"
                >
                  <ZoomIn size={14} />
                </button>
              </div>
            )}

            <a
              href={inlineUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary h-9 whitespace-nowrap rounded-lg px-3 text-xs"
            >
              <ExternalLink size={14} aria-hidden="true" />
              <span className="hidden sm:inline">{text.openNewTab}</span>
            </a>

            <a
              href={downloadUrl}
              download={resolvedFilename}
              className="btn-primary h-9 whitespace-nowrap rounded-lg px-3.5 text-xs"
            >
              <Download size={14} aria-hidden="true" />
              <span>{text.download}</span>
            </a>

            {/* Close Button — far right on desktop (lg:) */}
            <button
              type="button"
              onClick={onClose}
              aria-label={text.close}
              className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-all duration-150 cursor-pointer hover:border-red-200 hover:bg-red-50 hover:text-red-600 active:scale-95 active:border-red-600 active:bg-red-600 active:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500/40 lg:flex dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400 dark:hover:border-red-500/30 dark:hover:bg-red-500/15 dark:hover:text-red-400 dark:active:border-red-500 dark:active:bg-red-600 dark:active:text-white"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Preview Area */}
        <div
          ref={scrollAreaRef}
          className="relative flex min-h-0 flex-1 flex-col items-center overflow-auto bg-slate-100 p-4 dark:bg-slate-950"
        >
          {status === "loading" && (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 text-slate-600 dark:text-slate-300">
              <Loader2 size={28} className="animate-spin text-[#0EA5A0]" />
              <p className="text-sm font-medium">{text.loading}</p>
            </div>
          )}

          {status === "ready" && (
            <canvas
              ref={canvasRef}
              className="mx-auto rounded-lg border border-slate-200 bg-white shadow-md dark:border-slate-800"
            />
          )}

          {status === "error" && (
            <div className="flex w-full flex-1 flex-col items-center justify-center gap-4">
              {/* Desktop iframe fallback */}
              <iframe
                src={`${inlineUrl}#view=FitH`}
                title={title}
                className="hidden h-full min-h-[420px] w-full rounded-lg border border-slate-200 bg-white lg:block dark:border-slate-800"
              />
              {/* Informative fallback for mobile or blocked inline PDF */}
              <div className="flex max-w-md flex-col items-center gap-3 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm lg:hidden dark:border-slate-800 dark:bg-slate-900">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0EA5A0]/10 text-[#0EA5A0]">
                  <FileText size={24} aria-hidden="true" />
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {text.errorTitle}
                </h3>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  {text.errorDescription}
                </p>
                <div className="mt-2 flex flex-wrap items-center justify-center gap-2.5">
                  <a
                    href={inlineUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary h-10 rounded-xl px-4 text-xs"
                  >
                    <ExternalLink size={14} aria-hidden="true" />
                    <span>{text.openNewTab}</span>
                  </a>
                  <a
                    href={downloadUrl}
                    download={resolvedFilename}
                    className="btn-primary h-10 rounded-xl px-4 text-xs"
                  >
                    <Download size={14} aria-hidden="true" />
                    <span>{text.download}</span>
                  </a>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Mobile Bottom Pagination Bar */}
        {status === "ready" && numPages > 1 && (
          <div className="flex shrink-0 items-center justify-center gap-3 border-t border-slate-200 bg-white px-4 py-2.5 sm:hidden dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1}
              aria-label={text.previousPage}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 disabled:opacity-40 cursor-pointer dark:border-slate-700 dark:text-slate-200"
            >
              <ChevronLeft size={16} />
            </button>
            <span
              aria-label={pageAriaLabel}
              className="min-w-[3.5rem] whitespace-nowrap text-center text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-200"
            >
              {currentPage} / {numPages}
            </span>
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
              disabled={currentPage >= numPages}
              aria-label={text.nextPage}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 disabled:opacity-40 cursor-pointer dark:border-slate-700 dark:text-slate-200"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
