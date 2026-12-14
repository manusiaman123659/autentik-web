import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import ResetPasswordForm from "@/components/auth/ResetPasswordForm";
import { createClient } from "@/utils/supabase/server";
import { isProfileAllowedForRecovery } from "@/lib/auth-recovery";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Atur Ulang Kata Sandi Admin | Autentik CMS",
  robots: { index: false, follow: false },
};

export default async function AdminResetPasswordPage() {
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
    hasValidSession = isProfileAllowedForRecovery(profile, "admin");
  }

  return (
    <main
      className="min-h-screen flex items-center justify-center px-4 py-12"
      style={{
        background:
          "linear-gradient(135deg, #050d1a 0%, #0B1F3A 50%, #0e2a4d 100%)",
      }}
    >
      <div className="w-full max-w-md">
        <div className="rounded-2xl shadow-2xl overflow-hidden bg-white dark:bg-slate-900 border border-white/10">
          <div className="px-8 pt-8 pb-6 text-center">
            <div
              className="w-14 h-14 mx-auto rounded-2xl flex items-center justify-center mb-4"
              style={{ backgroundColor: "rgba(14,165,160,0.12)" }}
            >
              <ShieldCheck size={28} className="text-[#0EA5A0]" />
            </div>
            <h1 className="text-2xl font-bold mb-1 text-slate-900 dark:text-white">
              Atur Ulang Kata Sandi
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Buat kata sandi baru minimal 8 karakter untuk akun Autentik CMS Anda.
            </p>
          </div>

          <div className="px-8 pb-8">
            <ResetPasswordForm
              scope="admin"
              hasValidSession={hasValidSession}
              forgotHref="/admin/forgot-password"
              loginSuccessHref="/admin/login?reset=success"
            />
          </div>
        </div>

        <Link
          href="/admin/login"
          className="mt-6 flex items-center justify-center gap-1.5 text-sm text-slate-300 hover:text-white transition-colors"
        >
          <ArrowLeft size={15} />
          Kembali ke Login Admin
        </Link>
      </div>
    </main>
  );
}
