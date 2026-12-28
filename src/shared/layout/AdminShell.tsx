"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowsClockwise, CalendarBlank } from "@phosphor-icons/react";
import { isNavActive, navForRole, type NavProfileOpts } from "./nav";
import { shouldPrefetchNavHref } from "./prefetch-routes";
import { signOut } from "@/app/login/actions";
import { SessionExpiryGuard } from "@/shared/auth/SessionExpiryGuard";
import { BrandLockup } from "@/shared/brand/BrandLockup";
import { GlobalSearch } from "@/shared/search/GlobalSearch";
import { roleLabel, type StaffRole } from "@/shared/auth/permissions";
import { PageLoadingSkeleton } from "@/shared/ui/PageLoadingSkeleton";

// START - ECO0692_ANHNT - admin-route-skeleton - 16/12/2026
/** True when sidebar click targets a different route than the one still painted. */
function isPendingAwayFromPath(pendingHref: string, pathname: string): boolean {
  const target = pendingHref.split("?")[0] || pendingHref;
  if (target === "/") return pathname !== "/";
  return !(pathname === target || pathname.startsWith(`${target}/`));
}
// END - ECO0692_ANHNT - admin-route-skeleton - 16/12/2026

// START - Cursor - P23 - 25/12/2026
function NavBadge({ count }: { count?: number }) {
  if (!count || count <= 0) return null;
  return (
    <span
      aria-label={`${count} thông báo`}
      className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--tlkv-red)] px-1.5 text-[11px] font-semibold text-white tabular-nums"
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}
// END - Cursor - P23 - 25/12/2026

