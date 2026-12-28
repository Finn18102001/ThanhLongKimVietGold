import type { StaffRole } from "./types";

export const ROLE_LABEL: Record<StaffRole, string> = {
  ADMIN: "Quản trị",
  ADMIN_VIEWER: "Quản trị (chỉ xem)",
  BRANCH_MANAGER: "Quản lý cơ sở", // ECO0692_ANHNT - P22 - 25/12/2026
  CUSTOMER_CARE: "Chăm sóc KH",
  PROCESSING_FACILITY: "Xưởng gia công",
  STAFF: "Nhân viên",
};

export function roleBadgeClass(role: StaffRole): string {
  if (role === "ADMIN") return "bg-[var(--tlkv-red-soft)] text-[var(--tlkv-red)]";
  if (role === "ADMIN_VIEWER") return "bg-[var(--tlkv-amber-soft)] text-[var(--tlkv-amber)]";
  if (role === "BRANCH_MANAGER") return "bg-sky-50 text-sky-700"; // ECO0692_ANHNT - P22 - 25/12/2026
  return "bg-[var(--tlkv-bg)] text-[var(--tlkv-ink)]";
}

export function staffInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}
