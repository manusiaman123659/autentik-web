"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { FileText, X, ZoomIn } from "lucide-react";
import type { PublicPortfolio } from "@/lib/portfolio-types";
import PdfPreviewModal, {
  type PdfPreviewLabels,
} from "@/components/ui/PdfPreviewModal";

interface TrademarkGalleryClientProps {
  trademarks: PublicPortfolio[];
  fallbackCategory: string;
  disclosureLabel: string;
  imageUnavailableLabel: string;
  zoomLabel: string;
  reviewPdfLabel: string;
  viewImageLabel: string;
  closeLabel: string;
  pdfLabels: PdfPreviewLabels;
}

export default function TrademarkGalleryClient({
  trademarks,
  fallbackCategory,
  disclosureLabel,
  imageUnavailableLabel,
  zoomLabel,
  reviewPdfLabel,
  viewImageLabel,
  closeLabel,
  pdfLabels,
}: TrademarkGalleryClientProps) {
  const [activePdfDoc, setActivePdfDoc] = useState<PublicPortfolio | null>(null);
  const [activeImageDoc, setActiveImageDoc] = useState<PublicPortfolio | null>(null);
  const [failedIds, setFailedIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!activeImageDoc) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setActiveImageDoc(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [activeImageDoc]);

  const gridClass =
    trademarks.length === 1
      ? "grid-cols-1 max-w-sm"
      : trademarks.length === 2
        ? "grid-cols-1 sm:grid-cols-2 max-w-3xl"
        : trademarks.length === 3
          ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
          : trademarks.length === 4
            ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
            : trademarks.length === 5
              ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
              : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3";

  return (
    <>
      <div className={`grid gap-6 ${gridClass}`}>
        {trademarks.map((trademark) => {
          const hasImage = Boolean(trademark.image_url && !failedIds[trademark.id]);
          const hasPdf = Boolean(trademark.document_url);
          const altText =
            trademark.image_alt?.trim() ||
            `Sertifikat Merek ${trademark.title} milik PT Autentik Karya Analitika`;

          const handlePrimaryPreview = () => {
            if (hasPdf) {
              setActivePdfDoc(trademark);
            } else if (hasImage) {
              setActiveImageDoc(trademark);
            }
          };

          return (
            <article
              key={trademark.id}
              className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm transition-all duration-200 hover:border-teal-500/50 hover:shadow-md dark:border-slate-800 dark:bg-slate-900/80 dark:hover:border-teal-400/50"
            >
              {/* Pratinjau Visual Langsung (Gambar atau Kartu Dokumen PDF) */}
              {(trademark.image_url || hasPdf) && (
                <div className="border-b border-slate-200/80 bg-slate-100/80 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                  {hasImage && trademark.image_url ? (
                    <button
                      type="button"
                      onClick={handlePrimaryPreview}
                      aria-label={`${hasPdf ? reviewPdfLabel : zoomLabel}: ${trademark.title}`}
                      className="relative block w-full cursor-pointer overflow-hidden rounded-xl border border-slate-200/80 bg-white p-1.5 shadow-xs transition-transform duration-200 group-hover:scale-[1.01] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:border-slate-700/70"
                    >
                      <div className="relative aspect-[1008/1586] w-full overflow-hidden rounded-lg">
                        <Image
                          src={trademark.image_url}
                          alt={altText}
                          fill
                          sizes="(max-width: 640px) 92vw, (max-width: 1024px) 45vw, 20vw"
                          className="object-contain"
                          onError={() =>
                            setFailedIds((prev) => ({ ...prev, [trademark.id]: true }))
                          }
                        />
                      </div>
                      {/* Overlay ikon minimalis saat hover (tidak duplikat dengan tombol bawah) */}
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute bottom-2.5 right-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-slate-900/75 text-white opacity-0 shadow-sm backdrop-blur-xs transition-opacity duration-200 group-hover:opacity-100"
                      >
                        <ZoomIn size={13} />
                      </span>
                    </button>
                  ) : hasPdf ? (
                    <button
                      type="button"
                      onClick={() => setActivePdfDoc(trademark)}
                      aria-label={`${reviewPdfLabel}: ${trademark.title}`}
                      className="flex aspect-[1008/1586] w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border border-slate-200/90 bg-white px-5 text-center transition-colors hover:border-teal-500/50 hover:bg-teal-50/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:border-slate-700/80 dark:bg-slate-900/70 dark:hover:border-teal-400/50 dark:hover:bg-slate-800/70"
                    >
                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-500/10 text-teal-700 dark:bg-teal-500/15 dark:text-teal-400">
                        <FileText size={28} />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          {trademark.title}
                        </p>
                        <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                          PDF
                        </p>
                      </div>
                    </button>
                  ) : (
                    <p
                      role="status"
                      className="flex aspect-[1008/1586] items-center justify-center rounded-xl border border-slate-200/80 bg-white px-4 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400"
                    >
                      {imageUnavailableLabel}
                    </p>
                  )}
                </div>
              )}

              {/* Informasi Merek (100% Sinkron dengan Admin /admin/portfolio) */}
              <div className="flex flex-1 flex-col p-4 sm:p-5">
                <p className="text-xl font-black tracking-tight text-slate-900 dark:text-white sm:text-2xl">
                  {trademark.title}
                </p>
                <p className="mt-1.5 text-[11px] font-bold uppercase tracking-wide text-teal-700 dark:text-teal-400">
                  {trademark.category_label || fallbackCategory}
                </p>
                {trademark.summary &&
                  trademark.summary !== trademark.category_label && (
                    <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {trademark.summary}
                    </p>
                  )}
                {trademark.image_caption && (
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                    {trademark.image_caption}
                  </p>
                )}
                {trademark.organization_name && (
                  <p className="mt-auto pt-3.5 text-xs text-slate-500 dark:text-slate-400">
                    {trademark.organization_name}
                  </p>
                )}
                {trademark.description?.trim() && (
                  <details className="mt-3 text-xs text-slate-600 dark:text-slate-300">
                    <summary className="cursor-pointer font-semibold text-teal-700 dark:text-teal-400">
                      {disclosureLabel}
                    </summary>
                    <p className="mt-2 whitespace-pre-wrap leading-relaxed">
                      {trademark.description}
                    </p>
                  </details>
                )}

                {/* Baris Tombol Aksi Seimbang (Equal Width & Height) */}
                {(hasPdf || hasImage) && (
                  <div className="mt-4 flex flex-col gap-2 border-t border-slate-200/80 pt-3.5 dark:border-slate-800">
                    {hasPdf && (
                      <button
                        type="button"
                        onClick={() => setActivePdfDoc(trademark)}
                        className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#0EA5A0] px-3 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#0C8C87] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-slate-900"
                      >
                        <FileText size={13} className="shrink-0" />
                        <span>{reviewPdfLabel}</span>
                      </button>
                    )}
                    {hasImage && (
                      <button
                        type="button"
                        onClick={() => setActiveImageDoc(trademark)}
                        className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 shadow-xs transition-colors hover:border-slate-400 hover:bg-slate-50 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-1 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:focus-visible:ring-offset-slate-900"
                      >
                        <ZoomIn size={13} className="shrink-0" />
                        <span>{hasPdf ? viewImageLabel : zoomLabel}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* Modal Review PDF (pdfjs-dist: zoom, scroll/page, buka tab baru, unduh) */}
      {activePdfDoc?.document_url && (
        <PdfPreviewModal
          open={Boolean(activePdfDoc)}
          onClose={() => setActivePdfDoc(null)}
          url={activePdfDoc.document_url}
          title={activePdfDoc.image_caption || activePdfDoc.title}
          labels={pdfLabels}
        />
      )}

      {/* Lightbox Pratinjau Gambar Resolusi Penuh (Light & Dark Mode) */}
      {activeImageDoc?.image_url && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="trademark-lightbox-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
          onClick={() => setActiveImageDoc(null)}
        >
          <div
            className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-slate-800 dark:bg-slate-900 dark:text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <div className="min-w-0">
                <h3
                  id="trademark-lightbox-title"
                  className="truncate text-base font-bold text-slate-900 dark:text-white"
                >
                  {activeImageDoc.image_caption || activeImageDoc.title}
                </h3>
                {activeImageDoc.organization_name && (
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                    {activeImageDoc.organization_name}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {activeImageDoc.document_url && (
                  <button
                    type="button"
                    onClick={() => {
                      const doc = activeImageDoc;
                      setActiveImageDoc(null);
                      setActivePdfDoc(doc);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0EA5A0] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#0C8C87]"
                  >
                    <FileText size={13} />
                    <span>{reviewPdfLabel}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveImageDoc(null)}
                  aria-label={closeLabel}
                  className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400 dark:hover:border-red-500/30 dark:hover:bg-red-500/15 dark:hover:text-red-400"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="flex flex-1 items-center justify-center overflow-auto bg-slate-100 p-4 dark:bg-slate-950/80 sm:p-6">
              <Image
                src={activeImageDoc.image_url}
                alt={
                  activeImageDoc.image_alt?.trim() ||
                  `Sertifikat Merek ${activeImageDoc.title} milik PT Autentik Karya Analitika`
                }
                width={1008}
                height={1586}
                className="max-h-[78vh] w-auto rounded-lg border border-slate-200/80 bg-white object-contain shadow-xl dark:border-slate-700"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
