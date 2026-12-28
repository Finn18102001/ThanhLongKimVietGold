import {
  defaultCashflowRange,
  getCapitalSnapshot,
  getCashflowOverview,
  getCashLedger,
  getCashLedgerStartDate, // Cursor - cashflow-full-load - 22/12/2026
  getCashPeriodSummary,
} from "./query";
import { CashflowWorkspace } from "./CashflowWorkspace";
import type {
  CapitalSnapshot,
  CashflowOverview,
  CashLedgerPage,
  CashPeriodSummary,
} from "./types";
import { getPosSession } from "@/shared/auth/session";
import { canAdminRead, canCrossBranchRead, canMutateAdminData, roleHomePath } from "@/shared/auth/permissions";
import { wantsAllBranches } from "@/modules/branch/scope";
import { redirect } from "next/navigation";

export async function CashflowPage({
  searchParams,
}: {
  searchParams?: { scope?: string };
}) {
  const session = await getPosSession();
  if (!session || !canAdminRead(session.role)) {
    redirect(roleHomePath(session?.role ?? "STAFF"));
  }
  const canSeeAllBranches = canCrossBranchRead(session.role);
  const allBranches = wantsAllBranches(searchParams?.scope, session.role);

  const emptyOverview: CashflowOverview = {
    businessDate: new Date().toISOString().slice(0, 10),
    cash: null,
    bank: null,
    accounts: [], // Cursor - P23 - 25/12/2026
    availableDong: 0,
    sevenDay: { inDong: 0, outDong: 0, netDong: 0 },
    receivableDong: 0,
    payableDong: 0,
    stockCapitalDong: 0,
  };
  const emptyLedger: CashLedgerPage = {
    items: [],
    total: 0,
    limit: 50,
    offset: 0,
    sumInDong: 0,
    sumOutDong: 0,
    netDong: 0,
  };
  const emptyCapital: CapitalSnapshot = { totalDong: 0, groups: [] };
  const emptyPeriod = (fromIso: string, toIso: string): CashPeriodSummary => ({
    from: fromIso,
    to: toIso,
    cash: null,
    bank: null,
    accounts: [], // Cursor - P23 - 25/12/2026
    total: { openingDong: 0, inDong: 0, outDong: 0, closingDong: 0 },
  });

  let overview = emptyOverview;
  let ledger = emptyLedger;
  let capital = emptyCapital;
  let period = emptyPeriod(defaultCashflowRange().from, defaultCashflowRange().to);
  let from = defaultCashflowRange().from;
  let to = defaultCashflowRange().to;
  const loadWarnings: string[] = [];

  try {
    // START - Cursor - cashflow-full-load - 22/12/2026
    const [nextOverview, ledgerStart] = await Promise.all([
      getCashflowOverview(allBranches),
      getCashLedgerStartDate(allBranches).catch(() => null),
    ]);
    overview = nextOverview;
    const r = defaultCashflowRange(overview.businessDate);
    from = ledgerStart && ledgerStart < r.to ? ledgerStart : r.from;
    to = r.to;
    // END - Cursor - cashflow-full-load - 22/12/2026
  } catch {
    // Overview chờ xong rồi mới parallel nhóm sau (không phải parallel toàn waterfall).
    loadWarnings.push("Không tải được tổng quan dòng tiền.");
  }

  // START - ECO0692_ANHNT - perf-cashflow-invoice - 16/12/2026
  // Ledger tab first: skip obligations on SSR (lazy when user opens tab Công nợ).
  const settled = await Promise.allSettled([
    getCashLedger({ from, to, limit: 50, offset: 0, allBranches }),
    getCapitalSnapshot(allBranches),
    getCashPeriodSummary(from, to, allBranches),
  ]);
  // END - ECO0692_ANHNT - perf-cashflow-invoice - 16/12/2026

  if (settled[0].status === "fulfilled") ledger = settled[0].value;
  else loadWarnings.push("Không tải được sổ quỹ (ledger).");
  if (settled[1].status === "fulfilled") capital = settled[1].value;
  else loadWarnings.push("Không tải được vốn hàng hóa.");
  if (settled[2].status === "fulfilled") period = settled[2].value;
  else {
    period = emptyPeriod(from, to);
    loadWarnings.push("Không tải được KPI kỳ.");
  }

  return (
    <CashflowWorkspace
      initialOverview={overview}
      initialLedger={ledger}
      initialCapital={capital}
      initialPeriod={period}
      initialFrom={from}
      initialTo={to}
      initialLoadWarnings={loadWarnings}
      canMutate={canMutateAdminData(session.role)}
      canSeeAllBranches={canSeeAllBranches}
      initialAllBranches={allBranches}
    />
  );
}
