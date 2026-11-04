import type { Metadata } from "next";
import { listBrands } from "@/lib/admin-data";
import { PageHeader, buttonClass } from "@/components/admin/ui";
import AdminCreateLink from "@/components/admin/AdminCreateLink";
import ProductEditor from "@/components/admin/ProductEditor";

export const metadata: Metadata = {
  title: "Tambah Produk B2B | Autentik CMS",
};

export default async function AdminProdukNewPage() {
  const brands = await listBrands();
  return (
    <div>
      <PageHeader title="Tambah Produk B2B" description="Produk ini akan tampil di /products saat aktif." backHref="/admin/produk" action={<AdminCreateLink kind="product-b2b" href="/admin/produk/new" className={buttonClass("secondary")}>Form Baru</AdminCreateLink>} />
      <ProductEditor productType="b2b_system" brands={brands} />
    </div>
  );
}
