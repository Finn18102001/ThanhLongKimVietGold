import { signOut } from "@/app/login/actions";
import { PermissionGate } from "@/shared/auth/PermissionGate";
import { canAdminRead, canCrossBranchRead, type StaffRole } from "@/shared/auth/permissions";
import { getPosSession } from "@/shared/auth/session";
import { msUntil } from "@/shared/auth/session-policy";
import { AdminShell } from "@/shared/layout/AdminShell";
import { formatViDate } from "@/shared/lib/datetime";
import { createServerSupabase } from "@/shared/supabase/server";
import { canOpenEmployeeCashModule } from "@/modules/fund-cash/query";
import { canOpenEmployeeGoldModule } from "@/modules/fund-gold/query";
import { openWorkShiftBestEffort } from "@/modules/work-shift/shift-lifecycle";
// START - Cursor - P23 - 25/12/2026
import { CashFundSubBlocked } from "@/modules/fund-cash/main-sub/CashFundSubBlocked";
import {
  getCashFundState,
  getDiscrepancyBadge,
  listOwnerOptions,
} from "@/modules/fund-cash/main-sub/query";
import { ROUTES } from "@/shared/navigation/routes";
// END - Cursor - P23 - 25/12/2026
// START - Cursor - P24 - 26/12/2026
import { GoldFundSubBlocked } from "@/modules/fund-gold/main-sub/GoldFundSubBlocked";
import {
  getGoldFundDiscrepancyBadge,
  getGoldFundState,
  listGoldFundOwnerOptions,
} from "@/modules/fund-gold/main-sub/query";
// END - Cursor - P24 - 26/12/2026
// START - ECO0692_ANHNT - P22 - 25/12/2026
import { BranchSwitcher } from "@/modules/branch/components/BranchSwitcher";
import { getBranchContext } from "@/modules/branch/query";
import { countOpenTransferDiscrepancies } from "@/modules/branch-transfer/query";
import { FundSessionWatch } from "./_fund-session/FundSessionWatch"; // ECO0692_ANHNT - P26 - 28/12/2026
import { ShiftCloseLogout } from "./_fund-session/ShiftCloseLogout"; // ECO0692_ANHNT - P26 - 28/12/2026
import { FundOpeningProvider } from "./_fund-session/FundOpeningProvider";
import { resolveStaffHomePath } from "@/shared/auth/home-path";
import { resolveCashClerkShellMode } from "@/modules/fund-cash/resolveCashClerkShell";
// END - ECO0692_ANHNT - P22 - 25/12/2026
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  // START - ECO0692_ANHNT - P28 - 28/12/2026
  // proxy already verified the JWT; pos_get_session runs under it, so Auth getUser is only for the fallback.
  const session = await getPosSession();
  if (!session) {
    const supabase = await createServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      redirect("/login");
    }
  // END - ECO0692_ANHNT - P28 - 28/12/2026
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[var(--tlkv-bg)] px-4">
        <div className="w-full max-w-md border-t-2 border-[var(--tlkv-red)] bg-white px-8 py-10 shadow-[var(--tlkv-shadow)]">
          <p className="text-[11px] font-semibold tracking-[0.16em] text-[var(--tlkv-faint)] uppercase">
            Chưa được cấp quyền POS
          </p>
          <h1 className="mt-3 text-[22px] font-semibold tracking-tight">
            Tài khoản chưa vào được hệ thống
          </h1>
          <p className="mt-3 text-[14px] leading-relaxed text-[var(--tlkv-muted)]">
            Bạn đang đăng nhập{user.email ? ` với ${user.email}` : ""}. Tài khoản này chưa có trong
            danh sách nhân viên POS (hoặc đã bị tắt). Nhờ quản trị thêm ở mục Nhân viên.
          </p>
          <form action={signOut} className="mt-8">
            <button
              type="submit"
              className="h-11 border border-[var(--tlkv-line)] px-5 text-[13px] font-medium hover:bg-[var(--tlkv-bg)]"
            >
              Đăng xuất
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Future 3 — mọi ADMIN phải verify OTP trước admin shell.
  if (session.otp?.required && !session.otp.verified) {
    redirect(`/login/otp?next=${encodeURIComponent("/")}`);
  }

  // Future 2 — absolute 24h (all roles; ADMIN clock starts after OTP).
  // Server Components cannot clear auth cookies; /login/expired signs out then returns to /login.
  if (msUntil(session.sessionExpiresAt) === 0) {
    redirect("/login/expired?reason=session");
  }

  // Future 1 — work hours for non-Admin only (UX early exit; SQL require_* remains SoT).
  if (
    !canCrossBranchRead(session.role) &&
    session.workHours?.applies &&
    !session.workHours.within
  ) {
    redirect("/login/expired?reason=work_hours");
  }

  // P11 — ensure STAFF ca đang mở khi còn trong khung giờ (idempotent; mid-session deploy).
  if (
    !canCrossBranchRead(session.role) &&
    session.workHours?.applies &&
    session.workHours.within
  ) {
    await openWorkShiftBestEffort();
  }

  const role = session.role as StaffRole;

  // PERF-002: parallel gates (same allow rules); React.cache dedupes with page shell.
  const [cashGate, goldGate, branchContext] = await Promise.all([
    canOpenEmployeeCashModule().catch(() => null),
    canOpenEmployeeGoldModule().catch(() => null),
    getBranchContext().catch(() => null), // ECO0692_ANHNT - P22 - 25/12/2026
  ]);
  const showFundCash = cashGate?.allowed === true;
  const showFundGold = goldGate?.allowed === true;

  // START - Cursor - P23 - 25/12/2026
  const isAdminReader = canCrossBranchRead(role);
  const [fundState, discrepancyBadge] = await Promise.all([
    showFundCash && !isAdminReader ? getCashFundState() : Promise.resolve(null),
    showFundCash && isAdminReader ? getDiscrepancyBadge() : Promise.resolve(null),
  ]);
  const fundBlocked = fundState?.role === "SUB" && fundState.blocked;
  const fundNeedsOpening = fundState?.role === "MAIN" && fundState.needsOpening;
  const fundOwners = fundNeedsOpening ? await listOwnerOptions().catch(() => []) : [];
  // END - Cursor - P23 - 25/12/2026

  // START - Cursor - P24 - 26/12/2026
  const [goldFundState, goldDiscrepancyBadge, transferDiscCount] = await Promise.all([
    showFundGold && !isAdminReader ? getGoldFundState() : Promise.resolve(null),
    showFundGold && isAdminReader ? getGoldFundDiscrepancyBadge() : Promise.resolve(null),
    isAdminReader ? countOpenTransferDiscrepancies() : Promise.resolve(0),
  ]);
  const goldFundBlocked = goldFundState?.role === "SUB" && goldFundState.blocked;
  const goldFundNeedsOpening = goldFundState?.role === "MAIN" && goldFundState.needsOpening;
  const goldFundOwners = goldFundNeedsOpening ? await listGoldFundOwnerOptions().catch(() => []) : [];
  // START - ECO0692_ANHNT - P26 - 28/12/2026
  const cashBadgeCount = discrepancyBadge ? discrepancyBadge.unseen + discrepancyBadge.uncheckedUnseen : 0;
  const goldBadgeCount = goldDiscrepancyBadge
    ? goldDiscrepancyBadge.unseen + goldDiscrepancyBadge.uncheckedUnseen
    : 0;
  const navBadges = {
    ...(cashBadgeCount > 0 ? { [ROUTES.fundCash]: cashBadgeCount } : {}),
    ...(goldBadgeCount > 0 ? { [ROUTES.fundGold]: goldBadgeCount } : {}),
    ...(transferDiscCount > 0 ? { [ROUTES.goldManagement]: transferDiscCount } : {}),
  };
  // END - ECO0692_ANHNT - P26 - 28/12/2026
  // END - Cursor - P24 - 26/12/2026
  // START - ECO0692_ANHNT - P26 - 28/12/2026
  const fundGateShown = goldFundBlocked || fundBlocked;
  const watchFundSession = !fundGateShown && (goldFundState?.role != null || fundState?.role != null);
  const cashOpeningPayload =
    fundNeedsOpening && fundState && !isAdminReader
      ? { state: fundState, owners: fundOwners, loadedAt: new Date().toISOString() }
      : null;
  const goldOpeningPayload =
    goldFundNeedsOpening && goldFundState && !isAdminReader
      ? { state: goldFundState, owners: goldFundOwners, loadedAt: new Date().toISOString() }
      : null;

  const activeBranch =
    branchContext?.branches.find((b) => b.id === branchContext.currentBranchId) ?? null;
  const branchManagerMain = role === "BRANCH_MANAGER" && activeBranch?.isMain === true;

  const [staffHomePath, cashClerkMode] = await Promise.all([
    resolveStaffHomePath(role),
    resolveCashClerkShellMode(),
  ]);
  const cashFundPrimaryNav =
    cashClerkMode === "cash_clerk" ||
    (showFundCash && fundState?.role === "MAIN" && !isAdminReader);
  const hideLabelPrintNav = showFundCash && !canAdminRead(role) && !isAdminReader;
  const goldMainActive = !fundGateShown && goldFundState?.role === "MAIN" && goldFundState.mySession != null;
  const cashMainActive = !fundGateShown && fundState?.role === "MAIN" && fundState.mySession != null;
  const workEndAt = session.workHours?.applies ? (session.workHours.endAt ?? null) : null;
  const shiftCloseAt =
    [workEndAt, session.sessionExpiresAt]
      .filter((v): v is string => Boolean(v) && !Number.isNaN(Date.parse(v as string)))
      .sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null;
  // END - ECO0692_ANHNT - P26 - 28/12/2026

  return (
    <AdminShell
      businessDateLabel={formatViDate(session.businessDate)}
      userEmail={session.email}
      userName={session.fullName}
      role={role}
      showFundCash={showFundCash}
      showFundGold={showFundGold}
      navProfile={{ cashFundPrimaryNav, hideLabelPrint: hideLabelPrintNav, branchManagerMain }}
      sessionExpiresAt={session.sessionExpiresAt}
      workHoursApplies={Boolean(session.workHours?.applies)}
      workHoursEndAt={session.workHours?.endAt ?? null}
      navBadges={Object.keys(navBadges).length > 0 ? navBadges : undefined} // Cursor - P23/P24 - 26/12/2026
      branchSlot={branchContext ? <BranchSwitcher context={branchContext} /> : null} // ECO0692_ANHNT - P22 - 25/12/2026
      logoutSlot={ // ECO0692_ANHNT - P26 - 28/12/2026
        <ShiftCloseLogout goldMain={goldMainActive} cashMain={cashMainActive} closeAt={shiftCloseAt} /> // ECO0692_ANHNT - P26 - 28/12/2026
      }
    >
      {/* START - Cursor - P24 - 26/12/2026 */}
      {goldFundBlocked ? (
        <GoldFundSubBlocked accountName={goldFundState?.account?.name ?? "Quỹ vàng phụ"} />
      ) : fundBlocked ? (
        <CashFundSubBlocked accountName={fundState?.qtAccount?.name ?? "Quỹ tiền phụ"} />
      ) : (
        <FundOpeningProvider cash={cashOpeningPayload} gold={goldOpeningPayload}>
          <PermissionGate
            role={role}
            branchManagerMain={branchManagerMain}
            homePath={staffHomePath}
          >
            {children}
          </PermissionGate>
        </FundOpeningProvider>
      )}
      {/* END - Cursor - P24 - 26/12/2026 */}
      {watchFundSession ? <FundSessionWatch /> : null} {/* ECO0692_ANHNT - P26 - 28/12/2026 */}
    </AdminShell>
  );
}
