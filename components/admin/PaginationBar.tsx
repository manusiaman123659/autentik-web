import { ChevronLeft, ChevronRight } from "lucide-react";
import { buttonClass } from "./ui";

interface PaginationBarProps {
  totalItems: number;
  itemsPerPage: number;
  page: number;
  onPageChange: (page: number) => void;
  noun: string;
}

export default function PaginationBar({
  totalItems,
  itemsPerPage,
  page,
  onPageChange,
  noun,
}: PaginationBarProps) {
  const count = Number.isFinite(totalItems) ? Math.max(0, Math.floor(totalItems)) : 0;
  const size = Number.isFinite(itemsPerPage) ? Math.max(1, Math.floor(itemsPerPage)) : 1;
  const totalPages = Math.max(1, Math.ceil(count / size));
  const safePage = Math.max(1, Math.min(Number.isFinite(page) ? Math.floor(page) : 1, totalPages));
  const startIndex = (safePage - 1) * size;
  const start = Math.max(1, Math.min(safePage - 1, totalPages - 3));
  const pages = [...new Set([1, ...Array.from({ length: Math.min(3, totalPages) }, (_, index) => start + index), totalPages])].sort((a, b) => a - b);

  if (totalPages <= 1) return null;

  return (
    <div className="flex min-w-0 flex-col items-center justify-between gap-3 pt-1 sm:flex-row sm:flex-wrap">
      <p className="text-sm text-slate-500 dark:text-slate-400">
        Menampilkan{" "}
        <span className="font-semibold text-slate-900 dark:text-white">
          {startIndex + 1}–{Math.min(startIndex + size, count)}
        </span>{" "}
        dari <span className="font-semibold text-slate-900 dark:text-white">{count}</span> {noun}
      </p>
      <nav aria-label="Paginasi" className="flex max-w-full flex-wrap items-center justify-center gap-1">
        <button
          type="button"
          disabled={safePage === 1}
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
          aria-label="Halaman sebelumnya"
          className={buttonClass("secondary", "sm")}
        >
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        {pages.map((n, index) => (
          <span key={n} className="inline-flex items-center gap-1">
          {index > 0 && n - pages[index - 1] > 1 && <span className="px-1 text-slate-500" aria-hidden="true">…</span>}
          <button
            type="button"
            onClick={() => onPageChange(n)}
            aria-label={`Halaman ${n}`}
            aria-current={n === safePage ? "page" : undefined}
            className={buttonClass(n === safePage ? "primary" : "secondary", "sm")}
          >
            {n}
          </button>
          </span>
        ))}
        <button
          type="button"
          disabled={safePage === totalPages}
          onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
          aria-label="Halaman berikutnya"
          className={buttonClass("secondary", "sm")}
        >
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </nav>
    </div>
  );
}
