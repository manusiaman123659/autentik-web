import type { Metadata } from "next";
import type { AdminSearchParams } from "@/lib/admin-list";
import { PageHeader } from "@/components/admin/ui";
import AdminListSection from "@/components/admin/AdminListSection";

export const metadata: Metadata = {
  title: "Riwayat Aktivitas | Autentik CMS",
};

export default async function AdminRiwayatPage({ searchParams }: { searchParams: Promise<AdminSearchParams> }) {

  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Riwayat Aktivitas"
        description="Log aksi pengguna pada audit_log"
      />

      <AdminListSection kind="audit" searchParams={searchParams} />
    </div>
  );
}
