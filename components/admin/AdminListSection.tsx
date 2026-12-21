import { unstable_rethrow } from "next/navigation";
import { readAdminList, AdminListReadError, type AdminListResult } from "@/lib/admin-list-data";
import type { AdminListKind, AdminSearchParams } from "@/lib/admin-list";
import type { ProductRow, BrandRow, CareerRow, ContactMessageRow, LeadRow, RfqRow, AuditRow, StaffRow } from "@/lib/admin-data";
import type { PortfolioRow } from "@/lib/portfolio-types";
import { getAdminUser } from "@/lib/admin";
import AdminListContext from "./AdminListContext";
import { AdminListFailure } from "./AdminListState";
import ProductListClient from "./ProductListClient";
import SparepartListClient from "./SparepartListClient";
import BrandListClient from "./BrandListClient";
import CareerListClient from "./CareerListClient";
import InquiryListClient from "./InquiryListClient";
import LeadListClient from "./LeadListClient";
import RfqListClient from "./RfqListClient";
import RiwayatListClient from "./RiwayatListClient";
import StaffListClient from "./StaffListClient";
import StockListClient from "./StockListClient";
import PortfolioListClient from "./PortfolioListClient";

export default async function AdminListSection({ kind, searchParams }: { kind: AdminListKind; searchParams: Promise<AdminSearchParams> }) {
  let result: AdminListResult;
  try {
    result = await readAdminList(kind, await searchParams);
  } catch (error) {
    unstable_rethrow(error);
    return <AdminListFailure permission={error instanceof AdminListReadError && error.permission} />;
  }
  const { rows, actorId, ...meta } = result;
  const isProductLifecycleKind = kind === "products" || kind === "components";
  const [canManageLifecycle, canRestoreTrashed] = isProductLifecycleKind
    ? [Boolean(await getAdminUser("shipping")), Boolean(await getAdminUser("sensitive"))]
    : [false, false];

  const views = {
    products: () => (
      <ProductListClient
        products={rows as unknown as ProductRow[]}
        canManageLifecycle={canManageLifecycle}
        canRestoreTrashed={canRestoreTrashed}
      />
    ),
    components: () => (
      <SparepartListClient
        products={rows as unknown as ProductRow[]}
        canManageLifecycle={canManageLifecycle}
        canRestoreTrashed={canRestoreTrashed}
      />
    ),
    brands: () => <BrandListClient brands={rows as unknown as BrandRow[]} />,
    careers: () => <CareerListClient careers={rows as unknown as CareerRow[]} />,
    inquiry: () => <InquiryListClient messages={rows as unknown as ContactMessageRow[]} />,
    leads: () => <LeadListClient leads={rows as unknown as LeadRow[]} />,
    rfq: () => <RfqListClient rfqList={rows as unknown as RfqRow[]} />,
    audit: () => <RiwayatListClient audits={rows as unknown as AuditRow[]} />,
    staff: () => <StaffListClient staff={rows as unknown as StaffRow[]} meId={actorId} />,
    stock: () => <StockListClient products={rows as unknown as ProductRow[]} />,
    portfolio: () => <PortfolioListClient entries={rows as unknown as PortfolioRow[]} />,
  };
  return (
    <AdminListContext kind={kind} meta={meta}>
      {result.total > 0 || kind === "staff" ? views[kind]() : null}
    </AdminListContext>
  );
}
