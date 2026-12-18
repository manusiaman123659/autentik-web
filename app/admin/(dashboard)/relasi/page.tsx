import type { Metadata } from "next";
import {
  listCompanyCertificates,
  listDistributionEntities,
  listGroupCompanies,
  listPartners,
  listTeamMembers,
} from "@/lib/admin-data";
import { PageHeader } from "@/components/admin/ui";
import RelasiTabs from "@/components/admin/RelasiTabs";

export const metadata: Metadata = {
  title: "Tim, Mitra, Grup & Sertifikat | Autentik CMS",
};

export default async function AdminRelasiPage() {
  const [team, groups, partners, distribution, certificates] = await Promise.all([
    listTeamMembers(),
    listGroupCompanies(),
    listPartners(),
    listDistributionEntities(),
    listCompanyCertificates(),
  ]);

  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Tim, Mitra, Grup & Sertifikat"
        description="Kelola tim internal, grup perusahaan, partner, jaringan distribusi, dan dokumen sertifikat publik."
      />
      <RelasiTabs
        team={team}
        groups={groups}
        partners={partners}
        distribution={distribution}
        certificates={certificates}
      />
    </div>
  );
}
