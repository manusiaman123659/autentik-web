import type { Metadata } from "next";
import { getAdminServicesCms } from "@/lib/services-data";
import { AdminPageHeader } from "@/components/admin/ui/AdminFormPrimitives";
import ServicesCmsClient from "@/components/admin/ServicesCmsClient";

export const metadata: Metadata = {
  title: "Manajemen Layanan | Autentik CMS",
};

export default async function AdminLayananPage() {
  const { bundle, migrationPending } = await getAdminServicesCms();

  return (
    <div className="max-w-6xl">
      <AdminPageHeader
        title="Manajemen Layanan"
        description="Kelola Hero, kartu keunggulan, daftar layanan, alur pelaksanaan, dan FAQ halaman /services dalam 3 bahasa (ID, EN, 中文)."
      />
      <ServicesCmsClient initial={bundle} migrationPending={migrationPending} />
    </div>
  );
}
