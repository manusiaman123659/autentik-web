import type { Metadata } from "next";
import type { AdminSearchParams } from "@/lib/admin-list";
import { PageHeader } from "@/components/admin/ui";
import AdminListSection from "@/components/admin/AdminListSection";

export const metadata: Metadata = {
  title: "Permintaan Penawaran (RFQ) | Autentik CMS",
};

export default async function AdminRfqPage({ searchParams }: { searchParams: Promise<AdminSearchParams> }) {

  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Permintaan Penawaran (RFQ)"
        description="Daftar permintaan penawaran dari pelanggan B2B"
      />

      <AdminListSection kind="rfq" searchParams={searchParams} />
    </div>
  );
}
