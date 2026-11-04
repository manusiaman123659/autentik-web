import { notFound } from "next/navigation";
import { getAdminPortfolio } from "@/lib/portfolio-data";
import { PageHeader } from "@/components/admin/ui";
import PortfolioForm from "@/components/admin/PortfolioForm";
import { adminListReturnHref } from "@/lib/admin-list";

export default async function EditPortfolioPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ returnTo?: string }> }) {
  const { id } = await params;
  const entry = await getAdminPortfolio(id);
  if (!entry) notFound();
  return <div><PageHeader title="Edit Entri" description={entry.title} backHref={adminListReturnHref("portfolio", (await searchParams).returnTo)} /><PortfolioForm initial={entry} key={entry.id} /></div>;
}
