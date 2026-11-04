import type { Metadata } from "next";
import type { AdminSearchParams } from "@/lib/admin-list";
import { PageHeader } from "@/components/admin/ui";
import AdminListSection from "@/components/admin/AdminListSection";
import AdminCreateLink from "@/components/admin/AdminCreateLink";

export const metadata: Metadata = {
  title: "Katalog Komponen | Autentik CMS",
};

export default async function AdminSparepartPage({ searchParams }: { searchParams: Promise<AdminSearchParams> }) {

  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Katalog Komponen"
        description="Komponen yang tampil di Marketplace Komponen"
        action={<AdminCreateLink kind="product-component" href="/admin/sparepart/new">Tambah Komponen</AdminCreateLink>}
      />

      <AdminListSection kind="components" searchParams={searchParams} />
    </div>
  );
}
