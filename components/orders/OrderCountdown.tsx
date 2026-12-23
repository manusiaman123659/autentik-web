"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Clock } from "lucide-react";

const LEGACY_FALLBACK_EXPIRY_MS = 24 * 60 * 60 * 1000;
const URGENT_THRESHOLD_MS = 15 * 60 * 1000;

function formatRemaining(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export function resolveOrderExpiryMs(
  expiresAt: string | null | undefined,
  createdAt: string,
): number | null {
  if (expiresAt) {
    const parsed = Date.parse(expiresAt);
    if (Number.isFinite(parsed)) return parsed;
  }
  const createdMs = Date.parse(createdAt);
  return Number.isFinite(createdMs) ? createdMs + LEGACY_FALLBACK_EXPIRY_MS : null;
}

export default function OrderCountdown({
  expiresAt,
  createdAt,
  compact = false,
  onExpired,
}: {
  expiresAt?: string | null;
  createdAt: string;
  compact?: boolean;
  onExpired?: () => void;
}) {
  const t = useTranslations("common.orders");
  const targetMs = useMemo(
    () => resolveOrderExpiryMs(expiresAt, createdAt),
    [expiresAt, createdAt],
  );

  const [nowMs, setNowMs] = useState<number | null>(null);
  const expiredNotifiedRef = useRef(false);
  const onExpiredRef = useRef(onExpired);

  useEffect(() => {
    onExpiredRef.current = onExpired;
  }, [onExpired]);

  useEffect(() => {
    expiredNotifiedRef.current = false;
    if (targetMs === null) return;

    const tick = () => {
      const current = Date.now();
      setNowMs(current);
      if (current >= targetMs && !expiredNotifiedRef.current) {
        expiredNotifiedRef.current = true;
        onExpiredRef.current?.();
      }
    };

    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [targetMs]);

  if (targetMs === null || nowMs === null) {
    return null;
  }

  const remainingMs = Math.max(0, targetMs - nowMs);
  const isExpired = remainingMs <= 0;
  const isUrgent = !isExpired && remainingMs <= URGENT_THRESHOLD_MS;

  if (compact) {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
          isExpired || isUrgent
            ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"
            : "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300"
        }`}
      >
        <Clock size={11} className="shrink-0" />
        {isExpired ? t("paymentExpired") : formatRemaining(remainingMs)}
      </span>
    );
  }

  return (
    <div
      className={`mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs sm:text-sm ${
        isExpired || isUrgent
          ? "border-red-200 bg-red-50/70 text-red-700 dark:border-red-800/70 dark:bg-red-950/25 dark:text-red-300"
          : "border-amber-200 bg-amber-50/70 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/25 dark:text-amber-300"
      }`}
    >
      <div className="flex items-center gap-2 font-medium">
        <Clock size={16} className="shrink-0" />
        <span>{isExpired ? t("paymentExpired") : t("payBefore")}</span>
      </div>
      {!isExpired && (
        <span className="font-mono text-sm sm:text-base font-bold tabular-nums tracking-tight">
          {formatRemaining(remainingMs)}
        </span>
      )}
    </div>
  );
}
