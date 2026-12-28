import { ROUTES } from "@/shared/navigation/routes";
import { canAdminRead, roleHomePath, type StaffRole } from "./permissions";
import { resolveCashClerkShellMode } from "@/modules/fund-cash/resolveCashClerkShell";
import { getCashFundState } from "@/modules/fund-cash/main-sub/query";
import { canOpenEmployeeCashModule } from "@/modules/fund-cash/query";
import { canOpenEmployeeGoldModule } from "@/modules/fund-gold/query";

/** Landing route after login — fund quỹ tiền MAIN/clerk trước quầy. */
export async function resolveStaffHomePath(role: StaffRole): Promise<string> {
  if (role === "CUSTOMER_CARE") return ROUTES.pos;
  if (role === "PROCESSING_FACILITY") return ROUTES.inventoryProcessing;
  if (canAdminRead(role)) return roleHomePath(role);

  const clerkMode = await resolveCashClerkShellMode();
  if (clerkMode === "cash_clerk") return ROUTES.fundCash;

  const [cashGate, goldGate] = await Promise.all([
    canOpenEmployeeCashModule().catch(() => null),
    canOpenEmployeeGoldModule().catch(() => null),
  ]);
  const cashFund = cashGate?.allowed && !cashGate.access.isAdmin;
  const goldFund =
    goldGate?.allowed && (goldGate.access.staffAccountId || goldGate.access.isAdmin);
  if (cashFund) {
    const state = await getCashFundState().catch(() => null);
    if (state?.role === "MAIN") return ROUTES.fundCash;
    if (
      !goldGate?.access.staffAccountId &&
      !goldGate?.access.isAdmin &&
      state?.role === "SUB"
    ) {
      return ROUTES.fundCash;
    }
  }

  return roleHomePath(role);
}