export function AdminShell({
  children,
  businessDateLabel,
  userEmail,
  userName,
  role,
  showFundCash = false,
  showFundGold = false,
  sessionExpiresAt = null,
  workHoursApplies = false,
  workHoursEndAt = null,
  navBadges, // Cursor - P23 - 25/12/2026
  branchSlot, // ECO0692_ANHNT - P22 - 25/12/2026
  logoutSlot, // ECO0692_ANHNT - P26 - 28/12/2026
  navProfile,
}: {
  children: ReactNode;
  businessDateLabel: string;
  userEmail: string;
  userName: string;
  role: StaffRole;
  showFundCash?: boolean;
  showFundGold?: boolean;
  sessionExpiresAt?: string | null;
  workHoursApplies?: boolean;
  workHoursEndAt?: string | null;
  /** Red count pill next to a nav href (0 / missing = hidden). */
  navBadges?: Record<string, number>; // Cursor - P23 - 25/12/2026
  branchSlot?: ReactNode; // ECO0692_ANHNT - P22 - 25/12/2026
  logoutSlot?: ReactNode; // ECO0692_ANHNT - P26 - 28/12/2026
  navProfile?: NavProfileOpts;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { main, admin } = navForRole(role, {
    showFundCash,
    showFundGold,
    ...navProfile,
  });
  const showAdminSection = admin.length > 0;
  // START - ECO0692_ANHNT - admin-route-skeleton - 16/12/2026
  // Highlight tab ngay khi click — không chờ RSC/API xong mới đổi pathname.
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);
  const activePath = pendingHref ?? pathname;
  // Soft nav giữ UI tab cũ đến khi RSC xong — che ngay bằng skeleton khi đã click tab khác.
  const showRouteSkeleton =
    pendingHref != null && isPendingAwayFromPath(pendingHref, pathname);
  // END - ECO0692_ANHNT - admin-route-skeleton - 16/12/2026
  // PERF-004: one intentional prefetch per href per shell mount (no hover thrash).
  const prefetchedRef = useRef(new Set<string>());
  function prefetchIfLight(href: string) {
    if (!shouldPrefetchNavHref(href)) return;
    if (prefetchedRef.current.has(href)) return;
    prefetchedRef.current.add(href);
    router.prefetch(href);
  }

  return (
    <div className="flex min-h-[100dvh] bg-[var(--tlkv-bg)] print:min-h-0 print:block">
      <SessionExpiryGuard
        sessionExpiresAt={sessionExpiresAt}
        workHoursApplies={workHoursApplies}
        workHoursEndAt={workHoursEndAt}
      />
      <aside className="sticky top-0 flex h-[100dvh] w-[280px] shrink-0 flex-col border-r border-[var(--tlkv-line)] bg-white print:hidden">
        <BrandLockup variant="sidebar" href={role === "STAFF" ? "/pos" : "/"} />

        <nav className="flex-1 overflow-y-auto px-3 pb-3">
          <ul className="space-y-0.5">
            {main.map((item) => {
              const active = isNavActive(activePath, item.href);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    prefetch={false}
                    onMouseEnter={() => prefetchIfLight(item.href)}
                    onFocus={() => prefetchIfLight(item.href)}
                    onClick={() => setPendingHref(item.href)}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13.5px] transition-colors ${
                      active
                        ? "bg-[var(--tlkv-red-soft)] font-semibold text-[var(--tlkv-red)]"
                        : "font-medium text-[var(--tlkv-text)] hover:bg-[var(--tlkv-bg)]"
                    }`}
                  >
                    <Icon
                      size={18}
                      weight={active ? "bold" : "regular"}
                      className="shrink-0"
                    />
                    <span>{item.label}</span>
                    <NavBadge count={navBadges?.[item.href]} />{/* Cursor - P23 - 25/12/2026 */}
                  </Link>
                </li>
              );
            })}
          </ul>

          {showAdminSection ? (
            <>
              <p className="mt-5 mb-2 px-3 text-[11px] font-semibold tracking-[0.14em] text-[var(--tlkv-faint)]">
                QUẢN TRỊ
              </p>
              <ul className="space-y-0.5">
                {admin.map((item) => {
                  const active = isNavActive(activePath, item.href);
                  const Icon = item.icon;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        prefetch={false}
                        onMouseEnter={() => prefetchIfLight(item.href)}
                        onFocus={() => prefetchIfLight(item.href)}
                        onClick={() => setPendingHref(item.href)}
                        className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13.5px] transition-colors ${
                          active
                            ? "bg-[var(--tlkv-red-soft)] font-semibold text-[var(--tlkv-red)]"
                            : "font-medium text-[var(--tlkv-text)] hover:bg-[var(--tlkv-bg)]"
                        }`}
                      >
                        <Icon
                          size={18}
                          weight={active ? "bold" : "regular"}
                          className="shrink-0"
                        />
                        <span>{item.label}</span>
                        <NavBadge count={navBadges?.[item.href]} />{/* Cursor - P23 - 25/12/2026 */}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : null}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col print:block print:min-h-0">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-[var(--tlkv-line)] bg-white px-6 print:hidden">
          <GlobalSearch />

          <div className="flex items-center gap-2.5 border-l border-[var(--tlkv-line)] pl-4">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--tlkv-red)] text-sm font-semibold text-white">
              {userName.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[13px] font-semibold">{userName}</p>
              <p className="truncate text-[11px] text-[var(--tlkv-muted)]">
                {roleLabel(role)}
                {userEmail ? ` · ${userEmail}` : ""}
              </p>
            </div>
            {logoutSlot ?? ( // ECO0692_ANHNT - P26 - 28/12/2026
            <form action={signOut}>
              <button
                type="submit"
                className="h-9 rounded-lg border border-[var(--tlkv-line)] px-2.5 text-[12px] font-medium hover:bg-[var(--tlkv-bg)]"
              >
                Thoát
              </button>
            </form>
            )}{/* ECO0692_ANHNT - P26 - 28/12/2026 */}
          </div>

          <div className="flex items-center gap-2 border-l border-[var(--tlkv-line)] pl-4">
            {branchSlot}{/* ECO0692_ANHNT - P22 - 25/12/2026 */}
            <div className="flex h-10 items-center gap-2 rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[13px] font-medium">
              <CalendarBlank size={16} className="text-[var(--tlkv-muted)]" />
              {businessDateLabel}
            </div>
            <button
              type="button"
              onClick={() => router.refresh()}
              className="flex h-10 items-center gap-2 rounded-lg bg-[var(--tlkv-red)] px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-[var(--tlkv-red-hover)] active:scale-[0.98]"
            >
              <ArrowsClockwise size={16} />
              Làm mới
            </button>
          </div>
        </header>

        {/* START - ECO0692_ANHNT - admin-route-skeleton - 16/12/2026 */}
        <main
          className="flex-1 px-6 py-5 print:m-0 print:p-0 print:block"
          data-route-pending={showRouteSkeleton ? "1" : "0"}
          aria-busy={showRouteSkeleton || undefined}
        >
          {showRouteSkeleton ? (
            <PageLoadingSkeleton cards={0} panelHeightClass="h-[420px]" />
          ) : (
            children
          )}
        </main>
        {/* END - ECO0692_ANHNT - admin-route-skeleton - 16/12/2026 */}

        <footer className="flex items-center justify-between border-t border-[var(--tlkv-line)] px-6 py-3 text-[12px] text-[var(--tlkv-muted)] print:hidden">
          <p>© 2026 Thăng Long Kim Việt. All rights reserved.</p>
          <p>Phiên bản 1.0.0</p>
        </footer>
      </div>
    </div>
  );
}
