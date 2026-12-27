import type { StaffRole } from "@/shared/auth/permissions";
import { canCrossBranchRead } from "@/shared/auth/permissions";

export function wantsAllBranches(
  requested: boolean | string | null | undefined,
  role: StaffRole | null | undefined,
): boolean {
  const asked = requested === true || requested === "all" || requested === "1";
  return asked && Boolean(role && canCrossBranchRead(role));
}
