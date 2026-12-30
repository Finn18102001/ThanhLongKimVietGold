// START - ECO0692_ANHNT - P26 - 28/12/2026
import { canCrossBranchRead } from "@/shared/auth/permissions";
import { getPosSession } from "@/shared/auth/session";
import { canOpenEmployeeCashModule } from "@/modules/fund-cash/query";
import { getCashFundState } from "@/modules/fund-cash/main-sub/query";
import { canOpenEmployeeGoldModule } from "@/modules/fund-gold/query";
import { getGoldFundState } from "@/modules/fund-gold/main-sub/query";

export async function checkFundSessionGate(): Promise<{ needsGate: boolean; kickAuth: boolean }> {
  const blocked = await checkFundSessionBlocked();
  let kickAuth = false;
  try {
    const { createServerSupabase } = await import("@/shared/supabase/server");
    const supabase = await createServerSupabase();
    const alive = await supabase.rpc("pos_fund_auth_session_alive");
    kickAuth = !alive.error && (alive.data as { alive?: boolean } | null)?.alive === false;
  } catch {
    kickAuth = false;
  }
  return { needsGate: blocked, kickAuth };
}

/** Chỉ chặn full-shell (quỹ phụ khi chính chưa mở). Mở ca MAIN → modal khi thao tác. */
export async function checkFundSessionBlocked(): Promise<boolean> {
  const session = await getPosSession();
  if (!session || canCrossBranchRead(session.role)) return false;

  const [cashGate, goldGate] = await Promise.all([
    canOpenEmployeeCashModule().catch(() => null),
    canOpenEmployeeGoldModule().catch(() => null),
  ]);
  const [cash, gold] = await Promise.all([
    cashGate?.allowed ? getCashFundState() : Promise.resolve(null),
    goldGate?.allowed ? getGoldFundState() : Promise.resolve(null),
  ]);

  return Boolean(
    (gold?.role === "SUB" && gold.blocked) || (cash?.role === "SUB" && cash.blocked),
  );
}
// END - ECO0692_ANHNT - P26 - 28/12/2026

// START - ECO0692_ANHNT - P28 - 28/12/2026
/** GET /api/fund-session/gate — polled by FundSessionWatch outside the Server Action queue. */
export async function handleFundSessionGateGet(): Promise<Response> {
  const result = await checkFundSessionGate().catch(() => ({ needsGate: false, kickAuth: false }));
  return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
}
// END - ECO0692_ANHNT - P28 - 28/12/2026
