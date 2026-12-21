import type { Metadata } from "next";
import { Suspense } from "react";
import { Loader2 } from "lucide-react";
import { requireSectionAccess } from "@/lib/admin";
import { getContactSettingsForAdmin } from "@/lib/admin-data";
import { Card, PageHeader } from "@/components/admin/ui";
import ContactCompanyForm from "@/components/admin/ContactCompanyForm";

export const metadata: Metadata = { title: "Kontak & Informasi Perusahaan | Autentik CMS" };

async function LoadedContactSettings() {
  const result = await getContactSettingsForAdmin();
  return <ContactCompanyForm initial={result.settings ?? null} loadError={result.success ? undefined : result.message} />;
}

export default async function ContactSettingsPage() {
  await requireSectionAccess("kontak");
  return <div className="space-y-5">
    <PageHeader title="Kontak & Informasi Perusahaan" description="Kelola informasi kontak yang ditampilkan pada website Autentik. Ketersediaan data publik bergantung pada kesiapan database dan deployment." />
    <Suspense fallback={<Card className="p-5 sm:p-6"><p role="status" className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200"><Loader2 size={18} aria-hidden="true" className="animate-spin motion-reduce:animate-none" />Memuat pengaturan dan versi data…</p></Card>}>
      <LoadedContactSettings />
    </Suspense>
  </div>;
}
