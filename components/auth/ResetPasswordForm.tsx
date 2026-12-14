"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Eye, EyeOff, Loader2, Lock } from "lucide-react";
import {
  resetPasswordSchema,
  type ResetPasswordFormData,
} from "@/lib/validations/authSchema";
import { createClient } from "@/utils/supabase/client";
import type { RecoveryScope } from "@/lib/auth-recovery";

export default function ResetPasswordForm({
  scope,
  hasValidSession,
  forgotHref,
  loginSuccessHref,
}: {
  scope: RecoveryScope;
  hasValidSession: boolean;
  forgotHref: string;
  loginSuccessHref: string;
}) {
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const router = useRouter();
  const supabase = createClient();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ResetPasswordFormData>({
    resolver: zodResolver(resetPasswordSchema),
  });

  if (!hasValidSession) {
    return (
      <div className="space-y-5 text-center">
        <div className="px-4 py-4 rounded-xl text-sm text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 flex flex-col items-center gap-2">
          <AlertTriangle size={22} className="text-amber-600 dark:text-amber-400" />
          <p className="font-medium">Tautan tidak valid atau sudah kedaluwarsa.</p>
          <p className="text-xs opacity-90">
            Silakan ajukan permintaan reset kata sandi baru untuk mendapatkan tautan yang aktif.
          </p>
        </div>

        <Link
          href={forgotHref}
          className="w-full inline-flex items-center justify-center px-6 py-3 rounded-xl text-sm font-semibold text-white transition-all hover:opacity-90"
          style={{ backgroundColor: "#0EA5A0" }}
        >
          Minta Tautan Baru
        </Link>
      </div>
    );
  }

  const onSubmit = async (data: ResetPasswordFormData) => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const { error } = await supabase.auth.updateUser({
        password: data.password,
      });
      if (error) {
        if (error.code === "same_password") {
          setErrorMsg("Kata sandi baru tidak boleh sama dengan kata sandi sebelumnya.");
        } else if (error.code === "weak_password") {
          setErrorMsg("Kata sandi terlalu lemah. Gunakan kombinasi huruf dan angka minimal 8 karakter.");
        } else {
          setErrorMsg("Gagal memperbarui kata sandi. Tautan mungkin sudah kedaluwarsa.");
        }
        return;
      }

      await supabase.auth.signOut();
      router.replace(loginSuccessHref);
      router.refresh();
    } catch {
      setErrorMsg("Terjadi kesalahan jaringan. Silakan coba lagi.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
      {errorMsg && (
        <div
          role="alert"
          className="px-4 py-3 rounded-xl text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900"
        >
          {errorMsg}
        </div>
      )}

      <div>
        <label
          htmlFor={`${scope}-new-password`}
          className="block text-sm font-medium mb-1.5 text-slate-700 dark:text-slate-300"
        >
          Kata Sandi Baru
        </label>
        <div className="relative">
          <Lock
            size={16}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"
          />
          <input
            id={`${scope}-new-password`}
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            placeholder="Minimal 8 karakter"
            className={`w-full pl-10 pr-11 py-3 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-[#0EA5A0]/30 focus:border-[#0EA5A0] transition-all bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 ${
              errors.password
                ? "border-red-400 dark:border-red-500"
                : "border-slate-200 dark:border-slate-700"
            }`}
            {...register("password")}
          />
          <button
            type="button"
            aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
            onClick={() => setShowPassword((v) => !v)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition-colors"
          >
            {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
        {errors.password && (
          <p className="text-red-500 text-xs mt-1">{errors.password.message}</p>
        )}
      </div>

      <div>
        <label
          htmlFor={`${scope}-confirm-password`}
          className="block text-sm font-medium mb-1.5 text-slate-700 dark:text-slate-300"
        >
          Konfirmasi Kata Sandi Baru
        </label>
        <div className="relative">
          <Lock
            size={16}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"
          />
          <input
            id={`${scope}-confirm-password`}
            type={showConfirm ? "text" : "password"}
            autoComplete="new-password"
            placeholder="Ulangi kata sandi baru"
            className={`w-full pl-10 pr-11 py-3 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-[#0EA5A0]/30 focus:border-[#0EA5A0] transition-all bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 ${
              errors.confirmPassword
                ? "border-red-400 dark:border-red-500"
                : "border-slate-200 dark:border-slate-700"
            }`}
            {...register("confirmPassword")}
          />
          <button
            type="button"
            aria-label={showConfirm ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
            onClick={() => setShowConfirm((v) => !v)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition-colors"
          >
            {showConfirm ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
        {errors.confirmPassword && (
          <p className="text-red-500 text-xs mt-1">
            {errors.confirmPassword.message}
          </p>
        )}
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="w-full inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-xl text-sm font-semibold text-white transition-all hover:opacity-90 hover:shadow-md disabled:opacity-60 disabled:cursor-not-allowed"
        style={{ backgroundColor: "#0EA5A0" }}
      >
        {submitting ? (
          <>
            <Loader2 size={16} className="animate-spin" />
            Menyimpan…
          </>
        ) : (
          "Simpan Kata Sandi Baru"
        )}
      </button>
    </form>
  );
}
