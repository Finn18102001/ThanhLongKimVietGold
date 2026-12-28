import type { ReactNode } from "react";
import { InventoryShell } from "@/modules/inventory/components/InventoryShell";
import { getEmployeeCashAccess } from "@/modules/fund-cash/query";
import { getEmployeeGoldAccess } from "@/modules/fund-gold/query";
import { isEmployeeFundEnabled } from "@/modules/settings/query";
import { getPosSession } from "@/shared/auth/session"; // Cursor - inventory-staff-hide - 22/12/2026
import {
  canAdminRead,
  canMutateAdminData,
  isProcessingFacility,
} from "@/shared/auth/permissions"; // Cursor - inventory-staff-hide - 22/12/2026
import { getProcessingWorkspaceCounts } from "@/modules/inventory/processing-actions";
import { getBranchContext } from "@/modules/branch/query";

export default async function InventoryLayout({ children }: { children: ReactNode }) {
  let fundStaffRestricted = false;
  try {
    const flagOn = await isEmployeeFundEnabled();
    if (flagOn) {
      const [cash, gold] = await Promise.all([
        getEmployeeCashAccess(),
        getEmployeeGoldAccess(),
      ]);
      const isAdmin = cash.isAdmin || gold.isAdmin;
      const isFundStaff =
        Boolean(cash.staffAccountId || gold.staffAccountId) && !isAdmin;
      fundStaffRestricted = isFundStaff;
    }
  } catch {
    fundStaffRestricted = false;
  }

  // START - Cursor - inventory-staff-hide - 22/12/2026
  const session = await getPosSession();
  const hideReceive = !session || !canAdminRead(session.role);
  let branchManagerMainOpsHidden = false;
  if (session?.role === "BRANCH_MANAGER") {
    try {
      const branch = await getBranchContext();
      const active = branch.branches.find((b) => b.id === branch.currentBranchId);
      branchManagerMainOpsHidden = active?.isMain === true;
    } catch {
      branchManagerMainOpsHidden = false;
    }
  }

  const processingOnly = session != null && isProcessingFacility(session.role);
  let processingInboundBadge = 0;
  if (session && canMutateAdminData(session.role)) {
    const counts = await getProcessingWorkspaceCounts().catch(() => null);
    if (counts?.ok) processingInboundBadge = counts.data.pendingInbound;
  }

  return (
    <InventoryShell
      fundStaffRestricted={fundStaffRestricted || branchManagerMainOpsHidden}
      hideReceive={hideReceive}
      processingOnly={processingOnly}
      processingInboundBadge={processingInboundBadge}
    >
      {children}
    </InventoryShell>
  );
  // END - Cursor - inventory-staff-hide - 22/12/2026
}
