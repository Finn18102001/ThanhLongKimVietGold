import type { VoucherApplyGroup, VoucherRecord } from "./types";

// START - Cursor - p18-voucher-amount-range - 23/12/2026
function formatVnd(dong: number): string {
  return `${Math.round(dong).toLocaleString("vi-VN")} đ`;
}
// END - Cursor - p18-voucher-amount-range - 23/12/2026

function resolveGroup(metalClass: string | null | undefined): VoucherApplyGroup | null {
  const normalized = String(metalClass ?? "").trim().toUpperCase();
  if (normalized === "GOLD_JEWELRY" || normalized === "SILVER_JEWELRY") return "JEWELRY";
  if (normalized === "GOLD_INVESTMENT") return "GOLD_INVESTMENT";
  return null;
}

export type VoucherCartLine = {
  skuId: string;
  sku: string;
  name: string;
  metalClass: string | null | undefined;
  quantity: number;
  /** Đơn giá cơ sở 1 chiếc (VNĐ nguyên). */
  unitPriceDong: number;
  /** Tổng dòng hàng (thường = unitPriceDong * quantity, VNĐ nguyên). */
  lineTotalDong: number;
  /** Giá công bán cuối 1 chiếc (VNĐ nguyên). */
  laborFinalUnitDong: number;
};

export type VoucherComputation = {
  eligible: boolean;
  reason?: string;
  baseAmountDong: number;
  maxDiscountDong: number;
};

/**
 * Tính giá trị cơ sở & mức giảm tối đa cho 1 voucher trên giỏ hàng hiện tại.
 *
 * Quy tắc đã chốt với PO (2026-12-22) & Rule 7.1 (không làm tròn trung gian):
 * - Option 1 (ORDER_TOTAL):
 *   - base = tổng lineTotalDong của các dòng thuộc nhóm voucher.
 *   - PERCENT: Math.round((base * discountValue) / 100), chặn tối đa ở base.
 *   - FIXED_AMOUNT: min(Math.round(discountValue), base).
 * - Option 2 (ITEM_UNIT_PRICE):
 *   - Chọn 1 dòng SP thuộc nhóm; áp dụng trên toàn bộ số lượng của dòng đó.
 *   - base = unitPriceDong * quantity.
 *   - PERCENT: Math.round(((unitPriceDong * quantity) * discountValue) / 100), chặn ở base.
 *   - FIXED_AMOUNT: min(Math.round(discountValue * quantity), base).
 * - Option 3 (ITEM_LABOR_FEE):
 *   - Chọn 1 dòng SP thuộc nhóm; chỉ giảm trên giá công bán của toàn bộ số lượng dòng đó.
 *   - base = laborFinalUnitDong * quantity.
 *   - PERCENT: Math.round(((laborFinalUnitDong * quantity) * discountValue) / 100), chặn ở base.
 *   - FIXED_AMOUNT: min(Math.round(discountValue * quantity), base).
 */
export function computeVoucherMaxDiscount(
  voucher: Pick<
    VoucherRecord,
    "applyGroup" | "discountScope" | "discountType" | "discountValue"
  > &
    Partial<
      Pick<
        VoucherRecord,
        "minOrderAmountDong" | "maxOrderAmountDong" | "maxDiscountAmountDong"
      >
    >, // Cursor - p18-voucher-max-discount-cap - 23/12/2026
  lines: VoucherCartLine[],
  targetSkuId?: string | null,
): VoucherComputation {
  const groupLines = lines.filter(
    (line) =>
      line.quantity > 0 &&
      resolveGroup(line.metalClass) === voucher.applyGroup,
  );

  if (groupLines.length === 0) {
    return {
      eligible: false,
      reason: "Hóa đơn không có sản phẩm thuộc nhóm áp dụng của voucher.",
      baseAmountDong: 0,
      maxDiscountDong: 0,
    };
  }

  // START - Cursor - p18-voucher-amount-range - 23/12/2026
  const groupSubtotal = groupLines.reduce((sum, l) => sum + Math.max(0, l.lineTotalDong), 0);
  if (voucher.minOrderAmountDong != null && groupSubtotal < voucher.minOrderAmountDong) {
    return {
      eligible: false,
      reason: `Tổng tiền nhóm áp dụng cần tối thiểu ${formatVnd(voucher.minOrderAmountDong)} (hiện tại ${formatVnd(groupSubtotal)}).`,
      baseAmountDong: 0,
      maxDiscountDong: 0,
    };
  }
  if (voucher.maxOrderAmountDong != null && groupSubtotal > voucher.maxOrderAmountDong) {
    return {
      eligible: false,
      reason: `Tổng tiền nhóm áp dụng chỉ tối đa ${formatVnd(voucher.maxOrderAmountDong)} (hiện tại ${formatVnd(groupSubtotal)}).`,
      baseAmountDong: 0,
      maxDiscountDong: 0,
    };
  }
  // END - Cursor - p18-voucher-amount-range - 23/12/2026

  if (voucher.discountScope === "ORDER_TOTAL") {
    const base = groupSubtotal; // Cursor - p18-voucher-amount-range - 23/12/2026
    if (base <= 0) {
      return {
        eligible: false,
        reason: "Tổng giá trị nhóm áp dụng bằng 0.",
        baseAmountDong: 0,
        maxDiscountDong: 0,
      };
    }
    let rawMax =
      voucher.discountType === "PERCENT"
        ? Math.round((base * voucher.discountValue) / 100)
        : Math.round(voucher.discountValue);
    if (voucher.discountType === "PERCENT" && voucher.maxDiscountAmountDong != null) {
      rawMax = Math.min(rawMax, voucher.maxDiscountAmountDong); // Cursor - p18-voucher-max-discount-cap - 23/12/2026
    }
    return {
      eligible: true,
      baseAmountDong: base,
      maxDiscountDong: Math.max(0, Math.min(rawMax, base)),
    };
  }

  if (!targetSkuId) {
    return {
      eligible: false,
      reason: "Vui lòng chọn 1 sản phẩm áp dụng voucher.",
      baseAmountDong: 0,
      maxDiscountDong: 0,
    };
  }

  const targetLine = groupLines.find((l) => l.skuId === targetSkuId);
  if (!targetLine) {
    return {
      eligible: false,
      reason: "Sản phẩm được chọn không còn trong hóa đơn hoặc không thuộc nhóm voucher.",
      baseAmountDong: 0,
      maxDiscountDong: 0,
    };
  }

  const qty = Math.max(0, Math.trunc(targetLine.quantity));
  const unitBase =
    voucher.discountScope === "ITEM_UNIT_PRICE"
      ? Math.max(0, targetLine.unitPriceDong)
      : Math.max(0, targetLine.laborFinalUnitDong);
  const base = unitBase * qty;

  if (base <= 0) {
    return {
      eligible: false,
      reason:
        voucher.discountScope === "ITEM_LABOR_FEE"
          ? "Sản phẩm được chọn không có giá công bán để giảm."
          : "Đơn giá sản phẩm được chọn bằng 0.",
      baseAmountDong: 0,
      maxDiscountDong: 0,
    };
  }

  let rawMax =
    voucher.discountType === "PERCENT"
      ? Math.round((base * voucher.discountValue) / 100)
      : Math.round(voucher.discountValue * qty);
  if (voucher.discountType === "PERCENT" && voucher.maxDiscountAmountDong != null) {
    rawMax = Math.min(rawMax, voucher.maxDiscountAmountDong); // Cursor - p18-voucher-max-discount-cap - 23/12/2026
  }

  return {
    eligible: true,
    baseAmountDong: base,
    maxDiscountDong: Math.max(0, Math.min(rawMax, base)),
  };
}

