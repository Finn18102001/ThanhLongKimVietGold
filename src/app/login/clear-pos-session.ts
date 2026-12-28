import {
  OTP_REQUIRED_MESSAGE,
  SESSION_EXPIRED_MESSAGE,
  WORK_HOURS_ENDED_MESSAGE,
} from "@/shared/auth/session-policy";
import { closeCashFundSessionBestEffort } from "@/modules/fund-cash/main-sub/actions";
import { closeGoldFundSessionBestEffort } from "@/modules/fund-gold/main-sub/actions";
import { closeWorkShiftBestEffort } from "@/modules/work-shift/shift-lifecycle";
import { createServerSupabase } from "@/shared/supabase/server";

export type ForceSignOutReason = "session" | "work_hours" | "otp";

export function forceSignOutMessage(reason?: string): string {
  if (reason === "session") return SESSION_EXPIRED_MESSAGE;
  if (reason === "work_hours") return WORK_HOURS_ENDED_MESSAGE;
  if (reason === "otp") return OTP_REQUIRED_MESSAGE;
  return reason?.trim() || WORK_HOURS_ENDED_MESSAGE;
}

export function forceSignOutLoginPath(reason?: string): string {
  return `/login?error=${encodeURIComponent(forceSignOutMessage(reason))}`;
}

/** Cookie writes work in Server Actions and Route Handlers, not in Server Components. */
export async function clearPosAuthSession(reason?: string): Promise<void> {
  const fundReason = reason === "work_hours" ? "auto_end_of_day" : "logout";
  await closeCashFundSessionBestEffort(fundReason);
  await closeGoldFundSessionBestEffort(fundReason);
  await closeWorkShiftBestEffort(fundReason);
  const supabase = await createServerSupabase();
  await supabase.auth.signOut({ scope: "local" });
}
