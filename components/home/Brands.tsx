"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { useTranslations } from "next-intl";
import Image from "next/image";
import Link from "@/i18n/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  Building2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Factory,
  FileText,
  FlaskConical,
  GraduationCap,
  HeartPulse,
  Hospital,
  Landmark,
  ShieldCheck,
  X,
} from "lucide-react";
import { useTheme } from "@/components/ThemeProvider";
import {
  BRAND_CERTIFICATES,
  CERTIFICATE_DOCUMENTS,
  type BrandCertificateInfo,
  type CertificateCategoryKey,
  type CertificateDocument,
} from "@/lib/data/certificates";
import type { PublicBrandItem, PublicCertificateItem } from "@/lib/public-data";
import type { PublicPortfolio } from "@/lib/portfolio-types";
import type { GroupCompany, Partner, PartnerCategory } from "@/types";

type ActiveTab = "brands" | "groups" | "partners";

const MARQUEE_THRESHOLD = 5;
const TEXT_PARTNER_PREVIEW_LIMIT = 12;

const CERTIFICATE_KEYS: readonly CertificateCategoryKey[] = [
  "trademark",
  "tkdn",
  "iso9001",
  "postel",
] as const;

function findBrandCertificate(brand: PublicBrandItem): BrandCertificateInfo | null {
  const byId = BRAND_CERTIFICATES[brand.id.trim().toLowerCase()];
  if (byId) return byId;
  return BRAND_CERTIFICATES[brand.name.trim().toLowerCase()] ?? null;
}

const PARTNER_CATEGORIES: {
  key: PartnerCategory;
  icon: typeof GraduationCap;
}[] = [
  { key: "education", icon: GraduationCap },
  { key: "industry", icon: Factory },
  { key: "government", icon: Landmark },
  { key: "healthcare", icon: Hospital },
];

function getPartnerIcon(name: string, category: PartnerCategory) {
  if (/\b(rs|rsud|rsu|rsup|rsia)\b|rumah\s+sakit|hospital/i.test(name)) {
    return Hospital;
  }
  if (/(puskesmas|klinik|balai\s+kesehatan)/i.test(name)) {
    return HeartPulse;
  }
  if (/\b(bpom|bbpom|pom|labkesda|labkes|labling)\b|laboratorium|balai\s+besar|balai\s+pengujian/i.test(name)) {
    return FlaskConical;
  }
  if (/\b(dinkes|dlh|bbws|pdam|dkk|sppg)\b|dinas|kementerian|pemkab|pemkot|pemerintah|gudang\s+farmasi/i.test(name)) {
    return Landmark;
  }
  if (/\b(pt|cv|tbk|corp)\b|indonesia/i.test(name)) {
    return Building2;
  }
  if (category === "healthcare") return HeartPulse;
  if (category === "government") return Landmark;
  if (category === "industry") return Building2;
  return GraduationCap;
}

function resolveAdminBrandLogo(brand: PublicBrandItem, theme: string): string {
  return theme === "dark"
    ? brand.logoSrcDark || brand.logoSrc
    : brand.logoSrc || brand.logoSrcDark || "";
}

function findBrandTrademark(
  brand: PublicBrandItem,
  trademarks: PublicPortfolio[],
): PublicPortfolio | null {
  const needle = brand.name.trim().toLowerCase();
  const idNeedle = brand.id.trim().toLowerCase();
  return (
    trademarks.find((entry) => {
      const haystack = `${entry.title} ${entry.summary} ${entry.description}`.toLowerCase();
      return haystack.includes(needle) || haystack.includes(idNeedle);
    }) ?? null
  );
}

