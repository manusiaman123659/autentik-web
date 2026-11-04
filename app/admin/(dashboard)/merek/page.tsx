import type { Metadata } from "next";
import type { AdminSearchParams } from "@/lib/admin-list";
import { PageHeader } from "@/components/admin/ui";
import AdminListSection from "@/components/admin/AdminListSection";
import AdminCreateLink from "@/components/admin/AdminCreateLink";

export const metadata: Metadata = {
  title: "Merek | Autentik CMS",
};

export default async function AdminMerekPage({ searchParams }: { searchParams: Promise<AdminSearchParams> }) {

  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Merek"
        description="Merek produk yang tampil di strip brand halaman utama & filter /products (hanya status Aktif yang tampil publik)"
        action={<AdminCreateLink kind="brand" href="/admin/merek/new">Tambah Merek</AdminCreateLink>}
      />

      <AdminListSection kind="brands" searchParams={searchParams} />
    </div>
  );
}
