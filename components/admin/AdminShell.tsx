"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  LogOut,
  ExternalLink,
  Menu,
  X,
  Loader2,
  ChevronLeft,
  ChevronRight,
  Sun,
  Moon,
  Layers,
} from "lucide-react";
import packageJson from "@/package.json";
import { getAdminNavGroups, type AdminNavGroup, type AdminUser } from "@/lib/admin-sections";
import { ROLE_LABELS } from "@/lib/admin-permissions";
import { GROUP_ICONS, SECTION_ICONS } from "@/components/admin/sectionIcons";
import { createClient } from "@/utils/supabase/client";
import { useAdminTheme } from "@/components/admin/AdminThemeProvider";

interface AdminShellProps {
  user: AdminUser;
  children: React.ReactNode;
}

const APP_VERSION = `v${packageJson.version || "1.0.0"}`;

// ── Persisted collapsed state (hydration-safe via useSyncExternalStore) ─────
const SIDEBAR_KEY = "autentik-admin-sidebar";
let sidebarCache = false;
if (typeof window !== "undefined") {
  try {
    sidebarCache = window.localStorage.getItem(SIDEBAR_KEY) === "1";
  } catch {
    /* Preferences remain usable in memory. */
  }
}

type Listener = () => void;
const sidebarListeners = new Set<Listener>();
function subscribeSidebar(listener: Listener) {
  sidebarListeners.add(listener);
  return () => {
    sidebarListeners.delete(listener);
  };
}
function getSidebarSnapshot(): boolean {
  return sidebarCache;
}

// ── Persisted expanded accordion groups ─────────────────────────────────────
const GROUPS_KEY = "autentik-admin-groups";
const EMPTY_GROUPS: Record<string, boolean> = {};
let groupsCache: Record<string, boolean> = EMPTY_GROUPS;
if (typeof window !== "undefined") {
  try {
    const raw = window.localStorage.getItem(GROUPS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      groupsCache = Object.fromEntries(
        Object.entries(parsed).filter(([, value]) => typeof value === "boolean"),
      );
    }
  } catch {
    groupsCache = {};
  }
}

const groupListeners = new Set<Listener>();
function subscribeGroups(listener: Listener) {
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
  try {
    window.localStorage.setItem(GROUPS_KEY, JSON.stringify(next));
  } catch {
    /* Storage is optional. */
  }
  groupListeners.forEach((listener) => listener());
}

interface FlyoutState {
  group: AdminNavGroup;
  anchorTop: number;
  anchorCenterY: number;
}

interface TooltipState {
  label: string;
  top: number;
}

