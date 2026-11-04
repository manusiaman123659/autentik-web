import type { Metadata } from "next";
import { PageHeader, buttonClass } from "@/components/admin/ui";
import AdminCreateLink from "@/components/admin/AdminCreateLink";
import CareerForm from "@/components/admin/CareerForm";

export const metadata: Metadata = {
  title: "Tambah Lowongan | Autentik CMS",
};

export default function AdminKarirNewPage() {
  return (
    <div>
      <PageHeader
        title="Tambah Lowongan"
        description="Simpan arsip lowongan lokal. Publikasi di halaman karir dikelola melalui Recruitment API."
        backHref="/admin/karir"
        action={<AdminCreateLink kind="career" href="/admin/karir/new" className={buttonClass("secondary")}>Form Baru</AdminCreateLink>}
      />
      <CareerForm />
    </div>
  );
}
