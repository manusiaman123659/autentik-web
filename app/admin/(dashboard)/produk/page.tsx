import type { Metadata } from "next";
import type { AdminSearchParams } from "@/lib/admin-list";
import { PageHeader } from "@/components/admin/ui";
import AdminListSection from "@/components/admin/AdminListSection";
import AdminCreateLink from "@/components/admin/AdminCreateLink";

export const metadata: Metadata = {
  title: "Produk Utama (B2B) | Autentik CMS",
};

export default async function AdminProdukPage({ searchParams }: { searchParams: Promise<AdminSearchParams> }) {

  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Produk Utama (B2B)"
        description="Produk bertipe b2b_system yang tampil di halaman /products"
        action={<AdminCreateLink kind="product-b2b" href="/admin/produk/new">Tambah Produk</AdminCreateLink>}
      />

      <AdminListSection kind="products" searchParams={searchParams} />
    </div>
  );
}
