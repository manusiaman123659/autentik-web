"use client";

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  LogOut,
  ExternalLink,
  Menu,
  X,
  Loader2,
  LayoutPanelLeft,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronDown,
  ChevronRight,
  Sun,
  Moon,
} from "lucide-react";
import { getAdminNavGroups, type AdminUser } from "@/lib/admin-sections";
import { ROLE_LABELS } from "@/lib/admin-permissions";
import { SECTION_ICONS } from "@/components/admin/sectionIcons";
import { createClient } from "@/utils/supabase/client";
import { useAdminTheme } from "@/components/admin/AdminThemeProvider";

interface AdminShellProps {
  user: AdminUser;
  children: React.ReactNode;
}

const SIDEBAR_KEY = "autentik-admin-sidebar";
let sidebarCache = false;
if (typeof window !== "undefined") {
  try { sidebarCache = window.localStorage.getItem(SIDEBAR_KEY) === "1"; } catch { /* Preferences remain usable in memory. */ }
}

type SidebarListener = () => void;
const sidebarListeners = new Set<SidebarListener>();

function subscribeSidebar(listener: SidebarListener) {
  sidebarListeners.add(listener);
  return () => {
    sidebarListeners.delete(listener);
  };
}

function getSidebarSnapshot(): boolean {
  return sidebarCache;
}

const GROUPS_KEY = "autentik-admin-groups";

type GroupListener = () => void;
const groupListeners = new Set<GroupListener>();

const EMPTY_GROUPS: Record<string, boolean> = {};
let groupsCache: Record<string, boolean> = EMPTY_GROUPS;
if (typeof window !== "undefined") {
  try {
    const raw = window.localStorage.getItem(GROUPS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      groupsCache = Object.fromEntries(Object.entries(parsed).filter(([, value]) => typeof value === "boolean"));
    }
  } catch {
    groupsCache = {};
  }
}

function subscribeGroups(listener: GroupListener) {
  groupListeners.add(listener);
  return () => {
    groupListeners.delete(listener);
  };
}

function getGroupsSnapshot(): Record<string, boolean> {
  return groupsCache;
}

function persistGroups(next: Record<string, boolean>) {
  groupsCache = next;
  try { window.localStorage.setItem(GROUPS_KEY, JSON.stringify(next)); } catch { /* Storage is optional. */ }
  groupListeners.forEach((listener) => listener());
}

