"use client";

import { useState } from "react";
import { Eye, FileText } from "lucide-react";
import PdfPreviewModal, { type PdfPreviewLabels } from "@/components/ui/PdfPreviewModal";

export default function BrochurePreviewButton({
  url,
  productName,
  buttonLabel,
  modalLabels,
}: {
  url: string;
  productName: string;
  buttonLabel: string;
  modalLabels?: Partial<PdfPreviewLabels>;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        id="brochure-preview-cta"
        onClick={() => setOpen(true)}
        className="group w-full inline-flex items-center justify-center gap-2 h-11 rounded-xl text-sm font-semibold border border-slate-300/90 bg-white text-slate-800 shadow-xs hover:border-[#0EA5A0] hover:bg-teal-50/60 hover:text-[#0F766E] active:scale-[0.99] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0EA5A0] dark:border-slate-600/80 dark:bg-slate-800/75 dark:text-slate-100 dark:hover:border-teal-400/70 dark:hover:bg-teal-500/10 dark:hover:text-teal-300"
      >
        <FileText size={16} className="shrink-0" aria-hidden="true" />
        <span>{buttonLabel}</span>
        <Eye
          size={15}
          className="shrink-0 opacity-70 transition-transform duration-200 group-hover:scale-110 group-hover:opacity-100"
          aria-hidden="true"
        />
      </button>

      <PdfPreviewModal
        open={open}
        url={url}
        title={productName}
        labels={modalLabels}
        onClose={() => setOpen(false)}
      />
    </>
  );
}