export default function AdminShell({ user, children }: AdminShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [flyout, setFlyout] = useState<FlyoutState | null>(null);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const flyoutCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flyoutPanelRef = useRef<HTMLDivElement | null>(null);
  const menu = useRef<HTMLDialogElement>(null);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const previousOverflow = useRef<string | null>(null);
  const navigationId = useId();
  const { theme, toggleTheme } = useAdminTheme();

  const collapsed = useSyncExternalStore(
    subscribeSidebar,
    getSidebarSnapshot,
    () => false,
  );
  const groupState = useSyncExternalStore<Record<string, boolean>>(
    subscribeGroups,
    getGroupsSnapshot,
    () => EMPTY_GROUPS,
  );

  const navGroups = useMemo(() => getAdminNavGroups(user.role), [user.role]);

  const isActive = useCallback(
    (href: string) => pathname === href || pathname.startsWith(href + "/"),
    [pathname],
  );

  const isGroupActive = useCallback(
    (group: AdminNavGroup) => group.items.some((item) => isActive(item.href)),
    [isActive],
  );

  const isGroupOpen = (key: string) => groupState[key] !== false;

  const toggleGroup = (key: string) => {
    persistGroups({ ...groupsCache, [key]: groupsCache[key] === false });
  };

  const toggleCollapsed = () => {
    sidebarCache = !collapsed;
    try {
      window.localStorage.setItem(SIDEBAR_KEY, sidebarCache ? "1" : "0");
    } catch {
      /* Storage is optional. */
    }
    setFlyout(null);
    setTooltip(null);
    sidebarListeners.forEach((listener) => listener());
  };

  // Auto-open active group in expanded mode
  useEffect(() => {
    const activeGroup = navGroups.find((group) =>
      group.items.some((item) => isActive(item.href)),
    );
    if (activeGroup && groupsCache[activeGroup.key] === false) {
      persistGroups({ ...groupsCache, [activeGroup.key]: true });
    }
  }, [navGroups, isActive]);

  // Flyout helpers with 140ms hover bridge
  const cancelFlyoutClose = useCallback(() => {
    if (flyoutCloseTimer.current) {
      clearTimeout(flyoutCloseTimer.current);
      flyoutCloseTimer.current = null;
    }
  }, []);

  const scheduleFlyoutClose = useCallback(() => {
    cancelFlyoutClose();
    flyoutCloseTimer.current = setTimeout(() => {
      setFlyout(null);
    }, 140);
  }, [cancelFlyoutClose]);

  const openFlyoutFor = useCallback(
    (group: AdminNavGroup, el: HTMLElement) => {
      cancelFlyoutClose();
      setTooltip(null);
      const rect = el.getBoundingClientRect();
      const estimatedHeight = Math.min(window.innerHeight * 0.75, 64 + group.items.length * 44);
      const maxTop = Math.max(12, window.innerHeight - estimatedHeight - 12);
      const anchorTop = Math.max(12, Math.min(rect.top - 8, maxTop));
      setFlyout({
        group,
        anchorTop,
        anchorCenterY: rect.top + rect.height / 2,
      });
    },
    [cancelFlyoutClose],
  );

  const showTooltipFor = useCallback((label: string, el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    setTooltip({ label, top: rect.top + rect.height / 2 });
  }, []);

  // Dismiss flyout/tooltip on Escape, outside click, or route change
  useEffect(() => {
    if (!flyout && !tooltip) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setFlyout(null);
        setTooltip(null);
      }
    };
    const onPointerDown = (event: MouseEvent) => {
      if (
        flyoutPanelRef.current &&
        !flyoutPanelRef.current.contains(event.target as Node) &&
        !(event.target as Element)?.closest("[data-flyout-trigger]")
      ) {
        setFlyout(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [flyout, tooltip]);

  useEffect(() => {
    return () => cancelFlyoutClose();
  }, [cancelFlyoutClose]);

  // Mobile drawer lifecycle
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
    const closeOnDesktop = () => {
      if (desktop.matches) closeMenu();
    };
    const closeBeforeNavigation = (event: MouseEvent) => {
      if (
        !element?.open ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const link =
        event.target instanceof Element
          ? event.target.closest<HTMLAnchorElement>("a[href]")
          : null;
      if (
        link &&
        element.contains(link) &&
        link.target !== "_blank" &&
        !link.hasAttribute("download") &&
        new URL(link.href).origin === location.origin
      ) {
        closeMenu();
      }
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

  const openMenu = () => {
    if (!menu.current || menu.current.open) return;
    previousOverflow.current = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    menu.current.showModal();
    setMenuOpen(true);
  };

  const handleLogout = async () => {
    setSigningOut(true);
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/admin/login");
    router.refresh();
  };

  // Shared item styling (Light & Dark Mode)
  const itemClass = (active: boolean, isCollapsed: boolean) =>
    `flex min-h-10 items-center rounded-xl text-sm font-medium transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40 ${
      isCollapsed ? "h-10 w-10 mx-auto justify-center" : "w-full gap-2.5 px-3 py-2"
    } ${
      active
        ? "bg-teal-600 text-white shadow-sm"
        : "text-slate-600 hover:bg-slate-100/90 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white"
    }`;

  const renderSidebar = (collapsedState: boolean | null) => {
    const isCollapsed = collapsedState === true;
    const prefix = navigationId + (collapsedState === null ? "-mobile" : "-desktop");

    return (
      <div className="flex flex-col h-full bg-white text-slate-700 dark:bg-slate-900 dark:text-slate-200">
        {/* Header Sidebar */}
        <div
          className={`flex items-center h-16 border-b border-slate-200/80 dark:border-slate-800 shrink-0 ${
            isCollapsed ? "justify-center px-2" : "justify-between gap-2 px-4"
          }`}
        >
          {!isCollapsed && (
            <Link
              href="/admin"
              onClick={closeMenu}
              className="flex items-center gap-2.5 min-w-0 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40"
            >
              <Image
                src="/images/logo_aka/logo-autentik-transparent.png"
                alt="Autentik"
                width={32}
                height={32}
                className="h-8 w-8 object-contain shrink-0 dark:drop-shadow-[0_0_8px_rgba(255,255,255,0.14)]"
              />
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 dark:text-white leading-tight truncate">
                  Autentik
                </p>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-tight truncate">
                  Admin Panel
                </p>
              </div>
            </Link>
          )}

          {collapsedState !== null && (
            <button
              onClick={toggleCollapsed}
              type="button"
              aria-label={isCollapsed ? "Kembangkan bilah sisi" : "Ciutkan bilah sisi"}
              aria-expanded={!isCollapsed}
              aria-controls={`${prefix}-nav`}
              onMouseEnter={
                isCollapsed
                  ? (e) => showTooltipFor("Kembangkan Menu", e.currentTarget)
                  : undefined
              }
              onMouseLeave={isCollapsed ? () => setTooltip(null) : undefined}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-teal-500/30 bg-teal-50/70 text-teal-700 hover:bg-teal-100/80 dark:border-teal-400/25 dark:bg-teal-500/10 dark:text-teal-300 dark:hover:bg-teal-500/20 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40"
            >
              {isCollapsed ? (
                <ChevronRight size={17} aria-hidden="true" />
              ) : (
                <ChevronLeft size={17} aria-hidden="true" />
              )}
            </button>
          )}

          {collapsedState === null && (
            <button
              type="button"
              aria-label="Tutup menu"
              onClick={closeMenu}
              autoFocus
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40"
            >
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Main Navigation */}
        <nav
          id={`${prefix}-nav`}
          aria-label="Menu utama admin"
          className={`min-h-0 flex-1 overflow-y-auto scrollbar-thin py-3.5 space-y-1.5 ${
            isCollapsed ? "px-2" : "px-3"
          }`}
        >
          {/* Single Top Item: Dashboard */}
          <Link
            href="/admin"
            onClick={closeMenu}
            aria-label={isCollapsed ? "Dashboard" : undefined}
            aria-current={pathname === "/admin" ? "page" : undefined}
            onMouseEnter={
              isCollapsed
                ? (e) => {
                    setFlyout(null);
                    showTooltipFor("Dashboard", e.currentTarget);
                  }
                : undefined
            }
            onMouseLeave={isCollapsed ? () => setTooltip(null) : undefined}
            className={itemClass(pathname === "/admin", isCollapsed)}
          >
            <LayoutDashboard size={18} strokeWidth={1.85} className="shrink-0" aria-hidden="true" />
            {!isCollapsed && <span className="truncate">Dashboard</span>}
          </Link>

          <div className="my-2 border-t border-slate-200/70 dark:border-slate-800" />

          {/* Grouped Navigation */}
          {navGroups.map((group) => {
            const GroupIcon = GROUP_ICONS[group.key] ?? Layers;
            const groupActive = isGroupActive(group);

            // Single-item group for restricted roles: render as direct link
            if (group.items.length === 1) {
              const single = group.items[0];
              const SingleIcon = SECTION_ICONS[single.key] ?? GroupIcon;
              const active = isActive(single.href);
              return (
                <Link
                  key={single.key}
                  href={single.href}
                  onClick={closeMenu}
                  aria-label={isCollapsed ? single.label : undefined}
                  aria-current={active ? "page" : undefined}
                  onMouseEnter={
                    isCollapsed
                      ? (e) => {
                          setFlyout(null);
                          showTooltipFor(single.label, e.currentTarget);
                        }
                      : undefined
                  }
                  onMouseLeave={isCollapsed ? () => setTooltip(null) : undefined}
                  className={itemClass(active, isCollapsed)}
                >
                  <SingleIcon size={18} strokeWidth={1.85} className="shrink-0" aria-hidden="true" />
                  {!isCollapsed && <span className="truncate">{single.label}</span>}
                </Link>
              );
            }

            // Collapsed Icon-Rail Group Trigger -> Floating Flyout
            if (isCollapsed) {
              const isFlyoutOpen = flyout?.group.key === group.key;
              return (
                <button
                  key={group.key}
                  type="button"
                  data-flyout-trigger="true"
                  aria-label={group.label}
                  aria-haspopup="menu"
                  aria-expanded={isFlyoutOpen}
                  onMouseEnter={(e) => openFlyoutFor(group, e.currentTarget)}
                  onMouseLeave={scheduleFlyoutClose}
                  onClick={(e) => {
                    if (isFlyoutOpen) {
                      setFlyout(null);
                    } else {
                      openFlyoutFor(group, e.currentTarget);
                    }
                  }}
                  className={`relative flex h-10 w-10 mx-auto items-center justify-center rounded-xl transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40 ${
                    isFlyoutOpen
                      ? "bg-teal-500/15 text-teal-600 dark:text-teal-400"
                      : groupActive
                        ? "bg-teal-600 text-white shadow-sm"
                        : "text-slate-600 hover:bg-slate-100/90 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white"
                  }`}
                >
                  <GroupIcon size={18} strokeWidth={1.85} aria-hidden="true" />
                </button>
              );
            }

            // Expanded Mode: Smooth Accordion Group
            const open = isGroupOpen(group.key);
            return (
              <div key={group.key} className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.key)}
                  aria-expanded={open}
                  aria-controls={`${prefix}-${group.key}`}
                  className={`flex min-h-10 w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40 ${
                    groupActive && !open
                      ? "bg-teal-500/12 text-teal-700 dark:text-teal-300"
                      : "text-slate-700 hover:bg-slate-100/90 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-slate-800/80 dark:hover:text-white"
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <GroupIcon
                      size={18}
                      strokeWidth={1.85}
                      className={`shrink-0 ${
                        groupActive ? "text-teal-600 dark:text-teal-400" : "text-slate-400 dark:text-slate-500"
                      }`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{group.label}</span>
                  </span>
                  <ChevronRight
                    size={15}
                    className={`shrink-0 text-slate-400 transition-transform duration-200 ease-out ${
                      open ? "rotate-90 text-teal-600 dark:text-teal-400" : ""
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {/* Smooth CSS Grid Accordion */}
                <div
                  id={`${prefix}-${group.key}`}
                  className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                    open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className="ml-5 pl-3 py-1 space-y-0.5 border-l border-slate-200/90 dark:border-slate-700/80">
                      {group.items.map((section) => {
                        const Icon = SECTION_ICONS[section.key];
                        const active = isActive(section.href);
                        return (
                          <Link
                            key={section.key}
                            href={section.href}
                            onClick={closeMenu}
                            aria-current={active ? "page" : undefined}
                            className={`flex min-h-9 items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] font-medium transition-colors duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40 ${
                              active
                                ? "bg-teal-600 text-white shadow-sm"
                                : "text-slate-600 hover:bg-slate-100/90 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white"
                            }`}
                          >
                            <Icon
                              size={15}
                              strokeWidth={1.85}
                              className="shrink-0"
                              aria-hidden="true"
                            />
                            <span className="min-w-0 truncate">{section.label}</span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </nav>

        {/* Utility Actions & Footer */}
        <div className="shrink-0 border-t border-slate-200/80 dark:border-slate-800">
          <div className={`py-2.5 space-y-1 ${isCollapsed ? "px-2" : "px-3"}`}>
            <Link
              href="/"
              target="_blank"
              aria-label={isCollapsed ? "Lihat Situs" : undefined}
              onMouseEnter={
                isCollapsed
                  ? (e) => {
                      setFlyout(null);
                      showTooltipFor("Lihat Situs", e.currentTarget);
                    }
                  : undefined
              }
              onMouseLeave={isCollapsed ? () => setTooltip(null) : undefined}
              className={itemClass(false, isCollapsed)}
            >
              <ExternalLink size={16} strokeWidth={1.85} className="shrink-0" aria-hidden="true" />
              {!isCollapsed && <span className="truncate">Lihat Situs</span>}
            </Link>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                isCollapsed
                  ? theme === "dark"
                    ? "Mode Terang"
                    : "Mode Gelap"
                  : undefined
              }
              onMouseEnter={
                isCollapsed
                  ? (e) => {
                      setFlyout(null);
                      showTooltipFor(
                        theme === "dark" ? "Mode Terang" : "Mode Gelap",
                        e.currentTarget,
                      );
                    }
                  : undefined
              }
              onMouseLeave={isCollapsed ? () => setTooltip(null) : undefined}
              className={itemClass(false, isCollapsed)}
            >
              {theme === "dark" ? (
                <Sun size={16} strokeWidth={1.85} className="shrink-0" aria-hidden="true" />
              ) : (
                <Moon size={16} strokeWidth={1.85} className="shrink-0" aria-hidden="true" />
              )}
              {!isCollapsed && (
                <span className="truncate">
                  {theme === "dark" ? "Mode Terang" : "Mode Gelap"}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={handleLogout}
              disabled={signingOut}
              aria-label={isCollapsed ? "Keluar" : undefined}
              onMouseEnter={
                isCollapsed
                  ? (e) => {
                      setFlyout(null);
                      showTooltipFor("Keluar", e.currentTarget);
                    }
                  : undefined
              }
              onMouseLeave={isCollapsed ? () => setTooltip(null) : undefined}
              className={`flex min-h-10 items-center rounded-xl text-sm font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10 transition-colors duration-150 disabled:opacity-60 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500/40 ${
                isCollapsed
                  ? "h-10 w-10 mx-auto justify-center"
                  : "w-full justify-between px-3 py-2"
              }`}
            >
              {isCollapsed ? (
                signingOut ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <LogOut size={16} strokeWidth={1.85} />
                )
              ) : (
                <>
                  <span className="inline-flex items-center gap-2.5">
                    {signingOut ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <LogOut size={16} strokeWidth={1.85} />
                    )}
                    <span>Keluar</span>
                  </span>
                  <span className="inline-flex items-center rounded-md bg-teal-500/12 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-teal-700 dark:bg-teal-500/20 dark:text-teal-300">
                    {ROLE_LABELS[user.role]}
                  </span>
                </>
              )}
            </button>
          </div>

          {/* Sidebar Footer: Autentik Admin + Version Badge */}
          <div
            className={`border-t border-slate-200/80 dark:border-slate-800 py-2.5 ${
              isCollapsed ? "px-2 flex justify-center" : "px-4 flex items-center justify-between gap-2"
            }`}
          >
            {!isCollapsed && (
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate">
                  Autentik Admin
                </p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                  {user.email}
                </p>
              </div>
            )}
            <span className="shrink-0 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
              {APP_VERSION}
            </span>
          </div>
        </div>
      </div>
    );
  };

  const canPortal = typeof document !== "undefined";

  return (
    <div className="min-h-screen flex bg-slate-100 dark:bg-slate-950 print:hidden">
      {/* Desktop Sidebar */}
      <aside
        aria-label="Bilah sisi admin"
        className={`hidden lg:block print:hidden shrink-0 border-r border-slate-200/80 dark:border-slate-800 sticky top-0 h-dvh transition-[width] duration-200 ease-out motion-reduce:transition-none ${
          collapsed ? "w-[72px]" : "w-64"
        }`}
      >
        {renderSidebar(collapsed)}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      <dialog
        ref={menu}
        id={`${navigationId}-drawer`}
        aria-label="Navigasi admin"
        onCancel={(event) => {
          event.preventDefault();
          closeMenu();
        }}
        onKeyDown={(event) => {
          if (event.key !== "Tab") return;
          const controls = Array.from(
            event.currentTarget.querySelectorAll<HTMLElement>(
              'a[href], button:not([disabled]), [tabindex="0"]',
            ),
          ).filter((element) => element.getClientRects().length > 0);
          const first = controls[0];
          const last = controls[controls.length - 1];
          if (
            event.shiftKey &&
            (document.activeElement === first ||
              document.activeElement === event.currentTarget)
          ) {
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
          if (
            event.clientX < bounds.left ||
            event.clientX > bounds.right ||
            event.clientY < bounds.top ||
            event.clientY > bounds.bottom
          ) {
            closeMenu();
          }
        }}
        onClose={() => {
          if (menu.current?.open) return;
          restoreScroll();
          setMenuOpen(false);
          if (
            !document.activeElement?.closest('[role="dialog"], dialog[open]') &&
            menuTrigger.current?.getClientRects().length
          ) {
            menuTrigger.current.focus();
          }
        }}
        className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-72 max-w-[calc(100vw-2rem)] border-0 bg-white dark:bg-slate-900 p-0 shadow-2xl backdrop:bg-slate-950/50 backdrop:backdrop-blur-[2px] lg:hidden"
      >
        {renderSidebar(null)}
      </dialog>

      {/* Portal: Collapsed Mode Floating Flyout Panel */}
      {canPortal &&
        collapsed &&
        flyout &&
        createPortal(
          <div
            ref={flyoutPanelRef}
            role="menu"
            aria-label={flyout.group.label}
            onMouseEnter={cancelFlyoutClose}
            onMouseLeave={scheduleFlyoutClose}
            style={{ top: flyout.anchorTop, left: 82 }}
            className="fixed z-50 hidden lg:block w-64 rounded-2xl border border-slate-200/90 bg-white shadow-xl dark:border-slate-700/90 dark:bg-slate-900 before:absolute before:inset-y-0 before:-left-4 before:w-4"
          >
            {/* Diamond Pointer pointing to active group icon */}
            <span
              aria-hidden="true"
              style={{
                top: Math.max(14, Math.min(flyout.anchorCenterY - flyout.anchorTop - 6, 48)),
              }}
              className="pointer-events-none absolute -left-1.5 h-3 w-3 rotate-45 border-l border-b border-slate-200/90 bg-white dark:border-slate-700/90 dark:bg-slate-900"
            />
            <div className="px-4 py-3 border-b border-slate-200/80 dark:border-slate-800">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {flyout.group.label}
              </p>
            </div>
            <div className="p-2 max-h-[75vh] overflow-y-auto scrollbar-thin">
              <div className="ml-2 pl-2.5 border-l border-slate-200/90 dark:border-slate-700/80 space-y-0.5">
                {flyout.group.items.map((section) => {
                  const Icon = SECTION_ICONS[section.key];
                  const active = isActive(section.href);
                  return (
                    <Link
                      key={section.key}
                      role="menuitem"
                      href={section.href}
                      onClick={() => setFlyout(null)}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] font-medium transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40 ${
                        active
                          ? "bg-teal-600 text-white shadow-sm"
                          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                      }`}
                    >
                      <Icon size={15} strokeWidth={1.85} className="shrink-0" aria-hidden="true" />
                      <span className="truncate">{section.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Portal: Collapsed Mode Single-Item Tooltip */}
      {canPortal &&
        collapsed &&
        tooltip &&
        !flyout &&
        createPortal(
          <div
            role="tooltip"
            style={{ top: tooltip.top, left: 82 }}
            className="pointer-events-none fixed z-50 hidden lg:block -translate-y-1/2 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white shadow-lg dark:bg-slate-800 dark:border dark:border-slate-700"
          >
            {tooltip.label}
          </div>,
          document.body,
        )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="lg:hidden print:hidden sticky top-0 z-40 h-14 px-4 flex items-center justify-between bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
          <button
            ref={menuTrigger}
            type="button"
            aria-label="Buka menu"
            aria-expanded={menuOpen}
            aria-controls={`${navigationId}-drawer`}
            onClick={openMenu}
            className="w-10 h-10 flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40"
          >
            <Menu size={20} />
          </button>
          <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Image
              src="/images/logo_aka/logo-autentik-transparent.png"
              alt="Autentik"
              width={24}
              height={24}
              className="h-6 w-6 object-contain"
            />
            Autentik Admin
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Mode Terang" : "Mode Gelap"}
              className="w-9 h-9 flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <span className="inline-flex items-center rounded-md bg-teal-500/15 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-300">
              {ROLE_LABELS[user.role]}
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
