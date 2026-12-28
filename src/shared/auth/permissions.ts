import { ROUTES } from "@/shared/navigation/routes";

export type StaffRole =
  | "ADMIN"
  | "STAFF"
  | "ADMIN_VIEWER"
  | "BRANCH_MANAGER"
  | "CUSTOMER_CARE"
  | "PROCESSING_FACILITY";

/** Routes hidden for every role until the feature is released. */
export const HIDDEN_RELEASE_HREFS = new Set<string>([ROUTES.returns]);

/** Spec §26 — routes STAFF may open. Everything else is admin-only. */
/** Chăm sóc KH: chỉ quầy xem giá / quét — không HĐ. */
export const CUSTOMER_CARE_ALLOWED_HREFS = new Set<string>([ROUTES.pos, ROUTES.purchase]);

/** Xưởng gia công — /inventory chỉ để redirect sang Gia công (xem inventory/page.tsx). */
export const PROCESSING_FACILITY_ALLOWED_HREFS = new Set<string>([
  ROUTES.inventory,
  ROUTES.inventoryProcessing,
  ROUTES.inventoryProcessingHistory,
]);

export const STAFF_ALLOWED_HREFS = new Set<string>([
  ROUTES.pos,
  ROUTES.purchase,
  ROUTES.inventory,
  // Nhập hàng (/inventory/receive) admin-only — Cursor - inventory-staff-hide - 22/12/2026
  ROUTES.inventoryOutbound,
  ROUTES.inventoryHistory,
  ROUTES.labelPrint,
  ROUTES.customers,
  ROUTES.invoices,
  ROUTES.fundCash,
  ROUTES.fundGold,
]);

// START - Cursor - inventory-staff-hide - 22/12/2026
/** Sub-routes STAFF may not open even though a parent prefix is allowed. */
export const STAFF_DENIED_HREFS = new Set<string>([ROUTES.inventoryReceive]);
// END - Cursor - inventory-staff-hide - 22/12/2026

/** Spec §26 — ADMIN sees all main + quản trị items. */
/** Quản lý cơ sở chính: ẩn vận hành kho + dòng tiền (P29). */
export const MAIN_BRANCH_MANAGER_DENIED_HREFS = new Set<string>([
  ROUTES.inventoryOrder,
  ROUTES.inventoryReceive,
  ROUTES.inventoryAccessory,
  ROUTES.inventoryProcessing,
  ROUTES.inventoryAdjust,
  ROUTES.cashflow,
]);

export const ADMIN_ONLY_HREFS = new Set<string>([
  ROUTES.dashboard,
  ROUTES.cashflow,
  ROUTES.fundCash,
  ROUTES.fundGold,
  ROUTES.reports,
  ROUTES.reportsRevenue,
  ROUTES.products,
  ROUTES.categories,
  ROUTES.employees,
  ROUTES.branches, // ECO0692_ANHNT - P22 - 25/12/2026
  ROUTES.suppliers,
  ROUTES.settings,
  ROUTES.audit,
  ROUTES.workShifts,
  ROUTES.form02,
  ROUTES.cashVouchers,
  ROUTES.vouchers,
  ROUTES.goldManagement,
  ROUTES.inventoryAdjust,
  ROUTES.inventoryCount,
]);

/** Full admin — may mutate admin data (void UI, cash write, staff CRUD, …). */
export function isFullAdmin(role: StaffRole): boolean {
  return role === "ADMIN";
}

/** ADMIN or ADMIN_VIEWER — may open admin routes and read admin reports. */
export function canAdminRead(role: StaffRole): boolean {
  return role === "ADMIN" || role === "ADMIN_VIEWER" || role === "BRANCH_MANAGER";
}

/** Cross-branch admin readers. BRANCH_MANAGER reads only its own branch. */
export function canCrossBranchRead(role: StaffRole): boolean {
  return role === "ADMIN" || role === "ADMIN_VIEWER";
}

