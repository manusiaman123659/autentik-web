"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, Loader2, X } from "lucide-react";
import { cancelCustomerOrder } from "@/lib/actions/customerOrders";
import type { CancelOrderDecision } from "@/lib/payments/customerOrderLifecycle";

const REASON_KEYS = [
  "changeItems",
  "wrongAddress",
  "changeMethod",
  "changedMind",
  "other",
] as const;

export default function CancelOrderModal({
  open,
  orderCode,
  onClose,
  onCompleted,
}: {
  open: boolean;
  orderCode: string;
  onClose: () => void;
  onCompleted: (decision: CancelOrderDecision) => void;
}) {
  const t = useTranslations("common.orders");
  const [selectedReasonKey, setSelectedReasonKey] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleClose = () => {
    if (submitting) return;
    setSelectedReasonKey(null);
    setErrorMessage(null);
    onClose();
  };

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) {
        setSelectedReasonKey(null);
        setErrorMessage(null);
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const handleConfirm = async () => {
    if (submitting) return;
    setSubmitting(true);
    setErrorMessage(null);

    try {
      const reasonText = selectedReasonKey
        ? t(`cancelReasons.${selectedReasonKey}`)
        : null;
      const decision = await cancelCustomerOrder(orderCode, reasonText);

      if (
        decision.success ||
        decision.outcome === "already_paid" ||
        decision.outcome === "already_cancelled"
      ) {
        setSelectedReasonKey(null);
        setErrorMessage(null);
        onCompleted(decision);
        onClose();
        return;
      }

      setErrorMessage(decision.message);
    } catch {
      setErrorMessage(t("cancelUnexpectedError"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancel-order-modal-title"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border shadow-xl overflow-hidden"
        style={{
          backgroundColor: "var(--bg-card)",
          borderColor: "var(--border-subtle)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="flex items-start justify-between gap-3 border-b px-5 py-4"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-500/15 text-red-600 dark:text-red-400">
              <AlertTriangle size={18} />
            </div>
            <div>
              <h3
                id="cancel-order-modal-title"
                className="text-base font-bold leading-tight"
                style={{ color: "var(--text-primary)" }}
              >
                {t("cancelModalTitle")}
              </h3>
              <p
                className="mt-0.5 font-mono text-xs"
                style={{ color: "var(--text-muted)" }}
              >
                {orderCode}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            aria-label={t("keepOrder")}
            className="cursor-pointer rounded-lg border p-1.5 text-slate-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:border-slate-700 dark:text-slate-400 dark:hover:border-red-500/30 dark:hover:bg-red-500/15 dark:hover:text-red-400"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4 px-5 py-4">
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            {t("cancelModalDesc", { code: orderCode })}
          </p>

          <div>
            <p
              className="mb-2 text-xs font-semibold"
              style={{ color: "var(--text-primary)" }}
            >
              {t("cancelReasonLabel")}
            </p>
            <div className="space-y-1.5">
              {REASON_KEYS.map((key) => {
                const selected = selectedReasonKey === key;
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={submitting}
                    onClick={() =>
                      setSelectedReasonKey(selected ? null : key)
                    }
                    className={`w-full cursor-pointer rounded-xl border px-3.5 py-2.5 text-left text-xs font-medium transition-colors disabled:opacity-60 ${
                      selected
                        ? "border-[#0EA5A0] bg-[#0EA5A0]/10 text-[#0EA5A0] dark:border-teal-400 dark:bg-teal-500/15 dark:text-teal-300"
                        : "hover:border-slate-300 dark:hover:border-slate-600"
                    }`}
                    style={
                      selected
                        ? undefined
                        : {
                            backgroundColor: "var(--bg-secondary)",
                            borderColor: "var(--border-subtle)",
                            color: "var(--text-primary)",
                          }
                    }
                  >
                    {t(`cancelReasons.${key}`)}
                  </button>
                );
              })}
            </div>
          </div>

          {errorMessage && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-800/70 dark:bg-red-950/30 dark:text-red-300">
              {errorMessage}
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className="flex items-center justify-end gap-2.5 border-t px-5 py-3.5"
          style={{
            backgroundColor: "var(--bg-secondary)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            className="cursor-pointer rounded-xl border border-slate-300/90 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600/80 dark:bg-slate-800/75 dark:text-slate-100 dark:hover:bg-slate-800"
          >
            {t("keepOrder")}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-red-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                <span>{t("cancellingOrder")}</span>
              </>
            ) : (
              <span>{t("confirmCancel")}</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
