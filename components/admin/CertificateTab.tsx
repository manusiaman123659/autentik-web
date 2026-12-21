"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Award,
  ExternalLink,
  FileText,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import type { CompanyCertificateRow } from "@/lib/admin-data";
import {
  TableShell,
  Th,
  Td,
  inputClass,
  buttonClass,
} from "@/components/admin/ui";
import { AdminFileDropzone } from "@/components/admin/ui/AdminFileDropzone";
import {
  AdminField,
  AdminFormModal,
  AdminInput,
  AdminSelect,
  AdminSwitch,
} from "@/components/admin/ui/AdminFormPrimitives";
import {
  saveCompanyCertificate,
  deleteCompanyCertificate,
  toggleCompanyCertificate,
} from "@/lib/actions/relasi";
import {
  certificateCategories,
  CERTIFICATE_CATEGORY_LABELS,
  CERTIFICATE_BRAND_OPTIONS,
} from "@/lib/validations/relasiSchema";
import { useToast } from "@/components/admin/Toast";
import ConfirmDialog from "@/components/admin/ConfirmDialog";
import { VisibleToggle, SortCell } from "@/components/admin/RelasiBits";
import PaginationBar from "@/components/admin/PaginationBar";
import type { CertificateCategoryKey } from "@/lib/data/certificates";

const ITEMS_PER_PAGE = 10;

interface FormState {
  id: string;
  category: CertificateCategoryKey;
  title: string;
  certificateNumber: string;
  badge: string;
  fileUrl: string;
  brandSlug: string;
  isVisible: boolean;
  sortOrder: number;
}

const emptyForm: FormState = {
  id: "",
  category: "tkdn",
  title: "",
  certificateNumber: "",
  badge: "",
  fileUrl: "",
  brandSlug: "",
  isVisible: true,
  sortOrder: 0,
};

function normalizeCategory(value?: string | null): CertificateCategoryKey {
  if (value && (certificateCategories as readonly string[]).includes(value)) {
    return value as CertificateCategoryKey;
  }
  return "tkdn";
}

function toFormState(row: CompanyCertificateRow): FormState {
  return {
    id: row.id,
    category: normalizeCategory(row.category),
    title: row.title,
    certificateNumber: row.certificate_number || "",
    badge: row.badge || "",
    fileUrl: row.file_url || "",
    brandSlug: row.brand_slug || "",
    isVisible: row.is_visible,
    sortOrder: row.sort_order,
  };
}

