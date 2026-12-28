export const STAFF_ROLES = [
  "ADMIN",
  "ADMIN_VIEWER",
  "BRANCH_MANAGER",
  "STAFF",
  "CUSTOMER_CARE",
  "PROCESSING_FACILITY",
] as const; // ECO0692_ANHNT - P22 - 25/12/2026

export type StaffRole = (typeof STAFF_ROLES)[number];

// START - ECO0692_ANHNT - P22 - 25/12/2026
/** Vai trò dùng chung mọi cơ sở (luôn thuộc Cơ sở chính). */
export function isCrossBranchRole(role: StaffRole): boolean {
  return role === "ADMIN" || role === "ADMIN_VIEWER";
}
// END - ECO0692_ANHNT - P22 - 25/12/2026

export type StaffRecord = {
  id: string;
  authUserId: string | null;
  staffNo: string;
  fullName: string;
  email: string;
  phone: string | null;
  role: StaffRole;
  isActive: boolean;
  note: string | null;
  isShared: boolean;
  createdAt: string;
  updatedAt: string;
  // START - ECO0692_ANHNT - P22 - 25/12/2026
  branchId: string | null;
  branchName: string | null;
  // END - ECO0692_ANHNT - P22 - 25/12/2026
};

export type StaffListPage = {
  items: StaffRecord[];
  total: number;
  limit: number;
  offset: number;
};

export type StaffInput = {
  fullName: string;
  email: string;
  phone?: string | null;
  role: StaffRole;
  note?: string | null;
  password?: string;
  isActive?: boolean;
  isShared?: boolean;
  branchId?: string | null; // ECO0692_ANHNT - P22 - 25/12/2026
};
