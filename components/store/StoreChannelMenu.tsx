"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import Link from "@/i18n/navigation";
import {
  ArrowRight,
  ChevronDown,
  ExternalLink,
  ShoppingBag,
  Store,
} from "lucide-react";
import { MARKETPLACE_CHANNELS } from "@/lib/data/marketplace-channels";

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
          className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-orange-500/10 focus-visible:outline-2 focus-visible:outline-[#0EA5A0]"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-500/15 text-orange-600 dark:text-orange-400">
              <ShoppingBag size={16} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold leading-snug" style={{ color: "var(--text-primary)" }}>
                {t("shopee")}
              </p>
              <p className="text-xs truncate" style={{ color: "var(--text-secondary)" }}>
                {t("shopeeHint")}
              </p>
            </div>
          </div>
          <ExternalLink size={14} className="shrink-0 text-slate-400" aria-hidden="true" />
        </a>
      ) : (
        <div
          role="menuitem"
          aria-disabled="true"
          className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 opacity-60 cursor-not-allowed select-none"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-500/10 text-orange-600 dark:text-orange-400">
              <ShoppingBag size={16} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold leading-snug" style={{ color: "var(--text-primary)" }}>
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
        className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-emerald-500/10 focus-visible:outline-2 focus-visible:outline-[#0EA5A0]"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <ShoppingBag size={16} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-bold leading-snug" style={{ color: "var(--text-primary)" }}>
              {t("tokopedia")}
            </p>
            <p className="text-xs truncate" style={{ color: "var(--text-secondary)" }}>
              {t("tokopediaHint")}
            </p>
          </div>
        </div>
        <ExternalLink size={14} className="shrink-0 text-slate-400" aria-hidden="true" />
      </a>

      {/* 3. Website (/store) */}
      <Link
        role="menuitem"
        href="/store"
        onClick={handleChoose}
        className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-[#0EA5A0]/10 focus-visible:outline-2 focus-visible:outline-[#0EA5A0]"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0EA5A0]/15 text-[#0EA5A0]">
            <Store size={16} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-bold leading-snug" style={{ color: "var(--text-primary)" }}>
              {t("website")}
            </p>
            <p className="text-xs truncate" style={{ color: "var(--text-secondary)" }}>
              {t("websiteHint")}
            </p>
          </div>
        </div>
        <ArrowRight size={14} className="shrink-0 text-[#0EA5A0]" aria-hidden="true" />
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
          className="flex min-h-11 items-center justify-center gap-2 w-full py-3 px-4 text-sm font-semibold text-white rounded-sm cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0EA5A0]"
          style={{ backgroundColor: "#0B1F3A" }}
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
              className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider"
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
          className="inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-sm px-4 py-2 text-sm font-semibold text-white transition-[opacity,box-shadow] duration-200 hover:opacity-90 hover:shadow-md cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0EA5A0]"
          style={{ backgroundColor: "#0B1F3A" }}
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
              className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider"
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
        className="inline-flex items-center gap-2 px-7 py-4 rounded-xl font-bold border transition-all shadow-sm hover:border-[#0EA5A0] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0EA5A0]"
        style={{
          backgroundColor: "var(--bg-card)",
          borderColor: open ? "#0EA5A0" : "var(--border-subtle)",
          color: "var(--text-primary)",
        }}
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
            className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider"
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
