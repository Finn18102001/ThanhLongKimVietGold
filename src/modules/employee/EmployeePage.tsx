import { getPosSession } from "@/shared/auth/session";
import { canMutateStaff } from "@/shared/auth/permissions";
import { getBranchContext } from "@/modules/branch/query"; // ECO0692_ANHNT - P22 - 25/12/2026
import { EmployeeDirectory } from "./EmployeeDirectory";
import { listStaff } from "./query";

export async function EmployeePage() {
  // START - ECO0692_ANHNT - P22 - 25/12/2026
  const [session, initial, branchContext] = await Promise.all([
    getPosSession(),
    listStaff({ limit: 50, offset: 0 }),
    getBranchContext(),
  ]);
  return (
    <EmployeeDirectory
      initial={initial}
      canMutate={session ? canMutateStaff(session.role) : false}
      managerOnly={session?.role === "BRANCH_MANAGER"}
      branches={branchContext.branches}
      defaultBranchId={branchContext.currentBranchId}
      branchesReady={branchContext.ready}
    />
  );
  // END - ECO0692_ANHNT - P22 - 25/12/2026
}
