import {
  Buildings, // ECO0692_ANHNT - P22 - 25/12/2026
  ChartBar,
  FolderSimple,
  Files,
  GearSix,
  HandCoins,
  House,
  IdentificationBadge,
  Package,
  Printer,
  Receipt,
  Scales,
  Scroll,
  Storefront,
  Tag,
  Ticket,
  Timer,
  Truck,
  Users,
  Wallet,
  Coins,
  type Icon,
} from "@phosphor-icons/react";
import { canAccessPath, type StaffRole } from "@/shared/auth/permissions";
import { ROUTES } from "@/shared/navigation/routes";

export type NavItem = {
  href: string;
  label: string;
  icon: Icon;
};

export const MAIN_NAV: NavItem[] = [
  { href: ROUTES.dashboard, label: "Dashboard", icon: House },
  { href: ROUTES.pos, label: "Bán hàng", icon: Storefront },
  { href: ROUTES.purchase, label: "Mua vào", icon: HandCoins },
  { href: ROUTES.inventory, label: "Kho hàng", icon: Package },
  { href: ROUTES.labelPrint, label: "In tem", icon: Printer },
  { href: ROUTES.customers, label: "Khách hàng", icon: Users },
  { href: ROUTES.invoices, label: "Hóa đơn", icon: Receipt },
  { href: ROUTES.fundCash, label: "Quỹ tiền", icon: Coins },
  { href: ROUTES.fundGold, label: "Quỹ vàng", icon: Scales },
  { href: ROUTES.reports, label: "Báo cáo", icon: ChartBar },
];

/** Thứ tự QUẢN TRỊ (PO 2026-11-25). Quỹ NV chỉ hiện khi gate bật — đặt sau Dòng tiền. */
export const ADMIN_NAV: NavItem[] = [
  { href: ROUTES.categories, label: "Danh mục", icon: FolderSimple },
  { href: ROUTES.products, label: "Sản phẩm", icon: Tag },
  { href: ROUTES.vouchers, label: "Quản lý mã giảm giá", icon: Ticket },
  { href: ROUTES.employees, label: "Nhân viên", icon: IdentificationBadge },
  { href: ROUTES.branches, label: "Quản lý cơ sở", icon: Buildings }, // ECO0692_ANHNT - P22 - 25/12/2026
  { href: ROUTES.suppliers, label: "Nhà cung cấp", icon: Truck },
  { href: ROUTES.goldManagement, label: "Quản lý vàng", icon: Scales },
  { href: ROUTES.branchTransfers, label: "Luân chuyển vàng", icon: Truck },
  { href: ROUTES.cashflow, label: "Quản lý dòng tiền", icon: Wallet },
  { href: ROUTES.fundCash, label: "Quỹ tiền NV", icon: Coins },
  { href: ROUTES.fundGold, label: "Quỹ vàng NV", icon: Scales },
  { href: ROUTES.form02, label: "Quản lý Phiếu 02", icon: Files },
  { href: ROUTES.cashVouchers, label: "Quản lý phiếu thu/chi", icon: Receipt },
  { href: ROUTES.workShifts, label: "Quản lý ca làm việc", icon: Timer },
  { href: ROUTES.audit, label: "Nhật ký hệ thống", icon: Scroll },
  { href: ROUTES.settings, label: "Cài đặt", icon: GearSix },
];

export function navForRole(
  role: StaffRole,
  opts?: { showFundCash?: boolean; showFundGold?: boolean },
): { main: NavItem[]; admin: NavItem[] } {
  const showFundCash = opts?.showFundCash === true;
  const showFundGold = opts?.showFundGold === true;

  const fundVisible = (href: string) => {
    if (href === ROUTES.fundCash) return showFundCash;
    if (href === ROUTES.fundGold) return showFundGold;
    return true;
  };

  if (role === "ADMIN" || role === "ADMIN_VIEWER" || role === "BRANCH_MANAGER") {
    return {
      // Admin dùng mục quỹ NV trong QUẢN TRỊ — tránh trùng menu chính.
      main: MAIN_NAV.filter(
        (item) => item.href !== ROUTES.fundCash && item.href !== ROUTES.fundGold,
      ),
      admin: ADMIN_NAV.filter((item) => {
        if (!fundVisible(item.href)) return false;
        if (role === "BRANCH_MANAGER" && item.href === ROUTES.branches) return false;
        return true;
      }),
    };
  }

  return {
    main: MAIN_NAV.filter(
      (item) => canAccessPath("STAFF", item.href) && fundVisible(item.href),
    ),
    admin: [],
  };
}

export function isNavActive(pathname: string, href: string): boolean {
  if (href === ROUTES.dashboard) {
    return pathname === ROUTES.dashboard;
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}
