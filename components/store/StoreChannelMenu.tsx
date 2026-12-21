"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import Image from "next/image";
import Link from "@/i18n/navigation";
import {
  ArrowRight,
  ChevronDown,
  ExternalLink,
  Store,
} from "lucide-react";
import { MARKETPLACE_CHANNELS } from "@/lib/data/marketplace-channels";

const CHANNEL_ICONS = {
  shopee: "/images/shopee-icon.png",
  tokopedia: "/images/tokopedia-icon.png",
  website: "/images/logo_aka/logo-autentik-transparent.png",
} as const;

const ICON_BADGE_CLASS =
  "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg p-1.5 border bg-slate-50 border-slate-200/80 transition-colors group-hover:bg-white group-hover:border-slate-300/80 dark:bg-slate-100/95 dark:border-white/15 dark:group-hover:bg-white";

interface StoreChannelMenuProps {
  variant: "navbar" | "mobile" | "cta";
  label: string;
  ariaLabel?: string;
  id?: string;
  onSelect?: () => void;
}

export default function StoreChannelMenu({
  variant,
  label,
  ariaLabel,
  id,
  onSelect,
}: StoreChannelMenuProps) {
  const t = useTranslations("navigation.storeChannels");
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const handleChoose = () => {
    setOpen(false);
    onSelect?.();
  };

  const renderChannelList = () => (
    <div className="space-y-1">
      {/* 1. Shopee */}
      {MARKETPLACE_CHANNELS.shopeeUrl ? (
        <a
          role="menuitem"
          href={MARKETPLACE_CHANNELS.shopeeUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={handleChoose}
          className="group flex items-center justify-between gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-slate-100/80 dark:hover:bg-white/[0.06] focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className={ICON_BADGE_CLASS}>
              <Image
                src={CHANNEL_ICONS.shopee}
                alt=""
                width={24}
                height={24}
                className="h-5 w-5 object-contain"
              />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold leading-snug" style={{ color: "var(--text-primary)" }}>
                {t("shopee")}
              </p>
              <p className="text-xs truncate" style={{ color: "var(--text-secondary)" }}>
                {t("shopeeHint")}
              </p>
            </div>
          </div>
          <ExternalLink
            size={14}
            className="shrink-0 text-slate-400 transition-colors group-hover:text-slate-600 dark:group-hover:text-slate-200"
            aria-hidden="true"
          />
        </a>
      ) : (
        <div
          role="menuitem"
          aria-disabled="true"
          className="flex items-center justify-between gap-3 rounded-xl px-2.5 py-2 opacity-60 cursor-not-allowed select-none"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className={ICON_BADGE_CLASS}>
              <Image
                src={CHANNEL_ICONS.shopee}
                alt=""
                width={24}
                height={24}
                className="h-5 w-5 object-contain"
              />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold leading-snug" style={{ color: "var(--text-primary)" }}>
                {t("shopee")}
              </p>
              <p className="text-xs truncate" style={{ color: "var(--text-secondary)" }}>
                {t("comingSoon")}
              </p>
            </div>
          </div>
          <span className="shrink-0 rounded-full bg-slate-200 dark:bg-slate-700 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:text-slate-300">
            {t("comingSoon")}
          </span>
        </div>
      )}

      {/* 2. Tokopedia */}
      <a
        role="menuitem"
        href={MARKETPLACE_CHANNELS.tokopediaUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={handleChoose}
        className="group flex items-center justify-between gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-slate-100/80 dark:hover:bg-white/[0.06] focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className={ICON_BADGE_CLASS}>
            <Image
              src={CHANNEL_ICONS.tokopedia}
              alt=""
              width={24}
              height={24}
              className="h-5 w-5 object-contain"
            />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold leading-snug" style={{ color: "var(--text-primary)" }}>
              {t("tokopedia")}
            </p>
            <p className="text-xs truncate" style={{ color: "var(--text-secondary)" }}>
              {t("tokopediaHint")}
            </p>
          </div>
        </div>
        <ExternalLink
          size={14}
          className="shrink-0 text-slate-400 transition-colors group-hover:text-slate-600 dark:group-hover:text-slate-200"
          aria-hidden="true"
        />
      </a>

      {/* 3. Website (/store) */}
      <Link
        role="menuitem"
        href="/store"
        onClick={handleChoose}
        className="group flex items-center justify-between gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-slate-100/80 dark:hover:bg-white/[0.06] focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className={ICON_BADGE_CLASS}>
            <Image
              src={CHANNEL_ICONS.website}
              alt=""
              width={24}
              height={24}
              className="h-5 w-5 object-contain"
            />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold leading-snug" style={{ color: "var(--text-primary)" }}>
              {t("website")}
            </p>
            <p className="text-xs truncate" style={{ color: "var(--text-secondary)" }}>
              {t("websiteHint")}
            </p>
          </div>
        </div>
        <ArrowRight
          size={14}
          className="shrink-0 text-[#0EA5A0] transition-transform duration-150 group-hover:translate-x-0.5"
          aria-hidden="true"
        />
      </Link>
    </div>
  );

  if (variant === "mobile") {
    return (
      <div ref={containerRef} className="w-full space-y-2">
        <button
          type="button"
          id={id}
          aria-label={ariaLabel ?? label}
          aria-expanded={open}
          aria-haspopup="menu"
          onClick={() => setOpen((prev) => !prev)}
          className={`flex min-h-11 items-center justify-center gap-2 w-full py-3 px-4 text-sm font-semibold text-white rounded-sm border transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40 ${
            open
              ? "bg-[#0e2a4d] border-white/15"
              : "bg-[#0B1F3A] border-transparent hover:bg-[#0e2a4d]"
          }`}
        >
          <span>{label}</span>
          <ChevronDown
            size={15}
            className={`transition-transform duration-200 ${open ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </button>

        {open && (
          <div
            role="menu"
            aria-label={t("choose")}
            className="rounded-xl border p-2 shadow-inner"
            style={{
              backgroundColor: "var(--bg-secondary)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <p
              className="px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider"
              style={{ color: "var(--text-secondary)" }}
            >
              {t("choose")}
            </p>
            {renderChannelList()}
          </div>
        )}
      </div>
    );
  }

  if (variant === "navbar") {
    return (
      <div ref={containerRef} className="relative ml-2 hidden xl:block text-left">
        <button
          type="button"
          id={id}
          aria-label={ariaLabel ?? label}
          aria-expanded={open}
          aria-haspopup="menu"
          onClick={() => setOpen((prev) => !prev)}
          className={`inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-sm border px-4 py-2 text-sm font-semibold text-white transition-colors duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40 ${
            open
              ? "bg-[#0e2a4d] border-white/15 shadow-sm"
              : "bg-[#0B1F3A] border-transparent hover:bg-[#0e2a4d]"
          }`}
        >
          <span>{label}</span>
          <ChevronDown
            size={14}
            className={`transition-transform duration-200 ${open ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </button>

        {open && (
          <div
            role="menu"
            aria-label={t("choose")}
            className="absolute right-0 top-full mt-2 z-50 w-72 rounded-2xl border p-2 shadow-xl"
            style={{
              backgroundColor: "var(--bg-card)",
              borderColor: "var(--border-color)",
            }}
          >
            <p
              className="px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider"
              style={{ color: "var(--text-secondary)" }}
            >
              {t("choose")}
            </p>
            {renderChannelList()}
          </div>
        )}
      </div>
    );
  }

  // variant === "cta" (bottom CTA on /products)
  return (
    <div ref={containerRef} className="relative inline-block text-left">
      <button
        type="button"
        id={id}
        aria-label={ariaLabel ?? label}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex items-center gap-2 px-7 py-4 rounded-xl font-bold border transition-colors shadow-sm cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40 ${
          open
            ? "border-teal-600 bg-teal-50/50 dark:border-teal-400/70 dark:bg-teal-500/10"
            : "border-slate-200/80 bg-[var(--bg-card)] hover:border-teal-600/70 dark:border-slate-700/80 dark:hover:border-teal-400/60"
        }`}
        style={{ color: "var(--text-primary)" }}
      >
        <Store size={18} className="text-[#0EA5A0]" aria-hidden="true" />
        <span>{label}</span>
        <ChevronDown
          size={16}
          className={`transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label={t("choose")}
          className="absolute left-1/2 -translate-x-1/2 sm:left-auto sm:translate-x-0 sm:right-0 bottom-full mb-2.5 z-30 w-72 rounded-2xl border p-2 shadow-xl"
          style={{
            backgroundColor: "var(--bg-card)",
            borderColor: "var(--border-color)",
          }}
        >
          <p
            className="px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider"
            style={{ color: "var(--text-secondary)" }}
          >
            {t("choose")}
          </p>
          {renderChannelList()}
        </div>
      )}
    </div>
  );
}
