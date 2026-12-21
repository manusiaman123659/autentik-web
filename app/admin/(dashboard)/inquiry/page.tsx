import type { Metadata } from "next";
import type { AdminSearchParams } from "@/lib/admin-list";
import { PageHeader } from "@/components/admin/ui";
import AdminListSection from "@/components/admin/AdminListSection";

export const metadata: Metadata = { title: "Pesan Masuk (Contact) | Autentik CMS" };
export default function AdminInquiryPage({ searchParams }: { searchParams: Promise<AdminSearchParams> }) {
  return <div className="max-w-6xl"><PageHeader title="Pesan Masuk (Contact)" description="Pesan dari halaman Kontak dan permintaan kustom dari halaman produk" />
    <AdminListSection kind="inquiry" searchParams={searchParams} />
  </div>;
}