/** May perform STAFF-level business mutations (POS, customer, collect, mua vào). */
export function canStaffMutate(role: StaffRole): boolean {
  if (role === "CUSTOMER_CARE") return false;
  return role === "ADMIN" || role === "STAFF" || role === "ADMIN_VIEWER" || role === "BRANCH_MANAGER";
}

export function isCustomerCare(role: StaffRole): boolean {
  return role === "CUSTOMER_CARE";
}

export function isProcessingFacility(role: StaffRole): boolean {
  return role === "PROCESSING_FACILITY";
}

export function isMainBranchManagerRestricted(role: StaffRole, branchIsMain: boolean): boolean {
  return role === "BRANCH_MANAGER" && branchIsMain;
}

/** STAFF CRUD: ADMIN, or BRANCH_MANAGER for STAFF of the same branch. */
export function canMutateStaff(role: StaffRole): boolean {
  return role === "ADMIN" || role === "BRANCH_MANAGER";
}

/** Create / cancel / receive gold transfers (Q19). */
export function canTransferGold(role: StaffRole): boolean {
  return role === "ADMIN" || role === "BRANCH_MANAGER";
}

/** Admin write gate used by UI + server actions (not STAFF). */
export function canMutateAdminData(role: StaffRole): boolean {
  return role === "ADMIN";
}

export function roleHomePath(role: StaffRole): string {
  if (role === "CUSTOMER_CARE") return ROUTES.pos;
  if (role === "PROCESSING_FACILITY") return ROUTES.inventoryProcessing;
  return canAdminRead(role) ? ROUTES.dashboard : ROUTES.pos;
}

function isHiddenReleasePath(pathname: string): boolean {
  for (const href of HIDDEN_RELEASE_HREFS) {
    if (pathname === href || pathname.startsWith(`${href}/`)) {
      return true;
    }
  }
  return false;
}

export function canAccessPath(
  role: StaffRole,
  pathname: string,
  opts?: { branchManagerMain?: boolean },
): boolean {
  const path = pathname.split("?")[0] || "/";

  if (isHiddenReleasePath(path)) {
    return false;
  }

  if (role === "BRANCH_MANAGER" && (path === ROUTES.branches || path.startsWith(`${ROUTES.branches}/`))) {
    return false;
  }

  if (opts?.branchManagerMain) {
    for (const href of MAIN_BRANCH_MANAGER_DENIED_HREFS) {
      if (path === href || path.startsWith(`${href}/`)) return false;
    }
  }

  if (role === "CUSTOMER_CARE") {
    for (const href of CUSTOMER_CARE_ALLOWED_HREFS) {
      if (path === href || path.startsWith(`${href}/`)) return true;
    }
    return false;
  }

  if (role === "PROCESSING_FACILITY") {
    for (const href of PROCESSING_FACILITY_ALLOWED_HREFS) {
      if (path === href || path.startsWith(`${href}/`)) return true;
    }
    return false;
  }

  if (canAdminRead(role)) {
    if (opts?.branchManagerMain) {
      for (const href of MAIN_BRANCH_MANAGER_DENIED_HREFS) {
        if (path === href || path.startsWith(`${href}/`)) return false;
      }
    }
    return true;
  }

  if (path === ROUTES.dashboard || path === "/") {
    return false;
  }

  // START - Cursor - inventory-staff-hide - 22/12/2026
  for (const href of STAFF_DENIED_HREFS) {
    if (path === href || path.startsWith(`${href}/`)) {
      return false;
    }
  }
  // END - Cursor - inventory-staff-hide - 22/12/2026

  for (const href of STAFF_ALLOWED_HREFS) {
    if (path === href || path.startsWith(`${href}/`)) {
      return true;
    }
  }

  return false;
}

export function roleLabel(role: StaffRole): string {
  if (role === "ADMIN") return "Quản trị";
  if (role === "ADMIN_VIEWER") return "Quản trị (chỉ xem)";
  if (role === "BRANCH_MANAGER") return "Quản lý cơ sở";
  if (role === "CUSTOMER_CARE") return "Chăm sóc KH";
  if (role === "PROCESSING_FACILITY") return "Xưởng gia công";
  return "Nhân viên";
}