export default function AdminShell({ user, children }: AdminShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [dismissedTooltip, setDismissedTooltip] = useState<string | null>(null);
  const menu = useRef<HTMLDialogElement>(null);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const previousOverflow = useRef<string | null>(null);
  const navigationId = useId();
  const [signingOut, setSigningOut] = useState(false);
  const { theme, toggleTheme } = useAdminTheme();
  const collapsed = useSyncExternalStore(
    subscribeSidebar,
    getSidebarSnapshot,
    () => false
  );

  const toggleCollapsed = () => {
    sidebarCache = !collapsed;
    try { window.localStorage.setItem(SIDEBAR_KEY, sidebarCache ? "1" : "0"); } catch { /* Storage is optional. */ }
    sidebarListeners.forEach((listener) => listener());
  };

  const groupState = useSyncExternalStore<Record<string, boolean>>(
    subscribeGroups,
    getGroupsSnapshot,
    () => EMPTY_GROUPS
  );

  const isGroupOpen = (key: string) => groupState[key] !== false;

  const toggleGroup = (key: string) => {
    persistGroups({ ...groupsCache, [key]: groupsCache[key] === false });
  };

  useEffect(() => {
    const activeGroup = getAdminNavGroups(user.role).find((group) =>
      group.items.some((item) => pathname === item.href || pathname.startsWith(item.href + "/"))
    );
    if (activeGroup && groupsCache[activeGroup.key] === false) {
      persistGroups({ ...groupsCache, [activeGroup.key]: true });
    }
  }, [pathname, user.role]);

  const restoreScroll = useCallback(() => {
    if (previousOverflow.current !== null) {
      document.body.style.overflow = previousOverflow.current;
      previousOverflow.current = null;
    }
  }, []);
  const closeMenu = useCallback(() => {
    menu.current?.close();
    restoreScroll();
  }, [restoreScroll]);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const element = menu.current;
    const closeOnDesktop = () => { if (desktop.matches) closeMenu(); };
    // Yield before document-level draft guards open their own confirmation.
    const closeBeforeNavigation = (event: MouseEvent) => {
      if (!element?.open || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (link && element.contains(link) && link.target !== "_blank" && !link.hasAttribute("download") && new URL(link.href).origin === location.origin) closeMenu();
    };
    closeMenu();
    desktop.addEventListener("change", closeOnDesktop);
    window.addEventListener("click", closeBeforeNavigation, true);
    return () => {
      desktop.removeEventListener("change", closeOnDesktop);
      window.removeEventListener("click", closeBeforeNavigation, true);
      closeMenu();
    };
  }, [pathname, closeMenu]);

  useEffect(() => {
    if (!collapsed) return;
    const dismiss = (event: KeyboardEvent) => { if (event.key === "Escape") setDismissedTooltip("all"); };
    window.addEventListener("keydown", dismiss);
    return () => window.removeEventListener("keydown", dismiss);
  }, [collapsed]);

  const handleLogout = async () => {
    setSigningOut(true);
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/admin/login");
    router.refresh();
  };

  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(href + "/");

  const openMenu = () => {
    if (!menu.current || menu.current.open) return;
    previousOverflow.current = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    menu.current.showModal();
    setMenuOpen(true);
  };

  const navItemClass = (active: boolean, isCollapsed: boolean) =>
    `group/nav relative flex min-h-11 items-center rounded-lg text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-300 ${
      isCollapsed ? "justify-center px-0 py-2.5" : "gap-2.5 px-3 py-2.5"
    } ${
      active
        ? "bg-teal-500/20 text-teal-300"
        : "text-slate-300 hover:bg-white/5 hover:text-white"
    }`;

  const buildSidebar = (collapsedState: boolean | null) => {
    const isCollapsed = collapsedState === true;
    const prefix = navigationId + (collapsedState === null ? "-mobile" : "-desktop");
    const tooltip = (key: string, label: string) => isCollapsed && (
      <span id={`${prefix}-${key}-tip`} role="tooltip" className={`fixed left-20 z-50 hidden max-w-64 whitespace-normal rounded-md bg-[#0B1F3A] px-3 py-2 text-sm text-white shadow-lg ring-1 ring-white/20 before:absolute before:inset-y-0 before:-left-10 before:w-10 ${dismissedTooltip === key || dismissedTooltip === "all" ? "" : "group-hover/nav:block group-focus-visible/nav:block"}`}>
        {label}
      </span>
    );

    return (
      <div className="flex flex-col h-full">
        <div
          className={`flex items-center gap-2.5 h-16 border-b border-white/10 flex-shrink-0 ${
            isCollapsed ? "justify-center px-2" : "px-4"
          }`}
        >
          {!isCollapsed && <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-teal-500 flex-shrink-0">
            <LayoutPanelLeft size={18} className="text-white" aria-hidden="true" />
          </div>}
          {!isCollapsed && (
            <div className="min-w-0">
              <p className="text-sm font-bold text-white leading-tight truncate">Autentik CMS</p>
              <p className="text-[11px] text-slate-400 leading-tight truncate">
                {user.email}
              </p>
            </div>
          )}
          {collapsedState !== null && (
            <button
              onClick={toggleCollapsed}
              type="button"
              aria-label={isCollapsed ? "Kembangkan menu" : "Ciutkan menu"}
              aria-expanded={!isCollapsed}
              aria-controls={`${prefix}-nav`}
              className={`w-11 h-11 shrink-0 flex items-center justify-center rounded-md text-slate-300 hover:bg-white/10 transition-colors focus-visible:outline-2 focus-visible:outline-teal-300 ${
                isCollapsed ? "" : "ml-auto"
              }`}
            >
              {isCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </button>
          )}
          {collapsedState === null && <button type="button" aria-label="Tutup menu" onClick={closeMenu} autoFocus className="ml-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-slate-300 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-teal-300"><X size={20} aria-hidden="true" /></button>}
        </div>

        <nav
          id={`${prefix}-nav`}
          aria-label="Menu utama admin"
          className={`min-h-0 flex-1 overflow-y-auto scrollbar-thin py-4 space-y-0.5 ${
            isCollapsed ? "px-2" : "px-3"
          }`}
        >
          <Link
            href="/admin"
            onClick={closeMenu}
            aria-label={isCollapsed ? "Dashboard" : undefined}
            aria-describedby={isCollapsed ? `${prefix}-dashboard-tip` : undefined}
            aria-current={pathname === "/admin" ? "page" : undefined}
            onMouseEnter={() => setDismissedTooltip(null)}
            onKeyDown={(event) => { if (event.key === "Escape") setDismissedTooltip("dashboard"); }}
            onBlur={() => setDismissedTooltip(null)}
            className={navItemClass(pathname === "/admin", isCollapsed)}
          >
            <LayoutDashboard size={16} aria-hidden="true" />
            {!isCollapsed && "Dashboard"}
            {tooltip("dashboard", "Dashboard")}
          </Link>
          {getAdminNavGroups(user.role).map((group) => {
            const groupOpen = isGroupOpen(group.key);
            return (
              <div key={group.key} className={isCollapsed ? "mt-3 border-t border-white/10 pt-3" : undefined}>
                {!isCollapsed && (
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.key)}
                    aria-expanded={groupOpen}
                    aria-controls={`${prefix}-${group.key}`}
                    className="w-full flex min-h-11 items-center justify-between gap-2 rounded-md px-3 pt-4 pb-2 text-left text-xs font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-200 transition-colors focus-visible:outline-2 focus-visible:outline-teal-300"
                  >
                    {group.label}
                    {groupOpen ? (
                      <ChevronDown size={14} className="shrink-0" />
                    ) : (
                      <ChevronRight size={14} className="shrink-0" />
                    )}
                  </button>
                )}
                <div id={`${prefix}-${group.key}`} hidden={!isCollapsed && !groupOpen}>
                  {group.items.map((section) => {
                    const Icon = SECTION_ICONS[section.key];
                    return (
                      <Link
                        key={section.key}
                        href={section.href}
                        onClick={closeMenu}
                        aria-label={isCollapsed ? section.label : undefined}
                        aria-describedby={isCollapsed ? `${prefix}-${section.key}-tip` : undefined}
                        aria-current={isActive(section.href) ? "page" : undefined}
                        onMouseEnter={() => setDismissedTooltip(null)}
                        onKeyDown={(event) => { if (event.key === "Escape") setDismissedTooltip(section.key); }}
                        onBlur={() => setDismissedTooltip(null)}
                        className={navItemClass(isActive(section.href), isCollapsed)}
                      >
                        <Icon size={16} aria-hidden="true" className="shrink-0" />
                        {!isCollapsed && <span className="min-w-0">{section.label}</span>}
                        {tooltip(section.key, section.label)}
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10 flex-shrink-0 space-y-2">
          <Link
            href="/"
            target="_blank"
            title={isCollapsed ? "Lihat Situs" : undefined}
            aria-label={isCollapsed ? "Lihat Situs" : undefined}
            className={navItemClass(false, isCollapsed)}
          >
            <ExternalLink size={16} />
            {!isCollapsed && "Lihat Situs"}
          </Link>
          <button
            onClick={toggleTheme}
            title={isCollapsed ? (theme === "dark" ? "Mode Terang" : "Mode Gelap") : undefined}
            aria-label={isCollapsed ? (theme === "dark" ? "Mode Terang" : "Mode Gelap") : undefined}
            className={`flex min-h-11 items-center rounded-lg text-sm font-medium text-slate-300 hover:bg-white/10 transition-colors focus-visible:outline-2 focus-visible:outline-teal-300 ${
              isCollapsed ? "justify-center px-0 py-2.5 w-full" : "gap-2.5 px-3 py-2.5"
            }`}
          >
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            {!isCollapsed && (theme === "dark" ? "Mode Terang" : "Mode Gelap")}
          </button>
          <button
            onClick={handleLogout}
            disabled={signingOut}
            title={isCollapsed ? "Keluar" : undefined}
            aria-label={isCollapsed ? "Keluar" : undefined}
            className={`w-full flex min-h-11 items-center rounded-lg text-sm font-medium text-red-300 hover:bg-red-500/10 transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-teal-300 ${
              isCollapsed ? "justify-center px-0 py-2.5" : "justify-between px-3 py-2.5"
            }`}
          >
            {isCollapsed ? (
              signingOut ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <LogOut size={16} />
              )
            ) : (
              <>
                <span className="inline-flex items-center gap-2.5">
                  {signingOut ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <LogOut size={16} />
                  )}
                  Keluar
                </span>
                <span className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wide bg-teal-500/20 text-teal-300 px-1.5 py-0.5 rounded">
                  {ROLE_LABELS[user.role]}
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen flex bg-slate-100 dark:bg-slate-950 print:hidden">
      <aside
        aria-label="Sidebar admin"
        className={`hidden lg:block print:hidden flex-shrink-0 bg-[#0B1F3A] sticky top-0 h-dvh transition-[width] duration-200 ease-in-out motion-reduce:transition-none ${
          collapsed ? "w-[72px]" : "w-64"
        }`}
      >
        {buildSidebar(collapsed)}
      </aside>

      <dialog
        ref={menu}
        id={`${navigationId}-drawer`}
        aria-label="Navigasi admin"
        onCancel={(event) => { event.preventDefault(); closeMenu(); }}
        onKeyDown={(event) => {
          if (event.key !== "Tab") return;
          const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), [tabindex="0"]'
          )).filter((element) => element.getClientRects().length > 0);
          const first = controls[0], last = controls[controls.length - 1];
          if (event.shiftKey && (document.activeElement === first || document.activeElement === event.currentTarget)) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
          }
        }}
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          const bounds = event.currentTarget.getBoundingClientRect();
          if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) closeMenu();
        }}
        onClose={() => {
          if (menu.current?.open) return;
          restoreScroll();
          setMenuOpen(false);
          if (!document.activeElement?.closest('[role="dialog"], dialog[open]') && menuTrigger.current?.getClientRects().length) menuTrigger.current.focus();
        }}
        className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-72 max-w-[calc(100vw-2rem)] border-0 bg-[#0B1F3A] p-0 text-white shadow-xl backdrop:bg-black/60 lg:hidden"
      >
        {buildSidebar(null)}
      </dialog>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="lg:hidden print:hidden sticky top-0 z-40 h-14 px-4 flex items-center justify-between bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
          <button
            ref={menuTrigger}
            type="button"
            aria-label="Buka menu"
            aria-expanded={menuOpen}
            aria-controls={`${navigationId}-drawer`}
            onClick={openMenu}
            className="w-11 h-11 flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-2 focus-visible:outline-[#0EA5A0]"
          >
            <Menu size={20} />
          </button>
          <span className="text-sm font-bold text-slate-900 dark:text-white">
            Autentik CMS
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Mode Terang" : "Mode Gelap"}
              className="w-9 h-9 flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <span className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wide bg-teal-500/15 text-[#0EA5A0] px-2 py-1 rounded">
              {ROLE_LABELS[user.role]}
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
