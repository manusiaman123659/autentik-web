import type { Metadata } from "next";
import type { AdminSearchParams } from "@/lib/admin-list";
import { PageHeader } from "@/components/admin/ui";
import AdminListSection from "@/components/admin/AdminListSection";

export const metadata: Metadata = {
  title: "Stok & Varian | Autentik CMS",
};

export default async function AdminStokPage({ searchParams }: { searchParams: Promise<AdminSearchParams> }) {

  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Stok & Varian"
        description="Atur jumlah stok komponen. Gunakan tombol +/- untuk penyesuaian cepat."
      />

      <AdminListSection kind="stock" searchParams={searchParams} />
    </div>
  );
}
