import { getPurchaseReportSnapshot, getReportingSnapshot } from "./query";
import { ReportingWorkspace } from "./ReportingWorkspace";
import type { PurchaseReportSnapshot, ReportingSnapshot } from "./types";
import { getPosSession } from "@/shared/auth/session";
import { canCrossBranchRead } from "@/shared/auth/permissions";
import { wantsAllBranches } from "@/modules/branch/scope";

export async function ReportingPage({
  searchParams,
}: {
  searchParams?: { scope?: string };
}) {
  const to = new Date();
  const from = new Date();
  from.setDate(to.getDate() - 6);
  const fromIso = from.toISOString().slice(0, 10);
  const toIso = to.toISOString().slice(0, 10);

  let initial: ReportingSnapshot = {
    from: fromIso,
    to: toIso,
    totalRevenueDong: 0,
    invoiceCount: 0,
    avgInvoiceDong: 0,
    returnsTotalDong: 0,
    netRevenueDong: 0,
    daily: [],
    topProducts: [],
  };

  let initialPurchase: PurchaseReportSnapshot = {
    from: fromIso,
    to: toIso,
    totalPurchaseDong: 0,
    quantityPurchased: 0,
    voucherCount: 0,
    totalSellDong: 0,
    quantitySold: 0,
    daily: [],
    topProducts: [],
    topBrands: [],
    history: [],
    filterOptions: { brands: [], products: [], staff: [] },
  };

  const session = await getPosSession();
  const canSeeAllBranches = Boolean(session && canCrossBranchRead(session.role));
  const allBranches = wantsAllBranches(searchParams?.scope, session?.role);
  const [saleSnap, buySnap] = await Promise.all([
    getReportingSnapshot(fromIso, toIso, allBranches).catch(() => null),
    getPurchaseReportSnapshot({ from: fromIso, to: toIso, allBranches }).catch(() => null),
  ]);
  if (saleSnap) initial = saleSnap;
  if (buySnap) initialPurchase = buySnap;

  return (
    <ReportingWorkspace
      initial={initial}
      initialPurchase={initialPurchase}
      canSeeAllBranches={canSeeAllBranches}
      initialAllBranches={allBranches}
    />
  );
}
