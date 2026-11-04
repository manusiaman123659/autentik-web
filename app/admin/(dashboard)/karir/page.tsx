import type { Metadata } from "next";
import { getRecruitmentUrlSetting } from "@/lib/admin-data";
import type { AdminSearchParams } from "@/lib/admin-list";
import { PageHeader } from "@/components/admin/ui";
import AdminListSection from "@/components/admin/AdminListSection";
import RecruitmentForm from "@/components/admin/RecruitmentForm";
import AdminCreateLink from "@/components/admin/AdminCreateLink";

export const metadata: Metadata = {
  title: "Karir | Autentik CMS",
};

export default async function AdminKarirPage({ searchParams }: { searchParams: Promise<AdminSearchParams> }) {
  const recruitmentUrl = await getRecruitmentUrlSetting();

  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Karir"
        description="Arsip lowongan lokal. Lowongan publik berasal dari Recruitment API PT Autentik Karya Analitika; arsip ini tidak dipublikasikan sebagai fallback."
        action={<AdminCreateLink kind="career" href="/admin/karir/new">Tambah Lowongan</AdminCreateLink>}
      />

      <div className="mb-8">
        <RecruitmentForm initialUrl={recruitmentUrl} />
      </div>

      <AdminListSection kind="careers" searchParams={searchParams} />
    </div>
  );
}
