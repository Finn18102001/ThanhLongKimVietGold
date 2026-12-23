export const VOUCHER_APPLY_GROUPS = ["JEWELRY", "GOLD_INVESTMENT"] as const;
export type VoucherApplyGroup = (typeof VOUCHER_APPLY_GROUPS)[number];

export const VOUCHER_APPLY_GROUP_LABELS: Record<VoucherApplyGroup, string> = {
  JEWELRY: "Trang sức",
  GOLD_INVESTMENT: "Vàng tích trữ",
};

export const VOUCHER_DISCOUNT_SCOPES = [
  "ORDER_TOTAL",
  "ITEM_UNIT_PRICE",
  "ITEM_LABOR_FEE",
] as const;
export type VoucherDiscountScope = (typeof VOUCHER_DISCOUNT_SCOPES)[number];

export const VOUCHER_DISCOUNT_SCOPE_LABELS: Record<VoucherDiscountScope, string> = {
  ORDER_TOTAL: "Tổng hóa đơn",
  ITEM_UNIT_PRICE: "Đơn giá sản phẩm",
  ITEM_LABOR_FEE: "Giá công bán",
};

export const VOUCHER_DISCOUNT_TYPES = ["PERCENT", "FIXED_AMOUNT"] as const;
export type VoucherDiscountType = (typeof VOUCHER_DISCOUNT_TYPES)[number];

export const VOUCHER_DISCOUNT_TYPE_LABELS: Record<VoucherDiscountType, string> = {
  PERCENT: "Phần trăm (%)",
  FIXED_AMOUNT: "Số tiền cố định (VNĐ)",
};

export type VoucherDisplayStatus =
  | "ACTIVE"
  | "INACTIVE"
  | "SCHEDULED"
  | "EXPIRED";

export const VOUCHER_STATUS_LABELS: Record<VoucherDisplayStatus, string> = {
  ACTIVE: "Hoạt động",
  INACTIVE: "Ngừng hoạt động",
  SCHEDULED: "Chưa hiệu lực",
  EXPIRED: "Hết hạn",
};

export type VoucherRecord = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  applyGroup: VoucherApplyGroup;
  discountScope: VoucherDiscountScope;
  discountType: VoucherDiscountType;
  discountValue: number;
  // START - Cursor - p18-voucher-amount-range - 23/12/2026
  minOrderAmountDong: number | null;
  maxOrderAmountDong: number | null;
  maxDiscountAmountDong: number | null; // Cursor - p18-voucher-max-discount-cap - 23/12/2026
  // END - Cursor - p18-voucher-amount-range - 23/12/2026
  startsAt: string;
  endsAt: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
  updatedBy: string | null;
};

export type VoucherUpsertInput = {
  id?: string | null;
  code: string;
  name: string;
  description?: string | null;
  applyGroup: VoucherApplyGroup;
  discountScope: VoucherDiscountScope;
  discountType: VoucherDiscountType;
  discountValue: number;
  // START - Cursor - p18-voucher-amount-range - 23/12/2026
  minOrderAmountDong?: number | null;
  maxOrderAmountDong?: number | null;
  maxDiscountAmountDong?: number | null; // Cursor - p18-voucher-max-discount-cap - 23/12/2026
  // END - Cursor - p18-voucher-amount-range - 23/12/2026
  startsAt: string;
  endsAt: string;
  isActive: boolean;
};

export type AppliedSaleVoucherInput = {
  voucher_id: string;
  target_sku_id?: string | null;
  actual_discount_dong: number;
};

export type SaleVoucherSnapshot = {
  id: string;
  saleId: string;
  voucherId: string;
  voucherCode: string;
  voucherName: string;
  applyGroup: VoucherApplyGroup;
  discountScope: VoucherDiscountScope;
  discountType: VoucherDiscountType;
  discountValue: number;
  targetSaleItemId: string | null;
  targetSkuId: string | null;
  targetSkuSnapshot: string | null;
  targetProductNameSnapshot: string | null;
  baseAmountDong: number;
  maxDiscountDong: number;
  actualDiscountDong: number;
  orderTotalBeforeDong: number;
  orderTotalAfterDong: number;
  appliedAt: string;
};

/**
 * PO decision (2026-12-22):
 * - Trang sức (JEWELRY) = GOLD_JEWELRY + SILVER_JEWELRY
 * - Vàng tích trữ (GOLD_INVESTMENT) = GOLD_INVESTMENT only
 * - SILVER_INVESTMENT, ACCESSORY, NULL -> null (not eligible for voucher)
 */
export function resolveVoucherGroupFromMetalClass(
  metalClass: string | null | undefined,
): VoucherApplyGroup | null {
  const normalized = String(metalClass ?? "").trim().toUpperCase();
  if (normalized === "GOLD_JEWELRY" || normalized === "SILVER_JEWELRY") {
    return "JEWELRY";
  }
  if (normalized === "GOLD_INVESTMENT") {
    return "GOLD_INVESTMENT";
  }
  return null;
}

export function resolveVoucherDisplayStatus(
  voucher: Pick<VoucherRecord, "isActive" | "startsAt" | "endsAt">,
  now: Date = new Date(),
): VoucherDisplayStatus {
  if (!voucher.isActive) return "INACTIVE";
  const nowMs = now.getTime();
  const startMs = Date.parse(voucher.startsAt);
  const endMs = Date.parse(voucher.endsAt);
  if (Number.isFinite(startMs) && nowMs < startMs) return "SCHEDULED";
  if (Number.isFinite(endMs) && nowMs > endMs) return "EXPIRED";
  return "ACTIVE";
}

// START - Cursor - p18-voucher-amount-range - 23/12/2026
export function formatVoucherAmountRange(
  voucher: Pick<VoucherRecord, "minOrderAmountDong" | "maxOrderAmountDong">,
  formatMoney: (dong: number) => string,
): string | null {
  const min = voucher.minOrderAmountDong;
  const max = voucher.maxOrderAmountDong;
  if (min != null && max != null) {
    return `${formatMoney(min)} – ${formatMoney(max)}`;
  }
  if (min != null) return `Từ ${formatMoney(min)}`;
  if (max != null) return `Đến ${formatMoney(max)}`;
  return null;
}
// END - Cursor - p18-voucher-amount-range - 23/12/2026
