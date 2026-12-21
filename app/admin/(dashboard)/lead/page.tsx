import type { Metadata } from "next";
import type { AdminSearchParams } from "@/lib/admin-list";
import { PageHeader } from "@/components/admin/ui";
import AdminListSection from "@/components/admin/AdminListSection";

export const metadata: Metadata = {
  title: "Lead WhatsApp | Autentik CMS",
};

export default async function AdminLeadPage({ searchParams }: { searchParams: Promise<AdminSearchParams> }) {

  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Lead WhatsApp"
        description="Tracking klik tombol WhatsApp dari halaman produk"
      />

      <AdminListSection kind="leads" searchParams={searchParams} />
    </div>
  );
}
