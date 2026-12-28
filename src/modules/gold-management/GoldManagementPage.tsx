import { getPosSession } from "@/shared/auth/session";
import { canCrossBranchRead, isFullAdmin } from "@/shared/auth/permissions";
import { listTransferDiscrepancies } from "@/modules/branch-transfer/query";
import { GoldManagementWorkspace } from "./components/GoldManagementWorkspace";
import { listGoldObligations } from "./query";

export async function GoldManagementPage() {
  const session = await getPosSession();
  const showDiscrepancy = session ? canCrossBranchRead(session.role) : false;
  const [{ rows, summary, from, to }, discrepancies] = await Promise.all([
    listGoldObligations(),
    showDiscrepancy ? listTransferDiscrepancies() : Promise.resolve({ openCount: 0, items: [] }),
  ]);
  return (
    <GoldManagementWorkspace
      initialRows={rows}
      initialSummary={summary}
      initialFrom={from}
      initialTo={to}
      discrepancies={discrepancies.items}
      showDiscrepancy={showDiscrepancy}
      canResolveDiscrepancy={session ? isFullAdmin(session.role) : false}
    />
  );
}
