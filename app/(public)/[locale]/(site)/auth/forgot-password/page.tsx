import { KeyRound } from "lucide-react";
import ForgotPasswordForm from "@/components/auth/ForgotPasswordForm";
import { isPublicLocale, localizeHref } from "@/i18n/locales";

export const metadata = {
  title: "Lupa Kata Sandi — Autentik Store",
  description: "Atur ulang kata sandi akun Autentik Store Anda.",
  robots: { index: false, follow: false },
};

export default async function CustomerForgotPasswordPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const { locale } = await params;
  const query = await searchParams;
  const safeLocale = isPublicLocale(locale) ? locale : "id";
  const errorCode = typeof query.error === "string" ? query.error : null;

  return (
    <div className="rounded-2xl shadow-2xl overflow-hidden bg-white dark:bg-slate-900 border border-white/10">
      <div className="px-8 pt-8 pb-6 text-center">
        <div
          className="w-14 h-14 mx-auto rounded-2xl flex items-center justify-center mb-4"
          style={{ backgroundColor: "rgba(14,165,160,0.12)" }}
        >
          <KeyRound size={26} className="text-[#0EA5A0]" />
        </div>
        <h1 className="text-2xl font-bold mb-1 text-slate-900 dark:text-white">
          Lupa Kata Sandi?
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Masukkan email akun Anda. Kami akan mengirimkan tautan untuk membuat kata sandi baru.
        </p>
      </div>

      <div className="px-8 pb-8">
        <ForgotPasswordForm
          scope="customer"
          loginHref={localizeHref("/auth/login", safeLocale)}
          errorCode={errorCode}
        />
      </div>
    </div>
  );
}
