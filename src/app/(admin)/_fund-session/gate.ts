// START - ECO0692_ANHNT - P26 - 28/12/2026
import { canCrossBranchRead } from "@/shared/auth/permissions";
import { getPosSession } from "@/shared/auth/session";
import { canOpenEmployeeCashModule } from "@/modules/fund-cash/query";
import { getCashFundState } from "@/modules/fund-cash/main-sub/query";
import { canOpenEmployeeGoldModule } from "@/modules/fund-gold/query";
import { getGoldFundState } from "@/modules/fund-gold/main-sub/query";

export async function checkFundSessionGate(): Promise<{ needsGate: boolean }> {
  const session = await getPosSession();
  if (!session || canCrossBranchRead(session.role)) return { needsGate: false };

  const [cashGate, goldGate] = await Promise.all([
    canOpenEmployeeCashModule().catch(() => null),
    canOpenEmployeeGoldModule().catch(() => null),
  ]);
  const [cash, gold] = await Promise.all([
    cashGate?.allowed ? getCashFundState() : Promise.resolve(null),
    goldGate?.allowed ? getGoldFundState() : Promise.resolve(null),
  ]);

  const goldNeedsGate =
    (gold?.role === "MAIN" && gold.needsOpening) || (gold?.role === "SUB" && gold.blocked);
  const cashNeedsGate =
    (cash?.role === "MAIN" && cash.needsOpening) || (cash?.role === "SUB" && cash.blocked);
  return { needsGate: Boolean(goldNeedsGate || cashNeedsGate) };
}
// END - ECO0692_ANHNT - P26 - 28/12/2026

// START - ECO0692_ANHNT - P28 - 28/12/2026
/** GET /api/fund-session/gate — polled by FundSessionWatch outside the Server Action queue. */
export async function handleFundSessionGateGet(): Promise<Response> {
  const result = await checkFundSessionGate().catch(() => ({ needsGate: false }));
  return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
}
// END - ECO0692_ANHNT - P28 - 28/12/2026
