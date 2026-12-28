import { redirect } from "next/navigation";
import { getPosSession } from "@/shared/auth/session";
import { canAdminRead, canMutateAdminData, roleHomePath } from "@/shared/auth/permissions";
import { ROUTES } from "@/shared/navigation/routes";
import { listStaff } from "@/modules/employee/query";
import { listProductTypes, listStock } from "@/modules/inventory/query"; // ECO0692_ANHNT - fund-gold-same-as-inventory - 25/12/2026
import { FundGoldWorkspace } from "./FundGoldWorkspace";
import { GoldFundPendingYcPanel } from "./GoldFundPendingYcPanel";
import {
  canOpenEmployeeGoldModule,
  listEmployeeGoldAccounts,
  listEmployeeGoldCounts,
  listEmployeeGoldLedger,
  listEmployeeGoldStock,
  listEmployeeGoldTransfers,
  listGoldFundPendingYc,
} from "./query";
// START - Cursor - P24 - 26/12/2026
import { GoldFundAdminPanel } from "./main-sub/GoldFundAdminPanel";
import { GoldFundPeerTransfer } from "./main-sub/GoldFundPeerTransfer";
import {
  listGoldFundDiscrepancies,
  listGoldFundSessions, // ECO0692_ANHNT - P26 - 28/12/2026
  listGoldFundPeers,
  listGoldFundTransfers,
} from "./main-sub/query";
// END - Cursor - P24 - 26/12/2026

export async function FundGoldPage() {
  const session = await getPosSession();
  if (!session) redirect("/login");

  const gate = await canOpenEmployeeGoldModule();
  if (!gate.flagOn) {
    return (
      <section className="rounded-[12px] bg-white p-8 shadow-[var(--tlkv-shadow)]">
        <h1 className="text-2xl font-semibold tracking-tight">Quỹ vàng</h1>
        <p className="mt-3 max-w-[60ch] text-[14px] leading-6 text-[var(--tlkv-muted)]">
          Feature Flag Quỹ nhân viên đang TẮT. Hệ thống giữ luồng AS-IS. Bật flag tại{" "}
          <a className="text-[var(--tlkv-red)] underline" href={ROUTES.settings}>
            Cài đặt
          </a>
          .
        </p>
      </section>
    );
  }

  if (!gate.allowed) {
    redirect(roleHomePath(session.role));
  }

  const accounts = await listEmployeeGoldAccounts();
  const firstId = accounts[0]?.id ?? null;
  // START - ECO0692_ANHNT - fund-gold-same-as-inventory - 25/12/2026
  const [stock, ledger, counts, transfers, storeStockAll, productTypes] = await Promise.all([
    listEmployeeGoldStock(firstId),
    listEmployeeGoldLedger({ accountId: firstId, limit: 50, offset: 0 }),
    listEmployeeGoldCounts({ accountId: firstId, limit: 30 }),
    listEmployeeGoldTransfers({ limit: 50 }),
    listStock({ includeMarketGold: true }),
    listProductTypes(),
  ]);
  const storeStockRows = storeStockAll.filter(
    (row) => (row.metalClass ?? "").toUpperCase() !== "ACCESSORY",
  );
  // END - ECO0692_ANHNT - fund-gold-same-as-inventory - 25/12/2026

  let staffOptions: { id: string; fullName: string; email: string }[] = [];
  if (canMutateAdminData(session.role)) {
    try {
      const page = await listStaff({ active: true, limit: 200, offset: 0 });
      staffOptions = page.items.map((s) => ({
        id: s.id,
        fullName: s.fullName,
        email: s.email,
      }));
    } catch {
      staffOptions = [];
    }
  }

  const canTransfer = canMutateAdminData(session.role) || session.role === "STAFF";
  const pendingYc =
    session.role === "STAFF" ? await listGoldFundPendingYc().catch(() => []) : [];
  const pendingPanel =
    session.role === "STAFF" ? (
      <GoldFundPendingYcPanel initial={pendingYc} canMutate />
    ) : null;

  const workspace = (
    <FundGoldWorkspace
      initialAccounts={accounts}
      initialStock={stock}
      initialLedger={ledger}
      initialCounts={counts}
      initialTransfers={transfers}
      canMutate={canMutateAdminData(session.role)}
      canTransfer={canTransfer}
      staffOptions={staffOptions}
      storeStockRows={storeStockRows} // ECO0692_ANHNT - fund-gold-same-as-inventory - 25/12/2026
      productTypes={productTypes} // ECO0692_ANHNT - fund-gold-same-as-inventory - 25/12/2026
    />
  );

  // START - Cursor - P24 - 26/12/2026
  if (canAdminRead(session.role)) {
    try {
      const [open, history, sessions] = await Promise.all([ // ECO0692_ANHNT - P26 - 28/12/2026
        listGoldFundDiscrepancies({ status: "OPEN", limit: 10, offset: 0 }),
        listGoldFundDiscrepancies({ status: "RESOLVED", limit: 10, offset: 0 }),
        listGoldFundSessions({ limit: 10, offset: 0 }), // ECO0692_ANHNT - P26 - 28/12/2026
      ]);
      return (
        <>
          {pendingPanel}
          <GoldFundAdminPanel
            canResolve={canMutateAdminData(session.role)}
            initialOpen={open}
            initialHistory={history}
            initialSessions={sessions} // ECO0692_ANHNT - P26 - 28/12/2026
          >
            {workspace}
          </GoldFundAdminPanel>
        </>
      );
    } catch {
      return (
        <>
          {pendingPanel}
          {workspace}
        </>
      );
    }
  }

  if (gate.access.fundRole === "MAIN" || gate.access.fundRole === "SUB") {
    const [peers, peerTransfers] = await Promise.all([
      listGoldFundPeers().catch(() => []),
      listGoldFundTransfers().catch(() => []),
    ]);
    return (
      <>
        {pendingPanel}
        <GoldFundPeerTransfer peers={peers} stock={stock} initialTransfers={peerTransfers} />
        {workspace}
      </>
    );
  }
  // END - Cursor - P24 - 26/12/2026

  return (
    <>
      {pendingPanel}
      {workspace}
    </>
  );
}
