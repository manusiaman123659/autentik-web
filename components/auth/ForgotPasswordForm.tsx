"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Loader2, Mail } from "lucide-react";
import {
  forgotPasswordSchema,
  type ForgotPasswordFormData,
} from "@/lib/validations/authSchema";
import { createClient } from "@/utils/supabase/client";
import type { RecoveryScope } from "@/lib/auth-recovery";

const COOLDOWN_SECONDS = 60;

function translateQueryError(code?: string | null): string | null {
  if (!code) return null;
  if (code === "link_expired") {
    return "Tautan pemulihan tidak valid atau sudah kedaluwarsa. Silakan minta tautan baru.";
  }
  if (code === "unauthorized_role") {
    return "Akun tersebut tidak dapat dipulihkan melalui portal ini. Gunakan portal login yang sesuai.";
  }
  return null;
}

export default function ForgotPasswordForm({
  scope,
  loginHref,
  errorCode,
}: {
  scope: RecoveryScope;
  loginHref: string;
  errorCode?: string | null;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(() =>
    translateQueryError(errorCode),
  );
  const supabase = createClient();

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotPasswordFormData>({
    resolver: zodResolver(forgotPasswordSchema),
  });

  const onSubmit = async (data: ForgotPasswordFormData) => {
    if (cooldown > 0) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const origin = window.location.origin;
      const redirectTo = `${origin}/auth/callback?type=recovery&scope=${scope}`;
      const { error } = await supabase.auth.resetPasswordForEmail(data.email, {
        redirectTo,
      });

      if (error && error.code === "over_email_send_rate_limit") {
        setErrorMsg(
          "Terlalu banyak permintaan pengiriman email. Silakan tunggu beberapa menit sebelum mencoba lagi.",
        );
        return;
      }

      setSubmitted(true);
      setCooldown(COOLDOWN_SECONDS);
    } catch {
      setErrorMsg("Terjadi kesalahan jaringan. Silakan coba lagi.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {errorMsg && (
        <div
          role="alert"
          className="px-4 py-3 rounded-xl text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900"
        >
          {errorMsg}
        </div>
      )}

      {submitted && (
        <div
          role="status"
          className="px-4 py-3.5 rounded-xl text-sm text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 flex items-start gap-2.5"
        >
          <CheckCircle2
            size={18}
            className="shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400"
          />
          <span>
            Jika alamat email terdaftar di sistem kami, tautan untuk mengatur ulang
            kata sandi telah dikirim. Periksa kotak masuk atau folder spam Anda.
          </span>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        <div>
          <label
            htmlFor={`${scope}-forgot-email`}
            className="block text-sm font-medium mb-1.5 text-slate-700 dark:text-slate-300"
          >
            Email Terdaftar
          </label>
          <div className="relative">
            <Mail
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"
            />
            <input
              id={`${scope}-forgot-email`}
              type="email"
              autoComplete="email"
              placeholder="nama@perusahaan.com"
              className={`w-full pl-10 pr-4 py-3 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-[#0EA5A0]/30 focus:border-[#0EA5A0] transition-all bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 ${
                errors.email
                  ? "border-red-400 dark:border-red-500"
                  : "border-slate-200 dark:border-slate-700"
              }`}
              {...register("email")}
            />
          </div>
          {errors.email && (
            <p className="text-red-500 text-xs mt-1">{errors.email.message}</p>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting || cooldown > 0}
          className="w-full inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-xl text-sm font-semibold text-white transition-all hover:opacity-90 hover:shadow-md disabled:opacity-60 disabled:cursor-not-allowed"
          style={{ backgroundColor: "#0EA5A0" }}
        >
          {submitting ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              Mengirim Tautan…
            </>
          ) : cooldown > 0 ? (
            `Kirim Ulang (${cooldown}d)`
          ) : (
            "Kirim Tautan Reset Kata Sandi"
          )}
        </button>
      </form>

      <div className="pt-2 text-center">
        <Link
          href={loginHref}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 dark:text-slate-400 hover:text-[#0EA5A0] transition-colors"
        >
          <ArrowLeft size={15} />
          {scope === "admin" ? "Kembali ke Login Admin" : "Kembali ke Halaman Masuk"}
        </Link>
      </div>
    </div>
  );
}