export function validateActualDiscount(
  actualDiscountDong: number,
  maxDiscountDong: number,
): { ok: true; value: number } | { ok: false; message: string } {
  if (!Number.isInteger(actualDiscountDong) || actualDiscountDong < 0) {
    return {
      ok: false,
      message: "Số tiền giảm phải là số nguyên VNĐ không âm.",
    };
  }
  if (actualDiscountDong > maxDiscountDong) {
    const formatted = maxDiscountDong.toLocaleString("vi-VN");
    return {
      ok: false,
      message: `Số tiền giảm vượt quá mức tối đa của voucher. Mức giảm tối đa được phép là ${formatted} VNĐ.`,
    };
  }
  return { ok: true, value: actualDiscountDong };
}

export type VoucherSelectionSlot = {
  voucher: VoucherRecord;
  targetSkuId: string | null;
  actualDiscountDong: number;
  /** true: số giảm thực tế luôn bằng mức tối đa (nhân viên chưa sửa tay). */
  followMax: boolean;
  /** Số nhân viên vừa nhập không hợp lệ; còn giá trị là còn chặn thanh toán. */
  inputError?: string | null;
};

export type VoucherSelections = Partial<Record<VoucherApplyGroup, VoucherSelectionSlot>>;

export type ReconciledVoucherSlot = VoucherSelectionSlot & {
  computation: VoucherComputation;
};

const GROUP_ORDER: VoucherApplyGroup[] = ["JEWELRY", "GOLD_INVESTMENT"];

/**
 * Đồng bộ voucher đã chọn với giỏ hiện tại: bỏ voucher khi nhóm không còn sản phẩm,
 * chuyển dòng áp dụng khi dòng cũ bị xóa, chặn số giảm theo mức tối đa mới.
 */
export function reconcileVoucherSelections(
  selections: VoucherSelections,
  lines: VoucherCartLine[],
): { slots: Partial<Record<VoucherApplyGroup, ReconciledVoucherSlot>>; totalDiscountDong: number } {
  const slots: Partial<Record<VoucherApplyGroup, ReconciledVoucherSlot>> = {};
  let totalDiscountDong = 0;
  for (const group of GROUP_ORDER) {
    const slot = selections[group];
    if (!slot) continue;
    const groupLines = lines.filter(
      (line) => line.quantity > 0 && resolveGroup(line.metalClass) === group,
    );
    if (groupLines.length === 0) continue;
    let targetSkuId: string | null = null;
    if (slot.voucher.discountScope !== "ORDER_TOTAL") {
      targetSkuId = groupLines.some((line) => line.skuId === slot.targetSkuId)
        ? slot.targetSkuId
        : groupLines[0].skuId;
    }
    const computation = computeVoucherMaxDiscount(slot.voucher, lines, targetSkuId);
    const max = computation.eligible ? computation.maxDiscountDong : 0;
    const actualDiscountDong = slot.followMax ? max : Math.min(Math.max(0, slot.actualDiscountDong), max);
    slots[group] = { ...slot, targetSkuId, actualDiscountDong, computation };
    totalDiscountDong += actualDiscountDong;
  }
  return { slots, totalDiscountDong };
}

export function listEligibleGroupsInCart(lines: VoucherCartLine[]): Set<VoucherApplyGroup> {
  const groups = new Set<VoucherApplyGroup>();
  for (const line of lines) {
    if (line.quantity <= 0) continue;
    const g = resolveGroup(line.metalClass);
    if (g) groups.add(g);
  }
  return groups;
}
