import { redirect } from "next/navigation";
import { getPosSession } from "@/shared/auth/session";
import { canAdminRead, canMutateAdminData, roleHomePath } from "@/shared/auth/permissions";
import {
  EMPLOYEE_FUND_FLAG_KEY,
  type EmployeeFundFlagState,
} from "@/shared/lib/feature-flags";
import { getEmployeeFundFlagState } from "./query";
import { SettingsWorkspace } from "./SettingsWorkspace";

const FALLBACK_FLAG: EmployeeFundFlagState = {
  enabled: false,
  dbEnabled: false,
  forceOff: false,
  updatedAt: null,
  updatedBy: null,
};

const P10_TOGGLE_ALLOWED_EMAIL = "tuananh18101@gmail.com"; // Cursor - p10-toggle-owner-only - 25/12/2026

export async function SettingsPage() {
  const session = await getPosSession();
  if (!session || !canAdminRead(session.role)) {
    redirect(roleHomePath(session?.role ?? "STAFF"));
  }

  let initialFlag = FALLBACK_FLAG;
  try {
    initialFlag = await getEmployeeFundFlagState();
  } catch {
    initialFlag = {
      ...FALLBACK_FLAG,
      updatedBy: `fallback:${EMPLOYEE_FUND_FLAG_KEY}`,
    };
  }

  // START - Cursor - p10-toggle-owner-only - 25/12/2026
  const canToggleP10 =
    canMutateAdminData(session.role) &&
    session.email.trim().toLowerCase() === P10_TOGGLE_ALLOWED_EMAIL;
  // END - Cursor - p10-toggle-owner-only - 25/12/2026

  return (
    <SettingsWorkspace
      initialFlag={initialFlag}
      canMutate={canToggleP10} // Cursor - p10-toggle-owner-only - 25/12/2026
    />
  );
}
