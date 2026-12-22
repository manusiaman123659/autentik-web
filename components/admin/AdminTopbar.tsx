"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileText,
  Inbox,
  Loader2,
  LogOut,
  Menu,
  Moon,
  ShoppingBag,
  Sun,
} from "lucide-react";
import { getAdminNavGroups, type AdminUser } from "@/lib/admin-sections";
import { ROLE_LABELS } from "@/lib/admin-permissions";
import type {
  AdminNotificationKind,
  AdminTopbarSummary,
} from "@/lib/admin-topbar-data";
import { useAdminTheme } from "@/components/admin/AdminThemeProvider";
import AdminAiDrawer from "@/components/admin/AdminAiDrawer";

type OpenMenu = "notifications" | "profile" | null;

function getInitials(name: string | null | undefined, email: string): string {
  const source = (name || "").trim();
  if (source) {
    const parts = source.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return source.slice(0, 2).toUpperCase();
  }
  return (email.split("@")[0] || "AD").slice(0, 2).toUpperCase();
}

function formatRelativeTime(iso: string): string {
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Baru saja";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} menit lalu`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} jam lalu`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay} hari lalu`;
  return new Date(ts).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

const NOTIF_META: Record<
  AdminNotificationKind,
  { label: string; icon: typeof FileText; badgeClass: string }
> = {
  rfq: {
    label: "RFQ",
    icon: FileText,
    badgeClass:
      "bg-amber-500/15 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300",
  },
  order: {
    label: "Pesanan",
    icon: ShoppingBag,
    badgeClass:
      "bg-teal-500/15 text-teal-700 dark:bg-teal-500/20 dark:text-teal-300",
  },
  inquiry: {
    label: "Pesan",
    icon: Inbox,
    badgeClass:
      "bg-sky-500/15 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300",
  },
};

function resolveBreadcrumb(pathname: string, role: AdminUser["role"]) {
  if (pathname === "/admin") {
    return { group: null, page: "Dashboard" };
  }
  for (const group of getAdminNavGroups(role)) {
    for (const item of group.items) {
      if (pathname === item.href || pathname.startsWith(item.href + "/")) {
        return { group: group.label, page: item.label };
      }
    }
  }
  return { group: "Admin", page: "Panel Kontrol" };
}

export default function AdminTopbar({
  user,
  summary,
  menuTriggerRef,
  menuOpen,
  navigationId,
  onOpenMenu,
  onLogout,
  signingOut,
}: {
  user: AdminUser;
  summary: AdminTopbarSummary;
  menuTriggerRef: RefObject<HTMLButtonElement | null>;
  menuOpen: boolean;
  navigationId: string;
  onOpenMenu: () => void;
  onLogout: () => void;
  signingOut: boolean;
}) {
  const pathname = usePathname();
  const { theme, toggleTheme } = useAdminTheme();
  const [menuState, setMenuState] = useState<{ menu: OpenMenu; path: string }>({
    menu: null,
    path: pathname,
  });
  const [aiOpen, setAiOpen] = useState(false);
  const actionsRef = useRef<HTMLDivElement | null>(null);

  const openMenu: OpenMenu = menuState.path === pathname ? menuState.menu : null;
  const setOpenMenu = (next: OpenMenu | ((prev: OpenMenu) => OpenMenu)) => {
    setMenuState((prev) => {
      const current = prev.path === pathname ? prev.menu : null;
      const resolved = typeof next === "function" ? next(current) : next;
      return { menu: resolved, path: pathname };
    });
  };

  const breadcrumb = resolveBreadcrumb(pathname, user.role);

  // Close popovers on click outside or Escape
  useEffect(() => {
    if (!openMenu) return;
    const closeAll = () => setMenuState((prev) => ({ menu: null, path: prev.path }));
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeAll();
    };
    const onMouseDown = (e: MouseEvent) => {
      if (actionsRef.current && !actionsRef.current.contains(e.target as Node)) {
        closeAll();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [openMenu]);

  const totalNotifCount =
    summary.pendingRfqCount +
    summary.pendingOrdersCount +
    summary.unreadInquiriesCount;

  const displayName = user.fullName?.trim() || "Administrator";
  const initials = getInitials(user.fullName, user.email);

  const iconBtnClass =
    "relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-transparent text-slate-600 transition-colors duration-150 cursor-pointer hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white";

  return (
    <>
      <header className="print:hidden sticky top-0 z-30 flex h-16 box-border shrink-0 items-center border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur-md sm:px-6 lg:px-8 dark:border-slate-800 dark:bg-slate-950/90">
        <div className="flex w-full max-w-[1600px] mx-auto items-center justify-between gap-3">
        {/* Left: Mobile Hamburger + Breadcrumb */}
        <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
          <button
            ref={menuTriggerRef}
            type="button"
            aria-label="Buka menu navigasi"
            aria-expanded={menuOpen}
            aria-controls={`${navigationId}-drawer`}
            onClick={onOpenMenu}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <Menu size={20} aria-hidden="true" />
          </button>

          <nav
            aria-label="Jejak lokasi halaman"
            className="flex min-w-0 items-center gap-1.5 text-sm"
          >
            {breadcrumb.group && (
              <>
                <span className="hidden truncate font-medium text-slate-500 sm:inline dark:text-slate-400">
                  {breadcrumb.group}
                </span>
                <ChevronRight
                  size={14}
                  className="hidden shrink-0 text-slate-400 sm:inline dark:text-slate-500"
                  aria-hidden="true"
                />
              </>
            )}
            <span className="truncate font-semibold text-slate-900 dark:text-white">
              {breadcrumb.page}
            </span>
          </nav>
        </div>

        {/* Right: Exactly 4 Clean Controls (AI Agent, Theme, Notifications, Profile) */}
        <div
          ref={actionsRef}
          className="flex shrink-0 items-center gap-1.5 sm:gap-2.5"
        >
          {/* 1. AI Agent Admin */}
          <button
            type="button"
            title="AI Agent — Asisten Analitik Admin"
            aria-label="Buka atau tutup AI Agent Admin"
            aria-expanded={aiOpen}
            onClick={() => {
              setOpenMenu(null);
              setAiOpen((prev) => !prev);
            }}
            className={
              aiOpen
                ? "relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-teal-500/30 bg-teal-500/15 text-teal-600 transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40 dark:text-teal-400"
                : iconBtnClass
            }
          >
            <Bot size={19} strokeWidth={1.85} aria-hidden="true" />
          </button>

          {/* 2. Toggle Mode Terang / Gelap */}
          <button
            type="button"
            onClick={toggleTheme}
            title={theme === "dark" ? "Ubah ke Mode Terang" : "Ubah ke Mode Gelap"}
            aria-label={theme === "dark" ? "Ubah ke Mode Terang" : "Ubah ke Mode Gelap"}
            className={iconBtnClass}
          >
            {theme === "dark" ? (
              <Sun size={18} strokeWidth={1.85} aria-hidden="true" />
            ) : (
              <Moon size={18} strokeWidth={1.85} aria-hidden="true" />
            )}
          </button>

          {/* 3. Pusat Notifikasi (Real Data Supabase) */}
          <div className="relative">
            <button
              type="button"
              aria-label="Pusat notifikasi"
              aria-expanded={openMenu === "notifications"}
              aria-haspopup="menu"
              title="Pusat Notifikasi"
              onClick={() => {
                setAiOpen(false);
                setOpenMenu((prev) =>
                  prev === "notifications" ? null : "notifications",
                );
              }}
              className={iconBtnClass}
            >
              <Bell size={18} strokeWidth={1.85} aria-hidden="true" />
              {totalNotifCount > 0 && (
                <span className="pointer-events-none absolute -right-0.5 -top-0.5 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-rose-100 px-1 text-[10px] font-bold leading-none tabular-nums text-rose-700 ring-2 ring-white dark:bg-rose-500/25 dark:text-rose-300 dark:ring-slate-950">
                  {totalNotifCount > 99 ? "99+" : totalNotifCount}
                </span>
              )}
            </button>

            {openMenu === "notifications" && (
              <div
                role="menu"
                aria-label="Daftar notifikasi terbaru"
                className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xl dark:border-slate-700/80 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between border-b border-slate-200/80 px-4 py-3 dark:border-slate-800">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    Notifikasi
                  </p>
                  {totalNotifCount > 0 && (
                    <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold tabular-nums text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                      {totalNotifCount} belum selesai
                    </span>
                  )}
                </div>

                {summary.notifications.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-2 px-5 py-8 text-center">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-teal-500/10 text-teal-600 dark:text-teal-400">
                      <CheckCircle2 size={20} aria-hidden="true" />
                    </div>
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      Belum ada notifikasi baru
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Seluruh permintaan penawaran, pesanan, dan pesan masuk sudah tertangani.
                    </p>
                  </div>
                ) : (
                  <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto scrollbar-thin dark:divide-slate-800/80">
                    {summary.notifications.map((item) => {
                      const meta = NOTIF_META[item.kind];
                      const Icon = meta.icon;
                      return (
                        <Link
                          key={item.id}
                          href={item.href}
                          role="menuitem"
                          onClick={() => setOpenMenu(null)}
                          className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/70"
                        >
                          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            <Icon size={15} aria-hidden="true" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                                {item.title}
                              </p>
                              <span
                                className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                              >
                                {meta.label}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate text-xs text-slate-600 dark:text-slate-400">
                              {item.subtitle}
                            </p>
                            <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                              {formatRelativeTime(item.createdAt)}
                            </p>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 4. Dropdown Profil & Akun Admin (Ringkas tanpa duplikasi sidebar) */}
          <div className="relative pl-0.5 sm:pl-1">
            <button
              type="button"
              aria-label="Menu akun admin"
              aria-expanded={openMenu === "profile"}
              aria-haspopup="menu"
              onClick={() => {
                setAiOpen(false);
                setOpenMenu((prev) => (prev === "profile" ? null : "profile"));
              }}
              className="flex h-10 items-center gap-2 rounded-xl px-1.5 transition-colors hover:bg-slate-100 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40 sm:px-2 dark:hover:bg-slate-800/80"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-500/15 text-xs font-bold text-teal-700 ring-1 ring-teal-500/20 dark:bg-teal-500/20 dark:text-teal-300 dark:ring-teal-400/25">
                {initials}
              </span>
              <span className="hidden max-w-[140px] truncate text-sm font-semibold text-slate-800 sm:inline dark:text-slate-100">
                {displayName}
              </span>
              <ChevronDown
                size={15}
                className={`hidden shrink-0 text-slate-500 transition-transform duration-200 sm:inline dark:text-slate-400 ${
                  openMenu === "profile" ? "rotate-180" : ""
                }`}
                aria-hidden="true"
              />
            </button>

            {openMenu === "profile" && (
              <div
                role="menu"
                aria-label="Pengaturan akun admin"
                className="absolute right-0 mt-2 w-64 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xl dark:border-slate-700/80 dark:bg-slate-900"
              >
                {/* Account Header */}
                <div className="border-b border-slate-200/80 px-4 py-3 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                      {displayName}
                    </p>
                    <span className="shrink-0 rounded-md bg-teal-500/12 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-teal-700 dark:bg-teal-500/20 dark:text-teal-300">
                      {ROLE_LABELS[user.role]}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                    {user.email}
                  </p>
                </div>

                {/* Public Site Link */}
                <div className="p-1.5">
                  <Link
                    href="/"
                    target="_blank"
                    rel="noopener noreferrer"
                    role="menuitem"
                    onClick={() => setOpenMenu(null)}
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <ExternalLink size={15} className="text-slate-400" aria-hidden="true" />
                    <span>Lihat Situs Publik</span>
                  </Link>
                </div>

                {/* Divider + Logout */}
                <div className="border-t border-slate-200/80 p-1.5 dark:border-slate-800">
                  <button
                    type="button"
                    role="menuitem"
                    disabled={signingOut}
                    onClick={() => {
                      setOpenMenu(null);
                      onLogout();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50 disabled:opacity-60 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500/40 dark:text-red-400 dark:hover:bg-red-500/10"
                  >
                    {signingOut ? (
                      <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <LogOut size={15} aria-hidden="true" />
                    )}
                    <span>{signingOut ? "Keluar..." : "Keluar"}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
        </div>
      </header>

      {/* Slide-Over AI Agent Admin Drawer */}
      <AdminAiDrawer open={aiOpen} onClose={() => setAiOpen(false)} />
    </>
  );
}
