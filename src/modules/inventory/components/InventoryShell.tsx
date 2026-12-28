"use client";

import type { ReactNode } from "react";
import { InventorySubnav } from "./InventorySubnav";
import {
  InventoryTabPendingGate,
  InventoryTabPendingProvider,
} from "./InventoryTabPending";

export function InventoryShell({
  fundStaffRestricted,
  hideReceive = false, // Cursor - inventory-staff-hide - 22/12/2026
  processingOnly = false,
  processingInboundBadge = 0,
  children,
}: {
  fundStaffRestricted: boolean;
  hideReceive?: boolean; // Cursor - inventory-staff-hide - 22/12/2026
  processingOnly?: boolean;
  processingInboundBadge?: number;
  children: ReactNode;
}) {
  return (
    <InventoryTabPendingProvider>
      <div className="flex flex-col gap-4">
        <InventorySubnav
          fundStaffRestricted={fundStaffRestricted}
          hideReceive={hideReceive}
          processingOnly={processingOnly}
          processingInboundBadge={processingInboundBadge}
        />
        <InventoryTabPendingGate>{children}</InventoryTabPendingGate>
      </div>
    </InventoryTabPendingProvider>
  );
}
