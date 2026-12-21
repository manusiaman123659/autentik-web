import type { Metadata } from "next";
import type { AdminSearchParams } from "@/lib/admin-list";
import { PageHeader } from "@/components/admin/ui";
import AdminListSection from "@/components/admin/AdminListSection";

export const metadata: Metadata = { title: "Research & Partnership | Autentik CMS" };
export const dynamic = "force-dynamic";
export default async function PortfolioPage({ searchParams }: { searchParams: Promise<AdminSearchParams> }) {
  return <div className="max-w-6xl">
    <PageHeader title="Research & Partnership" description="Entri editorial untuk /research-partnership. Hanya Published yang tampil publik." actionLabel="Tambah Entri" actionHref="/admin/portfolio/new" />
    <AdminListSection kind="portfolio" searchParams={searchParams} />
  </div>;
}
