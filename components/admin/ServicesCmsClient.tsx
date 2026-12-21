"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  HelpCircle,
  Layers,
  ListOrdered,
  Loader2,
  Pencil,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";
import { buttonClass } from "@/components/admin/ui";
import { AdminFileDropzone } from "@/components/admin/ui/AdminFileDropzone";
import {
  AdminField,
  AdminFormModal,
  AdminInput,
  AdminLocaleTabs,
  AdminRepeaterList,
  AdminSwitch,
  AdminTextarea,
  type AdminLocaleCode,
} from "@/components/admin/ui/AdminFormPrimitives";
import ConfirmDialog from "@/components/admin/ConfirmDialog";
import { useToast } from "@/components/admin/Toast";
import {
  SERVICE_ICON_MAP,
  SERVICE_ICON_LABELS,
} from "@/components/services/serviceIcons";
import {
  SERVICE_ICON_NAMES,
  type LocalizedList,
  type LocalizedText,
  type ServiceFaqData,
  type ServiceHighlightData,
  type ServiceIconName,
  type ServiceItemData,
  type ServicesCmsBundle,
  type ServiceWorkflowData,
} from "@/lib/data/services-cms";
import {
  deleteServiceFaq,
  deleteServiceHighlight,
  deleteServiceItem,
  deleteServiceWorkflow,
  reorderServiceFaqs,
  reorderServiceHighlights,
  reorderServiceItems,
  reorderServiceWorkflows,
  saveServiceFaq,
  saveServiceHighlight,
  saveServiceItem,
  saveServicePageSettings,
  saveServiceWorkflow,
  toggleServiceFaq,
  toggleServiceHighlight,
  toggleServiceItem,
  toggleServiceWorkflow,
} from "@/lib/actions/services";
import { cn } from "@/lib/utils";

type TabKey = "hero" | "services" | "workflows" | "faqs";

const EMPTY_TEXT: LocalizedText = { id: "", en: "", "zh-CN": "" };

function emptyLocalesOf(text: LocalizedText): AdminLocaleCode[] {
  const out: AdminLocaleCode[] = [];
  if (!text.id.trim()) out.push("id");
  if (!text.en.trim()) out.push("en");
  if (!text["zh-CN"].trim()) out.push("zh-CN");
  return out;
}

function IconPicker({
  value,
  onChange,
}: {
  value: ServiceIconName;
  onChange: (icon: ServiceIconName) => void;
}) {
  return (
    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
      {SERVICE_ICON_NAMES.map((name) => {
        const Icon = SERVICE_ICON_MAP[name];
        const active = value === name;
        return (
          <button
            key={name}
            type="button"
            onClick={() => onChange(name)}
            className={cn(
              "flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs font-medium transition-colors cursor-pointer",
              active
                ? "border-teal-600 bg-teal-500/10 text-teal-800 dark:border-teal-400 dark:text-teal-300"
                : "border-slate-200 bg-white text-slate-600 hover:border-teal-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300",
            )}
          >
            <Icon size={16} className="shrink-0 text-teal-600 dark:text-teal-400" aria-hidden="true" />
            <span className="truncate">{SERVICE_ICON_LABELS[name]}</span>
          </button>
        );
      })}
    </div>
  );
}

function StatusPill({
  active,
  disabled,
  onToggle,
}: {
  active: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onToggle}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50",
        active
          ? "bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-300"
          : "bg-slate-200/80 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400",
      )}
    >
      <span
        className={cn(
          "h-1.5 w-1.5 rounded-full",
          active ? "bg-emerald-500" : "bg-slate-400",
        )}
      />
      {active ? "Aktif" : "Nonaktif"}
    </button>
  );
}

