"use client";

import type { ReactNode } from "react";
import { InventorySubnav } from "./InventorySubnav";
import {
  InventoryTabPendingGate,
  InventoryTabPendingProvider,
} from "./InventoryTabPending";

export function InventoryShell({
  fundStaffRestricted,
  children,
}: {
  fundStaffRestricted: boolean;
  children: ReactNode;
}) {
  return (
    <InventoryTabPendingProvider>
      <div className="flex flex-col gap-4">
        <InventorySubnav fundStaffRestricted={fundStaffRestricted} />
        <InventoryTabPendingGate>{children}</InventoryTabPendingGate>
      </div>
    </InventoryTabPendingProvider>
  );
}