export default function CertificateTab({
  certificates,
}: {
  certificates: CompanyCertificateRow[];
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [page, setPage] = useState(1);
  const [categoryFilter, setCategoryFilter] = useState<
    "all" | CertificateCategoryKey
  >("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [form, setForm] = useState<FormState | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pendingDelete, setPendingDelete] =
    useState<CompanyCertificateRow | null>(null);

  const categoryCounts = useMemo(() => {
    const counts: Record<"all" | CertificateCategoryKey, number> = {
      all: certificates.length,
      trademark: 0,
      tkdn: 0,
      postel: 0,
      iso9001: 0,
    };
    for (const row of certificates) {
      counts[normalizeCategory(row.category)] += 1;
    }
    return counts;
  }, [certificates]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return certificates.filter((row) => {
      if (
        categoryFilter !== "all" &&
        normalizeCategory(row.category) !== categoryFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        row.title.toLowerCase().includes(q) ||
        (row.certificate_number ?? "").toLowerCase().includes(q) ||
        (row.badge ?? "").toLowerCase().includes(q) ||
        (row.brand_slug ?? "").toLowerCase().includes(q)
      );
    });
  }, [certificates, categoryFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const startIndex = (safePage - 1) * ITEMS_PER_PAGE;
  const pageItems = filtered.slice(startIndex, startIndex + ITEMS_PER_PAGE);

  const isEdit = Boolean(form?.id);

  const setField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const closeModal = () => {
    if (busy || uploading) return;
    setForm(null);
    setErrors({});
  };

  const handleSubmit = async () => {
    if (!form || busy || uploading) return;
    setBusy(true);
    setErrors({});
    try {
      const result = await saveCompanyCertificate(form);
      if (!result.success) {
        setErrors(result.errors ?? {});
        toast("error", result.message);
        return;
      }
      toast("success", result.message);
      setForm(null);
      router.refresh();
    } catch {
      toast("error", "Gagal menyimpan sertifikat. Coba lagi.");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!pendingDelete || busy) return;
    setBusy(true);
    try {
      const result = await deleteCompanyCertificate(pendingDelete.id);
      toast(result.success ? "success" : "error", result.message);
      setPendingDelete(null);
      if (result.success) router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleToggle = async (row: CompanyCertificateRow) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await toggleCompanyCertificate(row.id, !row.is_visible);
      toast(result.success ? "success" : "error", result.message);
      if (result.success) router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const commitSort = async (row: CompanyCertificateRow, nextSort: number) => {
    if (nextSort === row.sort_order || busy) return;
    setBusy(true);
    try {
      const result = await saveCompanyCertificate({
        ...toFormState(row),
        sortOrder: nextSort,
      });
      toast(result.success ? "success" : "error", result.message);
      if (result.success) router.refresh();
    } finally {
      setBusy(false);
    }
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
            placeholder="Cari judul, nomor, atau merek..."
            aria-label="Cari sertifikat"
            className={`${inputClass} pl-9`}
          />
        </div>
        <button
          type="button"
          onClick={() => {
            setForm({ ...emptyForm });
            setErrors({});
          }}
          className={buttonClass()}
        >
          <Plus size={15} />
          Tambah Sertifikat
        </button>
      </div>

      {/* Category Filter Pills */}
      <div
        className="flex flex-wrap items-center gap-2"
        role="tablist"
        aria-label="Filter kategori sertifikat"
      >
        {(
          [
            { key: "all", label: "Semua" },
            ...certificateCategories.map((cat) => ({
              key: cat,
              label: CERTIFICATE_CATEGORY_LABELS[cat],
            })),
          ] as { key: "all" | CertificateCategoryKey; label: string }[]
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

      {/* Create / Edit Modal */}
      <AdminFormModal
        open={Boolean(form)}
        title={isEdit ? "Edit Sertifikat" : "Tambah Sertifikat"}
        description="Kelola dokumen PDF sertifikat resmi yang tampil di Beranda dan halaman Profil Perusahaan."
        onClose={closeModal}
        onSubmit={handleSubmit}
        submitLabel={isEdit ? "Simpan Perubahan" : "Tambah Sertifikat"}
        busy={busy || uploading}
      >
        {form && (
          <fieldset disabled={busy} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <AdminField
                id="cert-title"
                label="Judul Sertifikat"
                required
                error={errors.title}
              >
                <AdminInput
                  id="cert-title"
                  value={form.title}
                  onChange={(e) => setField("title", e.target.value)}
                  placeholder="Data Logger TALPHA TC-01"
                />
              </AdminField>

              <AdminField
                id="cert-category"
                label="Kategori"
                required
                error={errors.category}
              >
                <AdminSelect
                  id="cert-category"
                  value={form.category}
                  onChange={(e) =>
                    setField(
                      "category",
                      e.target.value as CertificateCategoryKey,
                    )
                  }
                >
                  {certificateCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {CERTIFICATE_CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </AdminSelect>
              </AdminField>

              <AdminField
                id="cert-number"
                label="Nomor Sertifikat / Keterangan"
              >
                <AdminInput
                  id="cert-number"
                  value={form.certificateNumber}
                  onChange={(e) =>
                    setField("certificateNumber", e.target.value)
                  }
                  placeholder="No. 109/SJ-IND.8/TKDN/IK/07/2026"
                />
              </AdminField>

              <AdminField id="cert-badge" label="Badge Ringkas (opsional)">
                <AdminInput
                  id="cert-badge"
                  value={form.badge}
                  onChange={(e) => setField("badge", e.target.value)}
                  placeholder="TKDN 41,08% / Kelas 9 / IP65"
                />
              </AdminField>

              <AdminField id="cert-brand" label="Tautkan ke Merek (opsional)">
                <AdminSelect
                  id="cert-brand"
                  value={form.brandSlug}
                  onChange={(e) => setField("brandSlug", e.target.value)}
                >
                  {CERTIFICATE_BRAND_OPTIONS.map((opt) => (
                    <option key={opt.value || "none"} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </AdminSelect>
              </AdminField>

              <AdminField id="cert-sort" label="Urutan Tampilan">
                <AdminInput
                  id="cert-sort"
                  type="number"
                  min={0}
                  max={9999}
                  value={form.sortOrder}
                  onChange={(e) =>
                    setField("sortOrder", Number(e.target.value) || 0)
                  }
                />
              </AdminField>
            </div>

            <AdminFileDropzone
              id="cert-file"
              label="File PDF Sertifikat"
              required
              kind="pdf"
              pathPrefix="certificates"
              maxSizeMB={50}
              value={form.fileUrl}
              disabled={busy}
              allowUrlFallback
              error={errors.fileUrl}
              onUploadingChange={setUploading}
              onChange={(url) => setField("fileUrl", url)}
            />

            <AdminSwitch
              checked={form.isVisible}
              onChange={(checked) => setField("isVisible", checked)}
              label="Tampil di publik"
              description="Jika nonaktif, sertifikat hanya terlihat di panel admin."
              disabled={busy}
            />
          </fieldset>
        )}
      </AdminFormModal>

      {/* Certificate Table */}
      {certificates.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-14 text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-400 mb-4">
            <Award size={24} />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white mb-1">
            Belum ada sertifikat di database
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
            Jalankan migrasi SQL terbaru atau tambahkan sertifikat PDF baru di
            sini.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-10 text-center">
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">
            Tidak ada sertifikat yang cocok dengan filter atau pencarian saat
            ini.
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
              <Th>Sertifikat</Th>
              <Th>Kategori</Th>
              <Th>Merek</Th>
              <Th>Tampil</Th>
              <Th>Urutan</Th>
              <Th className="text-right">Aksi</Th>
            </tr>
          </thead>
          <tbody>
            {pageItems.map((row) => (
              <tr
                key={row.id}
                className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
              >
                <Td>
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0EA5A0]/10 text-[#0EA5A0]">
                      <FileText size={16} aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {row.title}
                        </span>
                        {row.badge && (
                          <span className="rounded-full bg-[#0EA5A0]/15 px-2 py-0.5 text-[10px] font-bold text-[#0C8C87] dark:text-teal-300">
                            {row.badge}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>{row.certificate_number || "—"}</span>
                        {row.file_url && (
                          <a
                            href={row.file_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#0EA5A0] hover:underline"
                          >
                            PDF <ExternalLink size={11} />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                </Td>
                <Td>
                  <span className="inline-flex items-center rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    {
                      CERTIFICATE_CATEGORY_LABELS[
                        normalizeCategory(row.category)
                      ]
                    }
                  </span>
                </Td>
                <Td>
                  <span className="text-xs font-medium uppercase text-slate-500 dark:text-slate-400">
                    {row.brand_slug || "—"}
                  </span>
                </Td>
                <Td>
                  <VisibleToggle
                    checked={row.is_visible}
                    disabled={busy}
                    onToggle={() => handleToggle(row)}
                  />
                </Td>
                <Td>
                  <SortCell
                    value={row.sort_order}
                    disabled={busy}
                    onCommit={(n) => commitSort(row, n)}
                  />
                </Td>
                <Td className="text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => {
                      setForm(toFormState(row));
                      setErrors({});
                    }}
                    className="inline-flex mr-3 text-xs font-semibold text-[#0EA5A0] hover:underline cursor-pointer"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDelete(row)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-800 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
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
        totalItems={filtered.length}
        itemsPerPage={ITEMS_PER_PAGE}
        page={safePage}
        onPageChange={setPage}
        noun="sertifikat"
      />

      {pendingDelete && (
        <ConfirmDialog
          title={`Hapus "${pendingDelete.title}"?`}
          description="Sertifikat ini akan dihapus permanen dari daftar sertifikat publik."
          onConfirm={handleDelete}
          onCancel={() => setPendingDelete(null)}
          busy={busy}
        />
      )}
    </div>
  );
}
