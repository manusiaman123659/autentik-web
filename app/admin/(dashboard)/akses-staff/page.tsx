import type { Metadata } from "next";
import type { AdminSearchParams } from "@/lib/admin-list";
import { PageHeader } from "@/components/admin/ui";
import AdminListSection from "@/components/admin/AdminListSection";

export const metadata: Metadata = {
  title: "Profil & Akses Staff | Autentik CMS",
};

export default async function AdminStaffPage({ searchParams }: { searchParams: Promise<AdminSearchParams> }) {

  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Profil & Akses Staff"
        description="Kelola peran dan status akun CMS, atau tambahkan staf dari akun terdaftar"
      />

      <AdminListSection kind="staff" searchParams={searchParams} />
    </div>
  );
}
