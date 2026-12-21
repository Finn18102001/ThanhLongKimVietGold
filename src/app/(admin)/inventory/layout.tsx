import type { ReactNode } from "react";
import { InventoryShell } from "@/modules/inventory/components/InventoryShell";
import { getEmployeeCashAccess } from "@/modules/fund-cash/query";
import { getEmployeeGoldAccess } from "@/modules/fund-gold/query";
import { isEmployeeFundEnabled } from "@/modules/settings/query";
import { getPosSession } from "@/shared/auth/session"; // Cursor - inventory-staff-hide - 22/12/2026
import { canAdminRead } from "@/shared/auth/permissions"; // Cursor - inventory-staff-hide - 22/12/2026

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

  return (
    <InventoryShell fundStaffRestricted={fundStaffRestricted} hideReceive={hideReceive}>
      {children}
    </InventoryShell>
  );
  // END - Cursor - inventory-staff-hide - 22/12/2026
}
