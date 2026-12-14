import { cookies } from "next/headers";
import { LockKeyhole } from "lucide-react";
import ResetPasswordForm from "@/components/auth/ResetPasswordForm";
import { createClient } from "@/utils/supabase/server";
import { isProfileAllowedForRecovery } from "@/lib/auth-recovery";
import { isPublicLocale, localizeHref } from "@/i18n/locales";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Atur Ulang Kata Sandi — Autentik Store",
  description: "Buat kata sandi baru untuk akun Autentik Store Anda.",
  robots: { index: false, follow: false },
};

export default async function CustomerResetPasswordPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale = isPublicLocale(locale) ? locale : "id";

  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let hasValidSession = false;
  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("role, is_active")
      .eq("id", user.id)
      .maybeSingle();
    hasValidSession = isProfileAllowedForRecovery(profile, "customer");
  }

  return (
    <div className="rounded-2xl shadow-2xl overflow-hidden bg-white dark:bg-slate-900 border border-white/10">
      <div className="px-8 pt-8 pb-6 text-center">
        <div
          className="w-14 h-14 mx-auto rounded-2xl flex items-center justify-center mb-4"
          style={{ backgroundColor: "rgba(14,165,160,0.12)" }}
        >
          <LockKeyhole size={26} className="text-[#0EA5A0]" />
        </div>
        <h1 className="text-2xl font-bold mb-1 text-slate-900 dark:text-white">
          Buat Kata Sandi Baru
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Masukkan kata sandi baru minimal 8 karakter untuk akun Autentik Store Anda.
        </p>
      </div>

      <div className="px-8 pb-8">
        <ResetPasswordForm
          scope="customer"
          hasValidSession={hasValidSession}
          forgotHref={localizeHref("/auth/forgot-password", safeLocale)}
          loginSuccessHref={localizeHref("/auth/login?reset=success", safeLocale)}
        />
      </div>
    </div>
  );
}
