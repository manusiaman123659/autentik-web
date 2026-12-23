"use client";
import { isCmsRole } from "@/lib/admin-permissions";

import { useCallback, useEffect, useRef, useState } from "react";
import Link, { usePathname, useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import {
  LogIn,
  LogOut,
  User,
  ChevronDown,
  LayoutDashboard,
  ShoppingBag,
} from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import type { Session } from "@supabase/supabase-js";
import {
  fetchActiveUnpaidOrderCount,
  formatUnpaidBadgeCount,
  subscribeUnpaidOrdersChanged,
  UNPAID_FOCUS_THROTTLE_MS,
} from "@/lib/orders/unpaidCount";

interface CustomerAuthButtonProps {
  variant?: "desktop" | "mobile";
  onNavigate?: () => void;
}

export default function CustomerAuthButton({
  variant = "desktop",
  onNavigate,
}: CustomerAuthButtonProps) {
  const t = useTranslations("navigation");
  const common = useTranslations("common");
  const [loading, setLoading] = useState(true);
  const [isSignedIn, setIsSignedIn] = useState(false);
  const [signedInUserId, setSignedInUserId] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [unpaidCount, setUnpaidCount] = useState(0);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const lastUnpaidFetchRef = useRef<number>(0);
  const router = useRouter();
  const pathname = usePathname();
  const supabase = createClient();

  const refreshUnpaidCount = useCallback(
    async (userId: string) => {
      lastUnpaidFetchRef.current = Date.now();
      try {
        const count = await fetchActiveUnpaidOrderCount(supabase, userId);
        setUnpaidCount(count);
      } catch {
        // fail-silent: jangan tampilkan badge hantu
      }
    },
    [supabase],
  );

  useEffect(() => {
    let active = true;
    let revision = 0;
    let currentUserId: string | null = null;
    let profileTimer: ReturnType<typeof setTimeout> | undefined;

    const updateSession = (session: Session | null) => {
      if (!active) return;
      const requestRevision = ++revision;
      const userId = session?.user.id ?? null;
      if (userId !== currentUserId) setDropdownOpen(false);
      currentUserId = userId;
      clearTimeout(profileTimer);
      setIsAdmin(false);
      setIsSignedIn(Boolean(session));
      setSignedInUserId(userId);
      setDisplayName(session?.user.user_metadata?.full_name || session?.user.email?.split("@")[0] || "");
      setLoading(false);
      if (!session || !userId) {
        setUnpaidCount(0);
        return;
      }

      // Supabase SDK calls must run after the auth callback releases its lock.
      profileTimer = setTimeout(async () => {
        try {
          const [{ data: profile, error }, count] = await Promise.all([
            supabase
              .from("profiles")
              .select("role, is_active")
              .eq("id", userId)
              .single(),
            fetchActiveUnpaidOrderCount(supabase, userId),
          ]);
          if (active && revision === requestRevision && currentUserId === userId) {
            lastUnpaidFetchRef.current = Date.now();
            setIsAdmin(!error && profile?.is_active === true && isCmsRole(profile.role));
            setUnpaidCount(count);
          }
        } catch {
          if (active && revision === requestRevision) setIsAdmin(false);
        }
      }, 0);
    };
    const initialRevision = revision;
    const { data: sub } = supabase.auth.onAuthStateChange(
      (_event, session) => updateSession(session)
    );
    supabase.auth.getSession().then(({ data, error }) => {
      if (active && revision === initialRevision) updateSession(error ? null : data.session);
    }).catch(() => {
      if (active && revision === initialRevision) updateSession(null);
    });

    return () => {
      active = false;
      clearTimeout(profileTimer);
      sub.subscription.unsubscribe();
    };
  }, [supabase]);

  // Sinkronisasi instan lintas komponen (batal pesanan / lazy expire / checkout / lunas)
  // serta re-fetch ringan saat window kembali fokus (throttle >= 30 detik) dan perpindahan rute.
  useEffect(() => {
    if (!signedInUserId) return;

    const unsubscribe = subscribeUnpaidOrdersChanged((nextCount) => {
      if (typeof nextCount === "number") {
        lastUnpaidFetchRef.current = Date.now();
        setUnpaidCount(Math.max(0, nextCount));
        return;
      }
      void refreshUnpaidCount(signedInUserId);
    });

    const handleWindowFocus = () => {
      if (Date.now() - lastUnpaidFetchRef.current < UNPAID_FOCUS_THROTTLE_MS) {
        return;
      }
      void refreshUnpaidCount(signedInUserId);
    };

    window.addEventListener("focus", handleWindowFocus);
    return () => {
      unsubscribe();
      window.removeEventListener("focus", handleWindowFocus);
    };
  }, [signedInUserId, refreshUnpaidCount]);

  // Re-fetch ringan saat berpindah rute (mis. kembali dari checkout atau Midtrans)
  useEffect(() => {
    if (!signedInUserId) return;
    if (Date.now() - lastUnpaidFetchRef.current < 2_000) return;
    const timer = setTimeout(() => {
      void refreshUnpaidCount(signedInUserId);
    }, 0);
    return () => clearTimeout(timer);
  }, [pathname, signedInUserId, refreshUnpaidCount]);

  useEffect(() => {
    if (!dropdownOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setDropdownOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [dropdownOpen]);

  const handleLogout = async () => {
    setDropdownOpen(false);
    await supabase.auth.signOut();
    router.push("/");
    router.refresh();
  };

  if (loading) {
    return (
      <span
        aria-hidden="true"
        className={`${variant === "desktop" ? "hidden xl:block" : "block"} w-20 h-11 rounded-sm animate-pulse bg-slate-200 dark:bg-slate-700`}
      />
    );
  }

  if (variant === "desktop") {
    return isSignedIn ? (
      <div className="hidden xl:block relative" ref={dropdownRef}
        onKeyDown={event => {
          const items = Array.from(dropdownRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
          if (event.target === triggerRef.current && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault(); setDropdownOpen(true);
            requestAnimationFrame(() => {
              const controls = dropdownRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]');
              controls?.[event.key === "ArrowUp" ? controls.length - 1 : 0]?.focus();
            });
            return;
          }
          const index = items.indexOf(document.activeElement as HTMLElement);
          if (index < 0) return;
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault(); items[(index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
          } else if (event.key === "Home" || event.key === "End") {
            event.preventDefault(); items[event.key === "Home" ? 0 : items.length - 1]?.focus();
          }
        }}>
        <button
          ref={triggerRef}
          type="button"
          aria-label={
            unpaidCount > 0
              ? common("orders.accountWithUnpaid", {
                  name: displayName,
                  count: unpaidCount,
                })
              : common("account", { name: displayName })
          }
          aria-haspopup="menu"
          aria-expanded={dropdownOpen}
          aria-controls="customer-account-menu"
          onClick={() => setDropdownOpen(!dropdownOpen)}
          className="flex min-h-11 items-center gap-1.5 px-2 text-sm font-medium rounded-sm transition-colors hover:bg-[var(--bg-card-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0EA5A0]"
          style={{ color: "var(--text-secondary)" }}
        >
          <div className="relative w-7 h-7 rounded-full bg-[#0EA5A0]/15 flex items-center justify-center">
            <User size={14} className="text-[#0EA5A0]" />
            {unpaidCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-[var(--bg-primary)]"
              />
            )}
          </div>
          <ChevronDown size={14} className={`transition-transform ${dropdownOpen ? "rotate-180" : ""}`} />
        </button>

        {dropdownOpen && (
          <div
            id="customer-account-menu"
            role="menu"
            aria-label={common("account", { name: displayName })}
            className="absolute right-0 top-full mt-1 w-64 rounded-sm border shadow-lg py-1 z-50"
            style={{ backgroundColor: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
          >
            <div className="px-4 py-2.5 border-b" style={{ borderColor: "var(--border-subtle)" }}>
              <p className="text-sm font-semibold [overflow-wrap:anywhere]" style={{ color: "var(--text-primary)" }}>{displayName}</p>
            </div>
            <Link
              href="/store/orders"
              role="menuitem"
              onClick={() => setDropdownOpen(false)}
              className="flex min-h-11 items-center justify-between gap-2.5 px-4 py-2.5 text-sm transition-colors hover:bg-[var(--bg-card-hover)] focus-visible:outline-2 focus-visible:outline-[#0EA5A0]"
              style={{ color: "var(--text-secondary)" }}
            >
              <span className="flex items-center gap-2.5">
                <ShoppingBag size={15} />
                {t("orders")}
              </span>
              {unpaidCount > 0 && (
                <span
                  aria-label={common("orders.unpaidBadgeLabel", { count: unpaidCount })}
                  className="inline-flex min-w-5 items-center justify-center rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-amber-700 dark:bg-amber-500/20 dark:text-amber-300"
                >
                  {formatUnpaidBadgeCount(unpaidCount)}
                </span>
              )}
            </Link>
            {isAdmin && (
              <Link
                href="/admin"
                role="menuitem"
                onClick={() => setDropdownOpen(false)}
                className="flex items-center gap-2.5 px-4 py-2.5 text-sm transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
                style={{ color: "var(--text-secondary)" }}
              >
                <LayoutDashboard size={15} />
                {t("admin")}
              </Link>
            )}
            <div className="border-t my-1" style={{ borderColor: "var(--border-subtle)" }} />
            <button
              type="button"
              role="menuitem"
              onClick={handleLogout}
              className="flex min-h-11 items-center gap-2.5 w-full px-4 py-2.5 text-sm transition-colors hover:bg-[var(--bg-card-hover)] focus-visible:outline-2 focus-visible:outline-[#0EA5A0] text-red-500 dark:text-red-400"
            >
              <LogOut size={15} />
              {t("logout")}
            </button>
          </div>
        )}
      </div>
    ) : (
      <Link
        href="/auth/login"
        className="hidden min-h-11 items-center gap-1.5 whitespace-nowrap px-3 py-2 text-sm font-medium rounded-sm border transition-colors hover:bg-[var(--bg-card-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0EA5A0] xl:flex"
        style={{
          borderColor: "var(--border-subtle)",
          color: "var(--text-secondary)",
        }}
      >
        <LogIn size={15} />
        {t("login")}
      </Link>
    );
  }

  return isSignedIn ? (
    <div className="space-y-2">
      <p className="flex items-start gap-2 px-3 py-2 text-sm font-semibold [overflow-wrap:anywhere]" style={{ color: "var(--text-primary)" }}><User size={16} className="mt-0.5 shrink-0" />{displayName}</p>
      <Link
        href="/store/orders"
        onClick={onNavigate}
        className="flex min-h-11 items-center justify-center gap-2 w-full py-3 text-sm font-semibold rounded-sm border focus-visible:outline-2 focus-visible:outline-[#0EA5A0]"
        style={{
          borderColor: "var(--border-subtle)",
          color: "var(--text-secondary)",
        }}
      >
        <ShoppingBag size={16} />
        <span>{t("orders")}</span>
        {unpaidCount > 0 && (
          <span
            aria-label={common("orders.unpaidBadgeLabel", { count: unpaidCount })}
            className="inline-flex min-w-5 items-center justify-center rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-amber-700 dark:bg-amber-500/20 dark:text-amber-300"
          >
            {formatUnpaidBadgeCount(unpaidCount)}
          </span>
        )}
      </Link>
      {isAdmin && (
        <Link
          href="/admin"
          onClick={onNavigate}
          className="flex items-center justify-center gap-2 w-full py-3 text-sm font-semibold rounded-md border"
          style={{
            borderColor: "var(--border-subtle)",
            color: "var(--text-secondary)",
          }}
        >
          <LayoutDashboard size={16} />
          {t("admin")}
        </Link>
      )}
      <button
        type="button"
        onClick={handleLogout}
        className="flex min-h-11 items-center justify-center gap-2 w-full py-3 text-sm font-semibold rounded-sm border text-red-500 dark:text-red-400 focus-visible:outline-2 focus-visible:outline-[#0EA5A0]"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <LogOut size={16} />
        {t("logout")}
      </button>
    </div>
  ) : (
    <div className="space-y-2">
    <Link
      href="/auth/login"
      onClick={onNavigate}
      className="flex min-h-11 items-center justify-center gap-2 w-full py-3 text-sm font-semibold rounded-sm border focus-visible:outline-2 focus-visible:outline-[#0EA5A0]"
      style={{
        borderColor: "var(--border-subtle)",
        color: "var(--text-secondary)",
      }}
    >
      <LogIn size={16} />
      {t("loginRegister")}
    </Link>
    </div>
  );
}