export default function Brands({
  items,
  groups = [],
  partners = [],
  certificates,
  trademarks = [],
}: {
  items: PublicBrandItem[];
  groups?: GroupCompany[];
  partners?: Partner[];
  certificates?: PublicCertificateItem[];
  trademarks?: PublicPortfolio[];
}) {
  const t = useTranslations("home.brands");
  const { theme } = useTheme();

  const [activeTab, setActiveTab] = useState<ActiveTab>("brands");
  const [activePartnerCategory, setActivePartnerCategory] =
    useState<PartnerCategory>("education");
  const [isPartnerExpanded, setIsPartnerExpanded] = useState(false);
  const [selectedBrand, setSelectedBrand] = useState<PublicBrandItem | null>(null);
  const [selectedCertCategory, setSelectedCertCategory] =
    useState<CertificateCategoryKey | null>(null);
  const [selectedCertDocId, setSelectedCertDocId] = useState<string | null>(null);
  const [failedLogos, setFailedLogos] = useState<Record<string, boolean>>({});

  const certificatesByCategory = useMemo(() => {
    if (!certificates || certificates.length === 0) {
      return CERTIFICATE_DOCUMENTS;
    }
    const grouped: Record<CertificateCategoryKey, CertificateDocument[]> = {
      trademark: [],
      tkdn: [],
      iso9001: [],
      postel: [],
    };
    for (const cert of certificates) {
      grouped[cert.category]?.push(cert);
    }
    return grouped;
  }, [certificates]);

  const openCertCategory = (category: CertificateCategoryKey) => {
    setSelectedCertCategory(category);
    setSelectedCertDocId(certificatesByCategory[category][0]?.id ?? null);
  };

  const closeCertCategory = () => {
    setSelectedCertCategory(null);
    setSelectedCertDocId(null);
  };

  const partnersByCategory = useMemo(() => {
    const grouped: Record<PartnerCategory, Partner[]> = {
      education: [],
      industry: [],
      government: [],
      healthcare: [],
    };
    for (const partner of partners) {
      const cat = partner.category ?? "industry";
      grouped[cat].push(partner);
    }
    return grouped;
  }, [partners]);

  // Escape key closes active popup modal
  const hasOpenModal = Boolean(selectedBrand || selectedCertCategory);
  useEffect(() => {
    if (!hasOpenModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedBrand(null);
        closeCertCategory();
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [hasOpenModal]);

  const selectedTrademark = useMemo(
    () => (selectedBrand ? findBrandTrademark(selectedBrand, trademarks) : null),
    [selectedBrand, trademarks],
  );
  const selectedDynamicBrandCert = useMemo(() => {
    if (!selectedBrand || !certificates || certificates.length === 0) return null;
    const idNeedle = selectedBrand.id.trim().toLowerCase();
    const nameNeedle = selectedBrand.name.trim().toLowerCase();
    return (
      certificates.find(
        (c) =>
          c.category === "trademark" &&
          c.brandSlug &&
          (c.brandSlug.trim().toLowerCase() === idNeedle ||
            c.brandSlug.trim().toLowerCase() === nameNeedle),
      ) ?? null
    );
  }, [selectedBrand, certificates]);
  const selectedLocalCert = useMemo(
    () => (selectedBrand ? findBrandCertificate(selectedBrand) : null),
    [selectedBrand],
  );
  const certificatePdfUrl =
    selectedDynamicBrandCert?.pdfUrl ?? selectedLocalCert?.pdfUrl ?? null;
  const certificateImageUrl = selectedTrademark?.image_url ?? null;

  const activePartnerList = partnersByCategory[activePartnerCategory] ?? [];
  const logoPartnerCount = activePartnerList.filter(
    (partner) => Boolean(partner.logoUrl?.trim()),
  ).length;
  const isLogoDrivenCategory = logoPartnerCount > 0;
  const visibleTextPartners = isPartnerExpanded
    ? activePartnerList
    : activePartnerList.slice(0, TEXT_PARTNER_PREVIEW_LIMIT);
  const useGroupMarquee = groups.length > MARQUEE_THRESHOLD;
  const usePartnerMarquee = isLogoDrivenCategory && activePartnerList.length > MARQUEE_THRESHOLD;
  const groupMarqueeStyle = {
    "--marquee-duration": `${Math.max(20, Math.round(groups.length * 3.8))}s`,
  } as CSSProperties;
  const partnerMarqueeStyle = {
    "--marquee-duration": `${Math.max(20, Math.round(activePartnerList.length * 3.8))}s`,
  } as CSSProperties;

  return (
    <section
      id="brands"
      className="py-10 sm:py-12 border-b border-base"
      style={{ backgroundColor: "var(--bg-secondary)" }}
    >
      <div className="container-custom">
        {/* Compact Main Tab Switcher */}
        <div
          className="flex flex-wrap items-center justify-center gap-2 mb-6"
          role="tablist"
          aria-label={t("eyebrow")}
        >
          {(
            [
              { id: "brands", label: t("tabBrands") },
              { id: "groups", label: t("tabGroups") },
              { id: "partners", label: t("tabPartners") },
            ] as const
          ).map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-10 rounded-full px-5 py-2 text-sm font-semibold transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0EA5A0] ${
                  isActive ? "text-white shadow-sm" : "border hover:border-[#0EA5A0]"
                }`}
                style={
                  isActive
                    ? { backgroundColor: "#0B1F3A" }
                    : {
                        backgroundColor: "var(--bg-card)",
                        borderColor: "var(--border-color)",
                        color: "var(--text-primary)",
                      }
                }
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab 1: Brand Kami (100% synced from Admin / Supabase brands table) */}
        {activeTab === "brands" && items.length > 0 && (
          <div
            role="tabpanel"
            className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 rounded-xl border overflow-hidden"
            style={{
              backgroundColor: "var(--bg-card)",
              borderColor: "var(--border-color)",
            }}
          >
            {items.map((brand) => {
              const logoSrc = resolveAdminBrandLogo(brand, theme);
              const logoKey = `${brand.id}:${logoSrc}`;
              const showImage = Boolean(logoSrc) && !failedLogos[logoKey];
              return (
                <button
                  key={brand.id}
                  type="button"
                  onClick={() => setSelectedBrand(brand)}
                  aria-label={t("view", { name: brand.name })}
                  className="group flex min-w-0 h-24 sm:h-28 items-center justify-center border-b border-r px-5 transition-all duration-200 hover:bg-[#0EA5A0]/5 cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#0EA5A0]"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  {showImage ? (
                    <Image
                      src={logoSrc}
                      alt={brand.name}
                      width={150}
                      height={70}
                      onError={() =>
                        setFailedLogos((prev) => ({ ...prev, [logoKey]: true }))
                      }
                      className="h-9 sm:h-11 w-auto max-w-full object-contain opacity-90 transition-all duration-200 group-hover:opacity-100 group-hover:scale-105"
                    />
                  ) : (
                    <span
                      className="text-base sm:text-xl font-black tracking-[0.16em] opacity-85 transition-all duration-200 group-hover:opacity-100 group-hover:text-[#0EA5A0]"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {brand.name.toUpperCase()}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Tab 2: Grup Kami (Optical sizing logos + clean typographic wordmarks, no generic icons) */}
        {activeTab === "groups" && groups.length > 0 && (
          <div
            role="tabpanel"
            className="rounded-xl border border-slate-200/80 dark:border-slate-800 overflow-hidden"
            style={{ backgroundColor: "var(--bg-card)" }}
          >
            {useGroupMarquee ? (
              <div className="logo-strip-marquee-mask scrollbar-thin">
                <div className="logo-strip-marquee-track" style={groupMarqueeStyle}>
                  <div className="flex items-stretch">
                    {groups.map((group) => {
                      const displayName = group.legalName || group.name;
                      return group.logoUrl ? (
                        <div
                          key={group.id}
                          title={displayName}
                          aria-label={displayName}
                          className="group flex h-24 sm:h-28 w-[230px] sm:w-[260px] shrink-0 items-center justify-center border-r border-slate-200/80 dark:border-slate-800 px-4 py-1 transition-colors duration-200 hover:bg-slate-50/80 dark:hover:bg-white/[0.03]"
                        >
                          <span className="inline-flex items-center justify-center dark:bg-white/[0.08] dark:rounded-lg dark:px-3 dark:py-1">
                            <Image
                              src={group.logoUrl}
                              alt={displayName}
                              width={220}
                              height={96}
                              className="h-20 md:h-24 w-auto max-w-[220px] object-contain contrast-[1.2] saturate-[1.3] dark:contrast-[1.15] dark:brightness-110 transition-transform duration-200 group-hover:scale-105"
                            />
                          </span>
                        </div>
                      ) : (
                        <div
                          key={group.id}
                          title={displayName}
                          className="flex h-24 sm:h-28 w-[240px] sm:w-[270px] shrink-0 items-center justify-center border-r border-slate-200/80 dark:border-slate-800 px-6 transition-colors duration-200 hover:bg-slate-50/80 dark:hover:bg-white/[0.03]"
                        >
                          <span className="text-center text-base md:text-lg font-semibold tracking-tight text-slate-800 dark:text-slate-100 leading-snug">
                            {displayName}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  <div className="logo-strip-marquee-duplicate flex items-stretch" aria-hidden="true">
                    {groups.map((group) => {
                      const displayName = group.legalName || group.name;
                      return group.logoUrl ? (
                        <div
                          key={`dup-${group.id}`}
                          title={displayName}
                          className="group flex h-24 sm:h-28 w-[230px] sm:w-[260px] shrink-0 items-center justify-center border-r border-slate-200/80 dark:border-slate-800 px-4 py-1 transition-colors duration-200 hover:bg-slate-50/80 dark:hover:bg-white/[0.03]"
                        >
                          <span className="inline-flex items-center justify-center dark:bg-white/[0.08] dark:rounded-lg dark:px-3 dark:py-1">
                            <Image
                              src={group.logoUrl}
                              alt=""
                              width={220}
                              height={96}
                              className="h-20 md:h-24 w-auto max-w-[220px] object-contain contrast-[1.2] saturate-[1.3] dark:contrast-[1.15] dark:brightness-110 transition-transform duration-200 group-hover:scale-105"
                            />
                          </span>
                        </div>
                      ) : (
                        <div
                          key={`dup-${group.id}`}
                          title={displayName}
                          className="flex h-24 sm:h-28 w-[240px] sm:w-[270px] shrink-0 items-center justify-center border-r border-slate-200/80 dark:border-slate-800 px-6 transition-colors duration-200 hover:bg-slate-50/80 dark:hover:bg-white/[0.03]"
                        >
                          <span className="text-center text-base md:text-lg font-semibold tracking-tight text-slate-800 dark:text-slate-100 leading-snug">
                            {displayName}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              <div className="-mr-px -mb-px grid grid-cols-1 sm:grid-cols-2 lg:flex lg:items-stretch lg:justify-center">
                {groups.map((group) => {
                  const displayName = group.legalName || group.name;
                  return group.logoUrl ? (
                    <div
                      key={group.id}
                      title={displayName}
                      aria-label={displayName}
                      className="group flex flex-1 min-w-0 h-24 sm:h-28 items-center justify-center border-b border-r border-slate-200/80 dark:border-slate-800 px-4 py-1 transition-colors duration-200 hover:bg-slate-50/80 dark:hover:bg-white/[0.03]"
                    >
                      <span className="inline-flex items-center justify-center dark:bg-white/[0.08] dark:rounded-lg dark:px-3 dark:py-1">
                        <Image
                          src={group.logoUrl}
                          alt={displayName}
                          width={220}
                          height={96}
                          className="h-20 md:h-24 w-auto max-w-[220px] object-contain contrast-[1.2] saturate-[1.3] dark:contrast-[1.15] dark:brightness-110 transition-transform duration-200 group-hover:scale-105"
                        />
                      </span>
                    </div>
                  ) : (
                    <div
                      key={group.id}
                      title={displayName}
                      className="flex flex-1 min-w-0 h-24 sm:h-28 items-center justify-center border-b border-r border-slate-200/80 dark:border-slate-800 px-6 transition-colors duration-200 hover:bg-slate-50/80 dark:hover:bg-white/[0.03]"
                    >
                      <span className="text-center text-base md:text-lg font-semibold tracking-tight text-slate-800 dark:text-slate-100 leading-snug">
                        {displayName}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Partner Kami (Adaptive Layout: Mode A Logo Marquee/Strip vs Mode B Editorial Typographic Grid) */}
        {activeTab === "partners" && (
          <div
            role="tabpanel"
            className="rounded-xl border border-slate-200/80 dark:border-slate-800 overflow-hidden"
            style={{ backgroundColor: "var(--bg-card)" }}
          >
            {/* Clean Single-Border Category Filter Pills */}
            <div
              className="flex flex-wrap items-center justify-center gap-2 px-4 py-3.5 border-b border-slate-200/80 dark:border-slate-800"
              role="tablist"
              aria-label={t("tabPartners")}
            >
              {PARTNER_CATEGORIES.map(({ key, icon: Icon }) => {
                const count = partnersByCategory[key]?.length ?? 0;
                if (count === 0) return null;
                const isSelected = activePartnerCategory === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => {
                      setActivePartnerCategory(key);
                      setIsPartnerExpanded(false);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0EA5A0] ${
                      isSelected
                        ? "border-slate-900 bg-slate-900 text-white dark:border-teal-400/40 dark:bg-teal-500/15 dark:text-teal-300"
                        : "border-slate-200/80 bg-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-800 dark:text-slate-300 dark:hover:border-slate-700 dark:hover:text-white"
                    }`}
                  >
                    <Icon size={14} className="shrink-0" aria-hidden="true" />
                    <span>{t(`partnerCategories.${key}`)}</span>
                    <span
                      className={`ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none ${
                        isSelected
                          ? "bg-white/15 text-white dark:bg-teal-400/20 dark:text-teal-200"
                          : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {isLogoDrivenCategory ? (
              /* Mode A: Logo-driven category — 1-row marquee (> 5) or static strip (<= 5) */
              usePartnerMarquee ? (
                <div
                  key={activePartnerCategory}
                  className="logo-strip-marquee-mask scrollbar-thin"
                >
                  <div className="logo-strip-marquee-track" style={partnerMarqueeStyle}>
                    <div className="flex items-stretch">
                      {activePartnerList.map((partner) =>
                        partner.logoUrl ? (
                          <div
                            key={partner.id}
                            title={partner.name}
                            aria-label={partner.name}
                            className="group flex h-24 sm:h-28 w-[200px] sm:w-[224px] shrink-0 items-center justify-center border-r border-slate-200/70 dark:border-slate-800/80 px-6 transition-colors duration-200 hover:bg-slate-50/80 dark:hover:bg-white/[0.03]"
                          >
                            <Image
                              src={partner.logoUrl}
                              alt={partner.name}
                              width={160}
                              height={64}
                              className="h-14 md:h-16 w-auto max-w-[160px] object-contain transition-transform duration-200 group-hover:scale-105"
                            />
                          </div>
                        ) : (
                          <div
                            key={partner.id}
                            title={partner.name}
                            className="flex h-24 sm:h-28 w-[220px] sm:w-[240px] shrink-0 items-center justify-center border-r border-slate-200/70 dark:border-slate-800/80 px-6 transition-colors duration-200 hover:bg-slate-50/80 dark:hover:bg-white/[0.03]"
                          >
                            <span className="text-center text-sm font-medium text-slate-700 dark:text-slate-200 leading-snug line-clamp-2">
                              {partner.name}
                            </span>
                          </div>
                        ),
                      )}
                    </div>
                    <div className="logo-strip-marquee-duplicate flex items-stretch" aria-hidden="true">
                      {activePartnerList.map((partner) =>
                        partner.logoUrl ? (
                          <div
                            key={`dup-${partner.id}`}
                            title={partner.name}
                            className="group flex h-24 sm:h-28 w-[200px] sm:w-[224px] shrink-0 items-center justify-center border-r border-slate-200/70 dark:border-slate-800/80 px-6 transition-colors duration-200 hover:bg-slate-50/80 dark:hover:bg-white/[0.03]"
                          >
                            <Image
                              src={partner.logoUrl}
                              alt=""
                              width={160}
                              height={64}
                              className="h-14 md:h-16 w-auto max-w-[160px] object-contain transition-transform duration-200 group-hover:scale-105"
                            />
                          </div>
                        ) : (
                          <div
                            key={`dup-${partner.id}`}
                            title={partner.name}
                            className="flex h-24 sm:h-28 w-[220px] sm:w-[240px] shrink-0 items-center justify-center border-r border-slate-200/70 dark:border-slate-800/80 px-6 transition-colors duration-200 hover:bg-slate-50/80 dark:hover:bg-white/[0.03]"
                          >
                            <span className="text-center text-sm font-medium text-slate-700 dark:text-slate-200 leading-snug line-clamp-2">
                              {partner.name}
                            </span>
                          </div>
                        ),
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  key={activePartnerCategory}
                  className="-mr-px -mb-px grid grid-cols-2 sm:flex sm:items-stretch sm:justify-center"
                >
                  {activePartnerList.map((partner) =>
                    partner.logoUrl ? (
                      <div
                        key={partner.id}
                        title={partner.name}
                        aria-label={partner.name}
                        className="group flex flex-1 min-w-0 h-24 sm:h-28 items-center justify-center border-b border-r border-slate-200/70 dark:border-slate-800/80 px-6 transition-colors duration-200 hover:bg-slate-50/80 dark:hover:bg-white/[0.03]"
                      >
                        <Image
                          src={partner.logoUrl}
                          alt={partner.name}
                          width={160}
                          height={64}
                          className="h-14 md:h-16 w-auto max-w-[160px] object-contain transition-transform duration-200 group-hover:scale-105"
                        />
                      </div>
                    ) : (
                      <div
                        key={partner.id}
                        title={partner.name}
                        className="flex flex-1 min-w-0 h-24 sm:h-28 items-center justify-center border-b border-r border-slate-200/70 dark:border-slate-800/80 px-6 transition-colors duration-200 hover:bg-slate-50/80 dark:hover:bg-white/[0.03]"
                      >
                        <span className="text-center text-sm font-medium text-slate-700 dark:text-slate-200 leading-snug line-clamp-2">
                          {partner.name}
                        </span>
                      </div>
                    ),
                  )}
                </div>
              )
            ) : (
              /* Mode B: Text-based category — calm Editorial Typographic Grid + progressive disclosure */
              <div key={activePartnerCategory}>
                <div className="overflow-hidden">
                  <div className="-mr-px -mb-px grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
                    {visibleTextPartners.map((partner) => {
                      const PartnerIcon = getPartnerIcon(partner.name, activePartnerCategory);
                      return (
                        <div
                          key={partner.id}
                          className="group flex items-center gap-2.5 border-b border-r border-slate-200/70 dark:border-slate-800/80 px-5 py-3.5 transition-colors duration-150 hover:bg-slate-50/80 dark:hover:bg-white/[0.03]"
                        >
                          <PartnerIcon
                            className="h-4 w-4 shrink-0 stroke-[1.75] text-slate-400 transition-colors group-hover:text-teal-600 dark:text-slate-500 dark:group-hover:text-teal-400"
                            aria-hidden="true"
                          />
                          <span className="min-w-0 text-sm font-medium text-slate-700 dark:text-slate-200 leading-snug">
                            {partner.name}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {activePartnerList.length > TEXT_PARTNER_PREVIEW_LIMIT && (
                  <div className="flex justify-center border-t border-slate-200/70 dark:border-slate-800/80 py-3">
                    <button
                      type="button"
                      onClick={() => setIsPartnerExpanded((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-semibold text-slate-600 transition-colors hover:text-[#0EA5A0] dark:text-slate-300 dark:hover:text-teal-300 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0EA5A0]"
                    >
                      <span>
                        {isPartnerExpanded
                          ? t("showLess")
                          : t("morePartners", { count: activePartnerList.length })}
                      </span>
                      {isPartnerExpanded ? (
                        <ChevronUp size={14} strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <ChevronDown size={14} strokeWidth={1.75} aria-hidden="true" />
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Compact Interactive Strip: Sertifikat Kami */}
        <div
          className="mt-5 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3.5 rounded-xl border px-4 py-3"
          style={{
            backgroundColor: "var(--bg-card)",
            borderColor: "var(--border-color)",
          }}
        >
          <span
            className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider"
            style={{ color: "var(--text-secondary)" }}
          >
            <Award size={15} className="text-[#0EA5A0]" aria-hidden="true" />
            {t("certificatesTitle")}:
          </span>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {CERTIFICATE_KEYS.filter(
              (certKey) => certificatesByCategory[certKey].length > 0,
            ).map((certKey) => {
              const docCount = certificatesByCategory[certKey].length;
              return (
                <button
                  key={certKey}
                  type="button"
                  onClick={() => openCertCategory(certKey)}
                  className="group inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all duration-150 hover:border-[#0EA5A0] hover:bg-[#0EA5A0]/5 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0EA5A0]"
                  style={{
                    backgroundColor: "var(--bg-secondary)",
                    borderColor: "var(--border-subtle)",
                    color: "var(--text-primary)",
                  }}
                >
                  <ShieldCheck size={13} className="text-[#0EA5A0] shrink-0" aria-hidden="true" />
                  <span>{t(`certificates.${certKey}`)}</span>
                  {docCount > 0 && (
                    <span className="rounded-full bg-[#0EA5A0]/15 px-1.5 py-0.5 text-[10px] font-bold leading-none text-[#0C8C87] dark:text-teal-300">
                      {docCount}
                    </span>
                  )}
                  <ArrowUpRight
                    size={12}
                    className="opacity-55 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100 group-hover:text-[#0EA5A0]"
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Certificate Category Modal (Desktop Split-View Live Preview + Mobile List Fallback) */}
      {selectedCertCategory && (() => {
        const docs = certificatesByCategory[selectedCertCategory];
        const hasDocs = docs.length > 0;
        const activeDoc =
          docs.find((d) => d.id === selectedCertDocId) ?? docs[0] ?? null;

        return (
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-5"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cert-category-modal-title"
          >
            <div
              className="absolute inset-0 bg-black/60 backdrop-blur-xs"
              onClick={closeCertCategory}
              aria-hidden="true"
            />
            <div
              className={`relative z-10 flex w-full flex-col overflow-hidden rounded-2xl border shadow-2xl ${
                hasDocs
                  ? "max-w-5xl max-h-[88vh] lg:h-[82vh] lg:max-h-[760px]"
                  : "max-w-xl"
              }`}
              style={{
                backgroundColor: "var(--bg-card)",
                borderColor: "var(--border-color)",
              }}
            >
              {/* Modal Header */}
              <div
                className="flex shrink-0 items-center justify-between gap-3 px-5 py-3.5"
                style={{
                  background: "linear-gradient(135deg, #0B1F3A 0%, #0E2A4D 100%)",
                }}
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#14B8A6]">
                    {t("certificatesTitle")}
                  </p>
                  <h3
                    id="cert-category-modal-title"
                    className="text-base sm:text-lg font-bold text-white truncate"
                  >
                    {t(`certificates.${selectedCertCategory}`)}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={closeCertCategory}
                  aria-label={t("closeModal")}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-300 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Modal Body */}
              {hasDocs && activeDoc ? (
                <div className="flex flex-1 min-h-0 flex-col lg:flex-row">
                  {/* Left Column (~35% on desktop): Scrollable Document Selector */}
                  <div
                    className="flex w-full lg:w-[36%] shrink-0 flex-col min-h-0 lg:border-r"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    <p
                      className="shrink-0 px-4 py-3 text-xs leading-relaxed border-b"
                      style={{
                        color: "var(--text-secondary)",
                        borderColor: "var(--border-subtle)",
                      }}
                    >
                      {t(`certDescriptions.${selectedCertCategory}`)}
                    </p>
                    <div
                      className="flex-1 overflow-y-auto p-3 space-y-2"
                      role="listbox"
                      aria-label={t(`certificates.${selectedCertCategory}`)}
                    >
                      {docs.map((doc) => {
                        const isSelected = doc.id === activeDoc.id;
                        return (
                          <div
                            key={doc.id}
                            className={`rounded-xl border transition-all ${
                              isSelected
                                ? "border-[#0EA5A0] bg-[#0EA5A0]/10 shadow-xs"
                                : "hover:border-[#0EA5A0]/50"
                            }`}
                            style={
                              isSelected
                                ? undefined
                                : {
                                    backgroundColor: "var(--bg-secondary)",
                                    borderColor: "var(--border-subtle)",
                                  }
                            }
                          >
                            <button
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              onClick={() => setSelectedCertDocId(doc.id)}
                              className="flex w-full items-start gap-2.5 p-3 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#0EA5A0] rounded-xl"
                            >
                              <div
                                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                                  isSelected
                                    ? "bg-[#0EA5A0] text-white"
                                    : "bg-[#0EA5A0]/10 text-[#0EA5A0]"
                                }`}
                              >
                                <FileText size={15} aria-hidden="true" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <p
                                    className="text-xs sm:text-[13px] font-semibold leading-snug"
                                    style={{ color: "var(--text-primary)" }}
                                  >
                                    {doc.title}
                                  </p>
                                  {doc.badge && (
                                    <span className="rounded-full bg-[#0EA5A0]/15 px-2 py-0.5 text-[10px] font-bold text-[#0C8C87] dark:text-teal-300">
                                      {doc.badge}
                                    </span>
                                  )}
                                </div>
                                <p
                                  className="mt-0.5 text-[11px] truncate"
                                  style={{ color: "var(--text-secondary)" }}
                                  title={doc.subtitle}
                                >
                                  {doc.subtitle}
                                </p>
                              </div>
                            </button>

                            {/* Mobile-only direct open button (< lg) */}
                            <div
                              className="flex items-center justify-end gap-2 px-3 pb-2.5 pt-1 border-t lg:hidden"
                              style={{ borderColor: "var(--border-subtle)" }}
                            >
                              <a
                                href={doc.pdfUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
                                style={{ backgroundColor: "#0EA5A0" }}
                              >
                                <span>{t("viewPdf")}</span>
                                <ExternalLink size={12} aria-hidden="true" />
                              </a>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Right Column (~65% on desktop): Live Document Preview */}
                  <div className="hidden lg:flex lg:w-[64%] flex-col min-h-0">
                    <div
                      className="flex shrink-0 items-center justify-between gap-3 px-4 py-3 border-b"
                      style={{
                        backgroundColor: "var(--bg-secondary)",
                        borderColor: "var(--border-subtle)",
                      }}
                    >
                      <div className="min-w-0">
                        <p
                          className="text-sm font-bold truncate"
                          style={{ color: "var(--text-primary)" }}
                          title={activeDoc.title}
                        >
                          {activeDoc.title}
                        </p>
                        <p
                          className="text-xs truncate"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          {activeDoc.subtitle}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <a
                          href={activeDoc.pdfUrl}
                          download
                          className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors hover:border-[#0EA5A0]"
                          style={{
                            backgroundColor: "var(--bg-card)",
                            borderColor: "var(--border-color)",
                            color: "var(--text-primary)",
                          }}
                        >
                          <Download size={13} aria-hidden="true" />
                          <span>{t("downloadPdf")}</span>
                        </a>
                        <a
                          href={activeDoc.pdfUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
                          style={{ backgroundColor: "#0EA5A0" }}
                        >
                          <span>{t("openInNewTab")}</span>
                          <ExternalLink size={13} aria-hidden="true" />
                        </a>
                      </div>
                    </div>

                    <div className="flex-1 min-h-0 bg-slate-100 dark:bg-slate-900 p-2">
                      <iframe
                        key={activeDoc.id}
                        src={`${activeDoc.pdfUrl}#view=FitH`}
                        title={activeDoc.title}
                        className="h-full w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-5 space-y-4">
                  <p
                    className="text-xs sm:text-sm leading-relaxed"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {t(`certDescriptions.${selectedCertCategory}`)}
                  </p>
                  <div
                    className="flex items-start gap-3 rounded-xl border p-4"
                    style={{
                      backgroundColor: "var(--bg-secondary)",
                      borderColor: "var(--border-subtle)",
                    }}
                  >
                    <ShieldCheck
                      size={24}
                      className="shrink-0 text-[#0EA5A0] mt-0.5"
                      aria-hidden="true"
                    />
                    <p
                      className="text-sm leading-relaxed"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {t("certIsoSummary")}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Brand Trademark Certificate Popup Modal */}
      {selectedBrand && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="brand-cert-modal-title"
        >
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setSelectedBrand(null)}
            aria-hidden="true"
          />
          <div
            className="relative z-10 w-full max-w-2xl overflow-hidden rounded-2xl border shadow-2xl"
            style={{
              backgroundColor: "var(--bg-card)",
              borderColor: "var(--border-color)",
            }}
          >
            {/* Modal Header */}
            <div
              className="flex items-center justify-between gap-3 px-5 py-4"
              style={{
                background: "linear-gradient(135deg, #0B1F3A 0%, #0E2A4D 100%)",
              }}
            >
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#14B8A6]">
                  {t("certModalBadge")}
                </p>
                <h3
                  id="brand-cert-modal-title"
                  className="text-lg font-bold text-white"
                >
                  {selectedBrand.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBrand(null)}
                aria-label={t("closeModal")}
                className="flex h-9 w-9 items-center justify-center rounded-full text-slate-300 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 space-y-4">
              {certificatePdfUrl ? (
                <div className="overflow-hidden rounded-xl border bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-white/10">
                  <iframe
                    src={`${certificatePdfUrl}#view=FitH`}
                    title={`${t("certModalBadge")} ${selectedBrand.name}`}
                    className="h-[60vh] min-h-[380px] max-h-[540px] w-full"
                  />
                </div>
              ) : certificateImageUrl ? (
                <div className="relative h-80 sm:h-96 w-full overflow-hidden rounded-xl border bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-white/10">
                  <Image
                    src={certificateImageUrl}
                    alt={`${t("certModalBadge")} ${selectedBrand.name}`}
                    fill
                    sizes="(max-width: 640px) 90vw, 480px"
                    className="object-contain p-2"
                  />
                </div>
              ) : (
                <div
                  className="flex items-center gap-3 rounded-xl border p-4"
                  style={{
                    backgroundColor: "var(--bg-secondary)",
                    borderColor: "var(--border-subtle)",
                  }}
                >
                  <ShieldCheck size={28} className="shrink-0 text-[#0EA5A0]" aria-hidden="true" />
                  <p className="text-sm leading-relaxed" style={{ color: "var(--text-primary)" }}>
                    {t("certOfficialFallback", { name: selectedBrand.name })}
                  </p>
                </div>
              )}

              {(selectedDynamicBrandCert || selectedLocalCert || selectedTrademark) && (
                <div className="space-y-1">
                  <p className="text-sm font-bold" style={{ color: "var(--text-primary)" }}>
                    {selectedDynamicBrandCert?.title ??
                      selectedTrademark?.title ??
                      `${t("certModalBadge")} — ${selectedBrand.name}`}
                  </p>
                  {(selectedDynamicBrandCert?.subtitle || selectedLocalCert?.registrationNo) && (
                    <p className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                      {selectedDynamicBrandCert?.subtitle ||
                        `DJKI · ${selectedLocalCert?.registrationNo}`}
                    </p>
                  )}
                  {selectedTrademark?.summary && (
                    <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                      {selectedTrademark.summary}
                    </p>
                  )}
                </div>
              )}

              {/* Modal Footer CTA */}
              <div
                className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                {certificatePdfUrl ? (
                  <a
                    href={certificatePdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs sm:text-sm font-semibold transition-colors hover:border-[#0EA5A0]"
                    style={{
                      borderColor: "var(--border-color)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <ExternalLink size={14} aria-hidden="true" />
                    <span>{t("openPdf")}</span>
                  </a>
                ) : (
                  <span />
                )}
                <Link
                  href={`/products?brand=${encodeURIComponent(selectedBrand.brandFilter)}`}
                  onClick={() => setSelectedBrand(null)}
                  className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0EA5A0]"
                  style={{ backgroundColor: "#0EA5A0" }}
                >
                  <span>{t("viewProducts", { name: selectedBrand.name })}</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
