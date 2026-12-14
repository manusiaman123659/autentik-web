"use client";
import { isCmsRole } from "@/lib/admin-permissions";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSearchParams } from "next/navigation";
import Link, { useRouter } from "@/i18n/navigation";
import { CheckCircle2, Loader2, Lock, Mail, Eye, EyeOff } from "lucide-react";
import {
  customerLoginSchema,
  type CustomerLoginFormData,
} from "@/lib/validations/authSchema";
import { getSafeCustomerRedirect } from "@/lib/auth-redirect";
import { createClient } from "@/utils/supabase/client";
import GoogleAuthButton from "@/components/auth/GoogleAuthButton";

function translateAuthError(error: { code?: string }): string {
  if (error.code === "invalid_credentials")
    return "Email atau kata sandi salah.";
  if (error.code === "email_not_confirmed")
    return "Email belum dikonfirmasi. Periksa kotak masuk Anda.";
  if (error.code === "email_not_verified")
    return "Email belum diverifikasi.";
  if (error.code === "over_email_send_rate_limit")
    return "Terlalu banyak percobaan. Silakan coba lagi beberapa saat.";
  return "Gagal masuk. Silakan coba lagi.";
}

function translateOAuthError(errorCode: string | null): string | null {
  if (!errorCode) return null;
  switch (errorCode) {
    case "oauth_failed":
      return "Login Google gagal atau dibatalkan. Silakan coba lagi.";
    case "oauth_not_customer":
      return "Akun ini tidak dapat digunakan untuk login customer.";
    case "oauth_inactive":
      return "Akun Anda sedang tidak aktif. Silakan hubungi customer support.";
    case "oauth_profile_missing":
      return "Profil akun tidak ditemukan. Silakan hubungi customer support atau coba daftar kembali.";
    default:
      return "Terjadi kesalahan saat memproses login Google.";
  }
}

export default function LoginForm() {
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedNext = searchParams.get("next");
  const legacyRedirect = searchParams.get("redirect");
  const requestedTarget = requestedNext ?? legacyRedirect;
  const errorParam = searchParams.get("error");
  const resetSuccess = searchParams.get("reset") === "success";
  const oauthErrorMsg = translateOAuthError(errorParam);
  const customerRedirect = getSafeCustomerRedirect(requestedTarget);
  const supabase = createClient();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<CustomerLoginFormData>({
    resolver: zodResolver(customerLoginSchema),
  });

  const onSubmit = async (data: CustomerLoginFormData) => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: data.email,
        password: data.password,
      });
      if (error) {
        setErrorMsg(translateAuthError(error));
        return;
      }

      if (requestedTarget !== null) {
        router.push(customerRedirect);
      } else {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (user) {
          const { data: profile } = await supabase
            .from("profiles")
            .select("role")
            .eq("id", user.id)
            .single();
          if (isCmsRole(profile?.role)) {
            router.push("/admin");
          } else {
            router.push("/store");
          }
        } else {
          router.push("/store");
        }
      }
      router.refresh();
    } catch {
      setErrorMsg("Terjadi kesalahan. Silakan coba lagi.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {resetSuccess && (
        <div
          role="status"
          className="px-4 py-3 rounded-xl text-sm text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 flex items-start gap-2.5"
        >
          <CheckCircle2 size={18} className="shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
          <span>Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru Anda.</span>
        </div>
      )}

      {oauthErrorMsg && (
        <div
          role="alert"
          className="px-4 py-3 rounded-xl text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900"
        >
          {oauthErrorMsg}
        </div>
      )}

      <GoogleAuthButton
        mode="login"
        redirect={requestedTarget ?? undefined}
      />

      <div className="relative">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-slate-200 dark:border-slate-800" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-white dark:bg-slate-900 px-3 text-slate-400 dark:text-slate-500 font-medium">
            atau masuk dengan email
          </span>
        </div>
      </div>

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
          htmlFor="customer-email"
          className="block text-sm font-medium mb-1.5 text-slate-700 dark:text-slate-300"
        >
          Email
        </label>
        <div className="relative">
          <Mail
            size={16}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"
          />
          <input
            id="customer-email"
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

      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label
            htmlFor="customer-password"
            className="block text-sm font-medium text-slate-700 dark:text-slate-300"
          >
            Kata Sandi
          </label>
          <Link
            href="/auth/forgot-password"
            className="text-xs font-medium text-[#0EA5A0] hover:underline"
          >
            Lupa kata sandi?
          </Link>
        </div>
        <div className="relative">
          <Lock
            size={16}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"
          />
          <input
            id="customer-password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            placeholder="••••••••"
            className={`w-full pl-10 pr-11 py-3 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-[#0EA5A0]/30 focus:border-[#0EA5A0] transition-all bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 ${
              errors.password
                ? "border-red-400 dark:border-red-500"
                : "border-slate-200 dark:border-slate-700"
            }`}
            {...register("password")}
          />
          <button
            type="button"
            aria-label={
              showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"
            }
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

      <button
        type="submit"
        disabled={submitting}
        className="w-full inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-xl text-sm font-semibold text-white transition-all hover:opacity-90 hover:shadow-md disabled:opacity-60 disabled:cursor-not-allowed"
        style={{ backgroundColor: "#0EA5A0" }}
      >
        {submitting ? (
          <>
            <Loader2 size={16} className="animate-spin" />
            Memproses…
          </>
        ) : (
          "Masuk"
        )}
      </button>
    </form>
    </div>
  );
}