export default function ServicesCmsClient({
  initial,
  migrationPending,
}: {
  initial: ServicesCmsBundle;
  migrationPending: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [tab, setTab] = useState<TabKey>("hero");
  const [busy, setBusy] = useState(false);

  // ---- Tab 1: Hero Settings ----
  const [heroLocale, setHeroLocale] = useState<AdminLocaleCode>("id");
  const [heroTitle, setHeroTitle] = useState<LocalizedText>(initial.settings.hero_title);
  const [heroDescription, setHeroDescription] = useState<LocalizedText>(initial.settings.hero_description);
  const [primaryCta, setPrimaryCta] = useState<LocalizedText>(initial.settings.primary_cta_label);
  const [secondaryCta, setSecondaryCta] = useState<LocalizedText>(initial.settings.secondary_cta_label);

  // ---- Highlight Modal ----
  const [hlModal, setHlModal] = useState<{
    id: string;
    icon: ServiceIconName;
    title: LocalizedText;
    description: LocalizedText;
    sortOrder: number;
    isActive: boolean;
  } | null>(null);
  const [hlLocale, setHlLocale] = useState<AdminLocaleCode>("id");

  // ---- Service Modal ----
  const [svcModal, setSvcModal] = useState<{
    id: string;
    slug: string;
    icon: ServiceIconName;
    imageUrl: string;
    title: LocalizedText;
    description: LocalizedText;
    features: LocalizedList;
    ctaLabel: LocalizedText;
    sortOrder: number;
    isActive: boolean;
  } | null>(null);
  const [svcLocale, setSvcLocale] = useState<AdminLocaleCode>("id");
  const [svcUploading, setSvcUploading] = useState(false);

  // ---- Workflow Modal ----
  const [wfModal, setWfModal] = useState<{
    id: string;
    stepNumber: string;
    title: LocalizedText;
    description: LocalizedText;
    sortOrder: number;
    isActive: boolean;
  } | null>(null);
  const [wfLocale, setWfLocale] = useState<AdminLocaleCode>("id");

  // ---- FAQ Modal ----
  const [faqModal, setFaqModal] = useState<{
    id: string;
    question: LocalizedText;
    answer: LocalizedText;
    sortOrder: number;
    isActive: boolean;
  } | null>(null);
  const [faqLocale, setFaqLocale] = useState<AdminLocaleCode>("id");

  // ---- Delete confirmation ----
  const [pendingDelete, setPendingDelete] = useState<{
    kind: "highlight" | "service" | "workflow" | "faq";
    id: string;
    label: string;
  } | null>(null);

  const runAction = async (fn: () => Promise<{ success: boolean; message: string }>) => {
    if (busy) return false;
    setBusy(true);
    try {
      const res = await fn();
      toast(res.success ? "success" : "error", res.message);
      if (res.success) router.refresh();
      return res.success;
    } catch {
      toast("error", "Terjadi kesalahan saat memproses permintaan.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const moveAndSave = async <T extends { id: string }>(
    list: T[],
    index: number,
    direction: -1 | 1,
    saver: (orderedIds: string[]) => Promise<{ success: boolean; message: string }>,
  ) => {
    const target = index + direction;
    if (target < 0 || target >= list.length) return;
    const next = [...list];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    await runAction(() => saver(next.map((i) => i.id)));
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    const { kind, id } = pendingDelete;
    const ok = await runAction(() => {
      if (kind === "highlight") return deleteServiceHighlight(id);
      if (kind === "service") return deleteServiceItem(id);
      if (kind === "workflow") return deleteServiceWorkflow(id);
      return deleteServiceFaq(id);
    });
    if (ok) setPendingDelete(null);
  };

  const TABS: { key: TabKey; label: string; count?: number; icon: typeof Sparkles }[] = [
    { key: "hero", label: "Hero & Keunggulan", count: initial.highlights.length, icon: Sparkles },
    { key: "services", label: "Daftar Layanan", count: initial.services.length, icon: Layers },
    { key: "workflows", label: "Alur Pelaksanaan", count: initial.workflows.length, icon: ListOrdered },
    { key: "faqs", label: "FAQ Layanan", count: initial.faqs.length, icon: HelpCircle },
  ];

  return (
    <div className="space-y-6">
      {migrationPending && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <div>
            <p className="font-semibold">Tabel Layanan belum tersedia di Supabase.</p>
            <p className="mt-1 text-xs leading-relaxed">
              Jalankan file migrasi{" "}
              <code className="rounded bg-amber-200/70 px-1.5 py-0.5 font-mono dark:bg-amber-900/60">
                supabase/migrations/20261221141500_services_cms.sql
              </code>{" "}
              di Supabase SQL Editor untuk mengaktifkan penyimpanan dinamis dan seed awal. Selama migrasi belum dijalankan, halaman publik{" "}
              <code>/services</code> tetap aman menggunakan data bawaan.
            </p>
          </div>
        </div>
      )}

      {/* 4 Tabs Navigation */}
      <div
        role="tablist"
        aria-label="Bagian konten halaman Layanan"
        className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3 dark:border-slate-800"
      >
        {TABS.map(({ key, label, count, icon: TabIcon }) => {
          const active = tab === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(key)}
              className={cn(
                "inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors cursor-pointer",
                active
                  ? "bg-teal-600 text-white shadow-xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white",
              )}
            >
              <TabIcon size={15} aria-hidden="true" />
              <span>{label}</span>
              {typeof count === "number" && (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[11px] font-bold leading-none",
                    active
                      ? "bg-white/20 text-white"
                      : "bg-white text-slate-600 dark:bg-slate-900 dark:text-slate-300",
                  )}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ==================================================================== */}
      {/* TAB 1: HERO & KEUNGGULAN                                             */}
      {/* ==================================================================== */}
      {tab === "hero" && (
        <div className="space-y-6">
          {/* Hero Settings Card */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Pengaturan Hero Halaman Layanan
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Judul utama, deskripsi singkat, dan label tombol CTA di bagian atas halaman /services.
                </p>
              </div>
              <AdminLocaleTabs
                value={heroLocale}
                onChange={setHeroLocale}
                emptyLocales={emptyLocalesOf(heroDescription)}
              />
            </div>

            <div className="space-y-4">
              <AdminField id="hero-title" label="Judul Utama Hero" required={heroLocale === "id"}>
                <AdminInput
                  id="hero-title"
                  value={heroTitle[heroLocale]}
                  onChange={(e) =>
                    setHeroTitle((prev) => ({ ...prev, [heroLocale]: e.target.value }))
                  }
                  placeholder="Smart Technology is Yours"
                />
              </AdminField>

              <AdminField
                id="hero-desc"
                label="Deskripsi Hero"
                required={heroLocale === "id"}
              >
                <AdminTextarea
                  id="hero-desc"
                  rows={3}
                  value={heroDescription[heroLocale]}
                  onChange={(e) =>
                    setHeroDescription((prev) => ({ ...prev, [heroLocale]: e.target.value }))
                  }
                />
              </AdminField>

              <div className="grid sm:grid-cols-2 gap-4">
                <AdminField
                  id="hero-primary-cta"
                  label="Label Tombol Utama (CTA Kiri)"
                  required={heroLocale === "id"}
                >
                  <AdminInput
                    id="hero-primary-cta"
                    value={primaryCta[heroLocale]}
                    onChange={(e) =>
                      setPrimaryCta((prev) => ({ ...prev, [heroLocale]: e.target.value }))
                    }
                    placeholder="Hubungi Tim Layanan"
                  />
                </AdminField>
                <AdminField
                  id="hero-secondary-cta"
                  label="Label Tombol Sekunder (CTA Kanan)"
                  required={heroLocale === "id"}
                >
                  <AdminInput
                    id="hero-secondary-cta"
                    value={secondaryCta[heroLocale]}
                    onChange={(e) =>
                      setSecondaryCta((prev) => ({ ...prev, [heroLocale]: e.target.value }))
                    }
                    placeholder="Lihat Katalog Layanan"
                  />
                </AdminField>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runAction(() =>
                    saveServicePageSettings({
                      heroTitle,
                      heroDescription,
                      primaryCtaLabel: primaryCta,
                      secondaryCtaLabel: secondaryCta,
                    }),
                  )
                }
                className={buttonClass()}
              >
                {busy ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                Simpan Pengaturan Hero
              </button>
            </div>
          </section>

          {/* Service Highlights List */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Kartu Keunggulan Layanan ({initial.highlights.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Ditampilkan di sisi kanan bagian Hero (disarankan 4 kartu).
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setHlLocale("id");
                  setHlModal({
                    id: "",
                    icon: "ShieldCheck",
                    title: { ...EMPTY_TEXT },
                    description: { ...EMPTY_TEXT },
                    sortOrder: initial.highlights.length,
                    isActive: true,
                  });
                }}
                className={buttonClass()}
              >
                <Plus size={15} />
                Tambah Kartu Keunggulan
              </button>
            </div>

            {initial.highlights.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
                Belum ada kartu keunggulan tersimpan.
              </p>
            ) : (
              <div className="grid sm:grid-cols-2 gap-3">
                {initial.highlights.map((item: ServiceHighlightData, idx: number) => {
                  const Icon = SERVICE_ICON_MAP[item.icon];
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40"
                    >
                      <div className="flex items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-500/10 text-teal-600 dark:text-teal-400">
                          <Icon size={20} aria-hidden="true" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                            {item.title.id || "(Tanpa judul)"}
                          </h3>
                          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                            {item.description.id}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-3 dark:border-slate-800">
                        <StatusPill
                          active={item.is_active}
                          disabled={busy}
                          onToggle={() =>
                            void runAction(() =>
                              toggleServiceHighlight(item.id, !item.is_active),
                            )
                          }
                        />
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busy || idx === 0}
                            aria-label="Naikkan urutan"
                            onClick={() =>
                              void moveAndSave(
                                initial.highlights,
                                idx,
                                -1,
                                reorderServiceHighlights,
                              )
                            }
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-teal-500 hover:text-teal-600 disabled:opacity-40 cursor-pointer dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            disabled={busy || idx === initial.highlights.length - 1}
                            aria-label="Turunkan urutan"
                            onClick={() =>
                              void moveAndSave(
                                initial.highlights,
                                idx,
                                1,
                                reorderServiceHighlights,
                              )
                            }
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-teal-500 hover:text-teal-600 disabled:opacity-40 cursor-pointer dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                          >
                            <ArrowDown size={13} />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setHlLocale("id");
                              setHlModal({
                                id: item.id,
                                icon: item.icon,
                                title: { ...item.title },
                                description: { ...item.description },
                                sortOrder: item.sort_order,
                                isActive: item.is_active,
                              });
                            }}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:border-teal-500 hover:text-teal-700 cursor-pointer dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                          >
                            <Pencil size={12} />
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            aria-label="Hapus kartu keunggulan"
                            onClick={() =>
                              setPendingDelete({
                                kind: "highlight",
                                id: item.id,
                                label: item.title.id || item.id,
                              })
                            }
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 2: DAFTAR LAYANAN                                                */}
      {/* ==================================================================== */}
      {tab === "services" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Katalog & Opsi Layanan ({initial.services.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Daftar layanan beserta poin Fitur Utama dan gambar pendukung opsional.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSvcLocale("id");
                setSvcModal({
                  id: "",
                  slug: "",
                  icon: "Cpu",
                  imageUrl: "",
                  title: { ...EMPTY_TEXT },
                  description: { ...EMPTY_TEXT },
                  features: { id: [""], en: [""], "zh-CN": [""] },
                  ctaLabel: {
                    id: "Konsultasikan Layanan Ini",
                    en: "Consult About This Service",
                    "zh-CN": "咨询此项服务",
                  },
                  sortOrder: initial.services.length,
                  isActive: true,
                });
              }}
              className={buttonClass()}
            >
              <Plus size={15} />
              Tambah Layanan
            </button>
          </div>

          {initial.services.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
              Belum ada layanan tersimpan.
            </p>
          ) : (
            <div className="space-y-3">
              {initial.services.map((svc: ServiceItemData, idx: number) => {
                const Icon = SERVICE_ICON_MAP[svc.icon];
                return (
                  <div
                    key={svc.id}
                    className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40"
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      {svc.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={svc.image_url}
                          alt={svc.title.id}
                          className="h-14 w-14 shrink-0 rounded-xl border border-slate-200 bg-white object-contain p-1 dark:border-slate-700 dark:bg-slate-900"
                        />
                      ) : (
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-teal-500/10 text-teal-600 dark:text-teal-400">
                          <Icon size={22} aria-hidden="true" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold tracking-wider text-teal-600 dark:text-teal-400">
                            {String(idx + 1).padStart(2, "0")}
                          </span>
                          <h3 className="font-bold text-slate-900 dark:text-white">
                            {svc.title.id}
                          </h3>
                          <span className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                            /{svc.slug}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                          {svc.description.id}
                        </p>
                        <p className="mt-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {svc.features.id.length} fitur utama (ID)
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <StatusPill
                        active={svc.is_active}
                        disabled={busy}
                        onToggle={() =>
                          void runAction(() => toggleServiceItem(svc.id, !svc.is_active))
                        }
                      />
                      <button
                        type="button"
                        disabled={busy || idx === 0}
                        aria-label="Naikkan urutan layanan"
                        onClick={() =>
                          void moveAndSave(initial.services, idx, -1, reorderServiceItems)
                        }
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-teal-500 hover:text-teal-600 disabled:opacity-40 cursor-pointer dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        disabled={busy || idx === initial.services.length - 1}
                        aria-label="Turunkan urutan layanan"
                        onClick={() =>
                          void moveAndSave(initial.services, idx, 1, reorderServiceItems)
                        }
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-teal-500 hover:text-teal-600 disabled:opacity-40 cursor-pointer dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                      >
                        <ArrowDown size={13} />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setSvcLocale("id");
                          setSvcModal({
                            id: svc.id,
                            slug: svc.slug,
                            icon: svc.icon,
                            imageUrl: svc.image_url ?? "",
                            title: { ...svc.title },
                            description: { ...svc.description },
                            features: {
                              id: [...svc.features.id],
                              en: [...svc.features.en],
                              "zh-CN": [...svc.features["zh-CN"]],
                            },
                            ctaLabel: { ...svc.cta_label },
                            sortOrder: svc.sort_order,
                            isActive: svc.is_active,
                          });
                        }}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:border-teal-500 hover:text-teal-700 cursor-pointer dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        <Pencil size={12} />
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        aria-label="Hapus layanan"
                        onClick={() =>
                          setPendingDelete({
                            kind: "service",
                            id: svc.id,
                            label: svc.title.id || svc.slug,
                          })
                        }
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ==================================================================== */}
      {/* TAB 3: ALUR PELAKSANAAN                                              */}
      {/* ==================================================================== */}
      {tab === "workflows" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Alur Pelaksanaan Layanan ({initial.workflows.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Penomoran 01, 02, 03, dst. otomatis sinkron saat urutan diubah.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setWfLocale("id");
                setWfModal({
                  id: "",
                  stepNumber: String(initial.workflows.length + 1).padStart(2, "0"),
                  title: { ...EMPTY_TEXT },
                  description: { ...EMPTY_TEXT },
                  sortOrder: initial.workflows.length,
                  isActive: true,
                });
              }}
              className={buttonClass()}
            >
              <Plus size={15} />
              Tambah Langkah
            </button>
          </div>

          {initial.workflows.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
              Belum ada langkah alur pelaksanaan tersimpan.
            </p>
          ) : (
            <div className="space-y-3">
              {initial.workflows.map((wf: ServiceWorkflowData, idx: number) => (
                <div
                  key={wf.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-500/10 text-sm font-extrabold text-teal-700 dark:text-teal-300">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <div className="min-w-0">
                      <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                        {wf.title.id}
                      </h3>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                        {wf.description.id}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <StatusPill
                      active={wf.is_active}
                      disabled={busy}
                      onToggle={() =>
                        void runAction(() => toggleServiceWorkflow(wf.id, !wf.is_active))
                      }
                    />
                    <button
                      type="button"
                      disabled={busy || idx === 0}
                      aria-label="Naikkan langkah"
                      onClick={() =>
                        void moveAndSave(initial.workflows, idx, -1, reorderServiceWorkflows)
                      }
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-teal-500 hover:text-teal-600 disabled:opacity-40 cursor-pointer dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      disabled={busy || idx === initial.workflows.length - 1}
                      aria-label="Turunkan langkah"
                      onClick={() =>
                        void moveAndSave(initial.workflows, idx, 1, reorderServiceWorkflows)
                      }
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-teal-500 hover:text-teal-600 disabled:opacity-40 cursor-pointer dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setWfLocale("id");
                        setWfModal({
                          id: wf.id,
                          stepNumber: wf.step_number,
                          title: { ...wf.title },
                          description: { ...wf.description },
                          sortOrder: wf.sort_order,
                          isActive: wf.is_active,
                        });
                      }}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:border-teal-500 hover:text-teal-700 cursor-pointer dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <Pencil size={12} />
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      aria-label="Hapus langkah"
                      onClick={() =>
                        setPendingDelete({
                          kind: "workflow",
                          id: wf.id,
                          label: wf.title.id || wf.id,
                        })
                      }
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ==================================================================== */}
      {/* TAB 4: FAQ LAYANAN                                                   */}
      {/* ==================================================================== */}
      {tab === "faqs" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                FAQ Layanan ({initial.faqs.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pertanyaan yang sering diajukan pengunjung pada bagian bawah halaman /services.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setFaqLocale("id");
                setFaqModal({
                  id: "",
                  question: { ...EMPTY_TEXT },
                  answer: { ...EMPTY_TEXT },
                  sortOrder: initial.faqs.length,
                  isActive: true,
                });
              }}
              className={buttonClass()}
            >
              <Plus size={15} />
              Tambah FAQ
            </button>
          </div>

          {initial.faqs.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
              Belum ada FAQ tersimpan.
            </p>
          ) : (
            <div className="space-y-3">
              {initial.faqs.map((faq: ServiceFaqData, idx: number) => (
                <div
                  key={faq.id}
                  className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40"
                >
                  <div className="min-w-0 flex-1">
                    <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                      {faq.question.id}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {faq.answer.id}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <StatusPill
                      active={faq.is_active}
                      disabled={busy}
                      onToggle={() =>
                        void runAction(() => toggleServiceFaq(faq.id, !faq.is_active))
                      }
                    />
                    <button
                      type="button"
                      disabled={busy || idx === 0}
                      aria-label="Naikkan FAQ"
                      onClick={() =>
                        void moveAndSave(initial.faqs, idx, -1, reorderServiceFaqs)
                      }
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-teal-500 hover:text-teal-600 disabled:opacity-40 cursor-pointer dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      disabled={busy || idx === initial.faqs.length - 1}
                      aria-label="Turunkan FAQ"
                      onClick={() =>
                        void moveAndSave(initial.faqs, idx, 1, reorderServiceFaqs)
                      }
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-teal-500 hover:text-teal-600 disabled:opacity-40 cursor-pointer dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setFaqLocale("id");
                        setFaqModal({
                          id: faq.id,
                          question: { ...faq.question },
                          answer: { ...faq.answer },
                          sortOrder: faq.sort_order,
                          isActive: faq.is_active,
                        });
                      }}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:border-teal-500 hover:text-teal-700 cursor-pointer dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <Pencil size={12} />
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      aria-label="Hapus FAQ"
                      onClick={() =>
                        setPendingDelete({
                          kind: "faq",
                          id: faq.id,
                          label: faq.question.id || faq.id,
                        })
                      }
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ==================================================================== */}
      {/* MODALS                                                               */}
      {/* ==================================================================== */}

      {/* Modal 1: Highlight */}
      <AdminFormModal
        open={Boolean(hlModal)}
        title={hlModal?.id ? "Edit Kartu Keunggulan" : "Tambah Kartu Keunggulan"}
        onClose={() => !busy && setHlModal(null)}
        busy={busy}
        submitLabel={hlModal?.id ? "Simpan Perubahan" : "Tambah Kartu"}
        onSubmit={() => {
          if (!hlModal) return;
          void runAction(() => saveServiceHighlight(hlModal)).then((ok) => {
            if (ok) setHlModal(null);
          });
        }}
      >
        {hlModal && (
          <div className="space-y-4">
            <AdminLocaleTabs
              value={hlLocale}
              onChange={setHlLocale}
              emptyLocales={emptyLocalesOf(hlModal.title)}
            />
            <AdminField label="Ikon Kartu">
              <IconPicker
                value={hlModal.icon}
                onChange={(icon) => setHlModal((p) => (p ? { ...p, icon } : p))}
              />
            </AdminField>
            <AdminField id="hl-title" label="Judul Kartu" required={hlLocale === "id"}>
              <AdminInput
                id="hl-title"
                value={hlModal.title[hlLocale]}
                onChange={(e) =>
                  setHlModal((p) =>
                    p ? { ...p, title: { ...p.title, [hlLocale]: e.target.value } } : p,
                  )
                }
                placeholder="Standar ISO 9001:2015"
              />
            </AdminField>
            <AdminField id="hl-desc" label="Deskripsi Singkat" required={hlLocale === "id"}>
              <AdminTextarea
                id="hl-desc"
                rows={3}
                value={hlModal.description[hlLocale]}
                onChange={(e) =>
                  setHlModal((p) =>
                    p
                      ? { ...p, description: { ...p.description, [hlLocale]: e.target.value } }
                      : p,
                  )
                }
              />
            </AdminField>
            <AdminSwitch
              checked={hlModal.isActive}
              onChange={(isActive) => setHlModal((p) => (p ? { ...p, isActive } : p))}
              label="Tampilkan di halaman publik"
            />
          </div>
        )}
      </AdminFormModal>

      {/* Modal 2: Service Item */}
      <AdminFormModal
        open={Boolean(svcModal)}
        title={svcModal?.id ? "Edit Layanan" : "Tambah Layanan Baru"}
        maxWidthClass="max-w-3xl"
        onClose={() => !busy && !svcUploading && setSvcModal(null)}
        busy={busy || svcUploading}
        submitLabel={svcModal?.id ? "Simpan Perubahan" : "Tambah Layanan"}
        onSubmit={() => {
          if (!svcModal) return;
          void runAction(() =>
            saveServiceItem({
              id: svcModal.id || undefined,
              slug: svcModal.slug || undefined,
              icon: svcModal.icon,
              imageUrl: svcModal.imageUrl || null,
              title: svcModal.title,
              description: svcModal.description,
              features: svcModal.features,
              ctaLabel: svcModal.ctaLabel,
              sortOrder: svcModal.sortOrder,
              isActive: svcModal.isActive,
            }),
          ).then((ok) => {
            if (ok) setSvcModal(null);
          });
        }}
      >
        {svcModal && (
          <div className="space-y-5">
            <AdminLocaleTabs
              value={svcLocale}
              onChange={setSvcLocale}
              emptyLocales={emptyLocalesOf(svcModal.title)}
            />

            <div className="grid sm:grid-cols-2 gap-4">
              <AdminField id="svc-title" label="Nama Layanan" required={svcLocale === "id"}>
                <AdminInput
                  id="svc-title"
                  value={svcModal.title[svcLocale]}
                  onChange={(e) =>
                    setSvcModal((p) =>
                      p ? { ...p, title: { ...p.title, [svcLocale]: e.target.value } } : p,
                    )
                  }
                  placeholder="Smart Environmental Monitoring (IoT)"
                />
              </AdminField>
              <AdminField
                id="svc-slug"
                label="Slug (opsional)"
                helperText="Otomatis dibuat dari judul jika dikosongkan."
              >
                <AdminInput
                  id="svc-slug"
                  value={svcModal.slug}
                  onChange={(e) =>
                    setSvcModal((p) => (p ? { ...p, slug: e.target.value } : p))
                  }
                  placeholder="smart-environmental-monitoring"
                />
              </AdminField>
            </div>

            <AdminField id="svc-desc" label="Deskripsi Layanan" required={svcLocale === "id"}>
              <AdminTextarea
                id="svc-desc"
                rows={3}
                value={svcModal.description[svcLocale]}
                onChange={(e) =>
                  setSvcModal((p) =>
                    p
                      ? { ...p, description: { ...p.description, [svcLocale]: e.target.value } }
                      : p,
                  )
                }
              />
            </AdminField>

            <AdminRepeaterList
              label={`Fitur Utama (${svcLocale.toUpperCase()})`}
              items={svcModal.features[svcLocale]}
              addLabel="Tambah Fitur Utama"
              placeholder="Contoh: Real-Time Online Monitoring"
              disabled={busy}
              onChange={(nextList) =>
                setSvcModal((p) =>
                  p
                    ? { ...p, features: { ...p.features, [svcLocale]: nextList } }
                    : p,
                )
              }
            />

            <AdminField id="svc-cta" label={`Label Tombol CTA (${svcLocale.toUpperCase()})`}>
              <AdminInput
                id="svc-cta"
                value={svcModal.ctaLabel[svcLocale]}
                onChange={(e) =>
                  setSvcModal((p) =>
                    p
                      ? { ...p, ctaLabel: { ...p.ctaLabel, [svcLocale]: e.target.value } }
                      : p,
                  )
                }
                placeholder="Konsultasikan Layanan Ini"
              />
            </AdminField>

            <AdminField label="Ikon Layanan">
              <IconPicker
                value={svcModal.icon}
                onChange={(icon) => setSvcModal((p) => (p ? { ...p, icon } : p))}
              />
            </AdminField>

            <AdminFileDropzone
              id="svc-image"
              label="Gambar Pendukung (opsional)"
              kind="image"
              pathPrefix="services"
              maxSizeMB={5}
              value={svcModal.imageUrl}
              allowUrlFallback
              disabled={busy}
              onUploadingChange={setSvcUploading}
              onChange={(url) =>
                setSvcModal((p) => (p ? { ...p, imageUrl: url } : p))
              }
            />

            <AdminSwitch
              checked={svcModal.isActive}
              onChange={(isActive) => setSvcModal((p) => (p ? { ...p, isActive } : p))}
              label="Aktif & tampil di halaman /services"
            />
          </div>
        )}
      </AdminFormModal>

      {/* Modal 3: Workflow */}
      <AdminFormModal
        open={Boolean(wfModal)}
        title={wfModal?.id ? "Edit Langkah Alur" : "Tambah Langkah Alur"}
        onClose={() => !busy && setWfModal(null)}
        busy={busy}
        submitLabel={wfModal?.id ? "Simpan Perubahan" : "Tambah Langkah"}
        onSubmit={() => {
          if (!wfModal) return;
          void runAction(() => saveServiceWorkflow(wfModal)).then((ok) => {
            if (ok) setWfModal(null);
          });
        }}
      >
        {wfModal && (
          <div className="space-y-4">
            <AdminLocaleTabs
              value={wfLocale}
              onChange={setWfLocale}
              emptyLocales={emptyLocalesOf(wfModal.title)}
            />
            <AdminField id="wf-title" label="Judul Langkah" required={wfLocale === "id"}>
              <AdminInput
                id="wf-title"
                value={wfModal.title[wfLocale]}
                onChange={(e) =>
                  setWfModal((p) =>
                    p ? { ...p, title: { ...p.title, [wfLocale]: e.target.value } } : p,
                  )
                }
                placeholder="Konsultasi & Survei Lokasi"
              />
            </AdminField>
            <AdminField id="wf-desc" label="Penjelasan Langkah" required={wfLocale === "id"}>
              <AdminTextarea
                id="wf-desc"
                rows={3}
                value={wfModal.description[wfLocale]}
                onChange={(e) =>
                  setWfModal((p) =>
                    p
                      ? { ...p, description: { ...p.description, [wfLocale]: e.target.value } }
                      : p,
                  )
                }
              />
            </AdminField>
            <AdminSwitch
              checked={wfModal.isActive}
              onChange={(isActive) => setWfModal((p) => (p ? { ...p, isActive } : p))}
              label="Tampilkan langkah di halaman publik"
            />
          </div>
        )}
      </AdminFormModal>

      {/* Modal 4: FAQ */}
      <AdminFormModal
        open={Boolean(faqModal)}
        title={faqModal?.id ? "Edit FAQ Layanan" : "Tambah FAQ Layanan"}
        onClose={() => !busy && setFaqModal(null)}
        busy={busy}
        submitLabel={faqModal?.id ? "Simpan Perubahan" : "Tambah FAQ"}
        onSubmit={() => {
          if (!faqModal) return;
          void runAction(() => saveServiceFaq(faqModal)).then((ok) => {
            if (ok) setFaqModal(null);
          });
        }}
      >
        {faqModal && (
          <div className="space-y-4">
            <AdminLocaleTabs
              value={faqLocale}
              onChange={setFaqLocale}
              emptyLocales={emptyLocalesOf(faqModal.question)}
            />
            <AdminField id="faq-q" label="Pertanyaan" required={faqLocale === "id"}>
              <AdminInput
                id="faq-q"
                value={faqModal.question[faqLocale]}
                onChange={(e) =>
                  setFaqModal((p) =>
                    p ? { ...p, question: { ...p.question, [faqLocale]: e.target.value } } : p,
                  )
                }
              />
            </AdminField>
            <AdminField id="faq-a" label="Jawaban" required={faqLocale === "id"}>
              <AdminTextarea
                id="faq-a"
                rows={4}
                value={faqModal.answer[faqLocale]}
                onChange={(e) =>
                  setFaqModal((p) =>
                    p ? { ...p, answer: { ...p.answer, [faqLocale]: e.target.value } } : p,
                  )
                }
              />
            </AdminField>
            <AdminSwitch
              checked={faqModal.isActive}
              onChange={(isActive) => setFaqModal((p) => (p ? { ...p, isActive } : p))}
              label="Tampilkan FAQ di halaman publik"
            />
          </div>
        )}
      </AdminFormModal>

      {pendingDelete && (
        <ConfirmDialog
          title={`Hapus "${pendingDelete.label}"?`}
          description="Item ini akan dihapus permanen dari halaman Layanan publik."
          onConfirm={handleConfirmDelete}
          onCancel={() => setPendingDelete(null)}
          busy={busy}
        />
      )}
    </div>
  );
}
