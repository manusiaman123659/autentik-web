import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import ForgotPasswordForm from "@/components/auth/ForgotPasswordForm";

export const metadata: Metadata = {
  title: "Lupa Kata Sandi Admin | Autentik CMS",
  robots: { index: false, follow: false },
};

export default async function AdminForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const query = await searchParams;
  const errorCode = typeof query.error === "string" ? query.error : null;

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
              Pemulihan Akses CMS
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Masukkan email akun staff CMS Anda untuk menerima tautan reset kata sandi.
            </p>
          </div>

          <div className="px-8 pb-8">
            <ForgotPasswordForm
              scope="admin"
              loginHref="/admin/login"
              errorCode={errorCode}
            />
          </div>
        </div>

        <Link
          href="/"
          className="mt-6 flex items-center justify-center gap-1.5 text-sm text-slate-300 hover:text-white transition-colors"
        >
          <ArrowLeft size={15} />
          Kembali ke situs
        </Link>
      </div>
    </main>
  );
}
