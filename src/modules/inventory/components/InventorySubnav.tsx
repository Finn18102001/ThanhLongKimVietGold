"use client";

import { usePathname } from "next/navigation";
import { ROUTES } from "@/shared/navigation/routes";
import { useInventoryTabPending } from "./InventoryTabPending";

const ALL_ITEMS = [
  { href: ROUTES.inventory, label: "Tồn kho hiện tại", exact: true },
  { href: ROUTES.inventoryOrder, label: "Đặt hàng cho kho", staffHide: true },
  { href: ROUTES.inventoryReceive, label: "Nhập hàng", staffHide: true },
  { href: ROUTES.inventoryAccessory, label: "Nhập sản phẩm phụ", staffHide: true },
  { href: ROUTES.inventoryProcessing, label: "Gia công", exact: true, staffHide: true }, // ECO0692_ANHNT - P21 processing - 24/12/2026
  { href: ROUTES.inventoryProcessingHistory, label: "Lịch sử gia công", exact: true, staffHide: true },
  { href: ROUTES.inventoryAdjust, label: "Điều chỉnh kho", staffHide: true },
  { href: ROUTES.inventoryCount, label: "Kiểm kê kho" },
  { href: ROUTES.inventoryHistory, label: "Lịch sử biến động" },
] as const;

/** P10: NV Quỹ tiền/vàng chỉ xem tồn / kiểm kê / lịch sử — không tab kho vận hành. */
export function InventorySubnav({
  fundStaffRestricted = false,
  hideReceive = false, // Cursor - inventory-staff-hide - 22/12/2026
  processingOnly = false,
  processingInboundBadge = 0,
}: {
  fundStaffRestricted?: boolean;
  hideReceive?: boolean; // Cursor - inventory-staff-hide - 22/12/2026
  processingOnly?: boolean;
  processingInboundBadge?: number;
}) {
  const pathname = usePathname();
  const { pending, navigate } = useInventoryTabPending();
  // START - Cursor - inventory-staff-hide - 22/12/2026
  const items = (
    processingOnly
      ? ALL_ITEMS.filter(
          (item) =>
            item.href === ROUTES.inventoryProcessing ||
            item.href === ROUTES.inventoryProcessingHistory,
        )
      : fundStaffRestricted
        ? ALL_ITEMS.filter((item) => !("staffHide" in item && item.staffHide))
        : ALL_ITEMS
  ).filter(
    (item) =>
      !(
        hideReceive &&
        (item.href === ROUTES.inventoryReceive || item.href === ROUTES.inventoryAccessory)
      ),
  );
  // END - Cursor - inventory-staff-hide - 22/12/2026

  return (
    <nav className="flex flex-wrap gap-1 rounded-[12px] bg-white p-1.5 shadow-[var(--tlkv-shadow)]">
      {items.map((item) => {
        const exact = "exact" in item && item.exact;
        const active = exact
          ? pathname === item.href
          : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <button
            key={item.href}
            type="button"
            disabled={pending && !active}
            onClick={() => {
              if (active || pending) return;
              navigate(item.href);
            }}
            className={`rounded-lg px-3 py-2 text-[13px] font-medium transition ${
              active
                ? "bg-[var(--tlkv-red-soft)] font-semibold text-[var(--tlkv-red)]"
                : "text-[var(--tlkv-text)] hover:bg-[var(--tlkv-bg)]"
            } ${pending && !active ? "opacity-50" : ""}`}
          >
            {item.label}
            {item.href === ROUTES.inventoryProcessing && processingInboundBadge > 0 ? (
              <span className="ml-1 inline-flex min-w-[18px] items-center justify-center rounded-full bg-[var(--tlkv-red)] px-1 text-[11px] font-bold text-white">
                {processingInboundBadge}
              </span>
            ) : null}
          </button>
        );
      })}
    </nav>
  );
}
