import type {
  VoucherApplyGroup,
  VoucherDiscountScope,
  VoucherRecord,
} from "./types";

// START - Cursor - p18-voucher-stack-scope - 26/12/2026
function voucherSlotKey(group: VoucherApplyGroup, scope: VoucherDiscountScope): string {
  return `${group}:${scope}`;
}
// END - Cursor - p18-voucher-stack-scope - 26/12/2026

// START - Cursor - p18-voucher-type2-type4 - 24/12/2026
function isMultiItemVoucherScope(scope: VoucherDiscountScope): boolean {
  return scope === "ITEM_UNIT_PRICE" || scope === "ITEM_PIECE_DISCOUNT";
}

function isSpreadVoucher(
  voucher: Pick<VoucherRecord, "discountScope" | "discountType"> &
    Partial<Pick<VoucherRecord, "discountOnSpread">>,
): boolean {
  return (
    Boolean(voucher.discountOnSpread) &&
    voucher.discountScope === "ITEM_UNIT_PRICE" &&
    voucher.discountType === "PERCENT"
  );
}
// END - Cursor - p18-voucher-type2-type4 - 24/12/2026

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
  // START - Cursor - p18-voucher-type2-type4 - 24/12/2026
  /** Giá mua vào 1 chiếc theo bảng giá liên kết (chưa làm tròn); null khi không liên kết / giá mua <= 0. */
  buyPerPieceDong?: number | null;
  /** Đơn vị hiển thị MÓN (cùng logic card POS / hóa đơn). */
  isPieceDisplay?: boolean;
  // END - Cursor - p18-voucher-type2-type4 - 24/12/2026
};

export type VoucherComputation = {
  eligible: boolean;
  reason?: string;
  baseAmountDong: number;
  maxDiscountDong: number;
  // START - Cursor - p18-voucher-type2-qty - 27/12/2026
  /** Chênh lệch bán − mua của 1 sản phẩm (đã Math.round một lần); chỉ có khi voucher giảm % chênh lệch. */
  spreadAmountDong?: number;
  // END - Cursor - p18-voucher-type2-qty - 27/12/2026
};

type VoucherCalcInput = Pick<
  VoucherRecord,
  "applyGroup" | "discountScope" | "discountType" | "discountValue"
> &
  Partial<
    Pick<
      VoucherRecord,
      "minOrderAmountDong" | "maxOrderAmountDong" | "maxDiscountAmountDong" | "discountOnSpread"
    >
  >; // Cursor - p18-voucher-type2-type4 - 24/12/2026

function ineligible(reason: string): VoucherComputation {
  return { eligible: false, reason, baseAmountDong: 0, maxDiscountDong: 0 };
}

// START - Cursor - p18-voucher-type2-type4 - 24/12/2026
function groupLinesOf(voucher: Pick<VoucherRecord, "applyGroup">, lines: VoucherCartLine[]) {
  return lines.filter(
    (line) => line.quantity > 0 && resolveGroup(line.metalClass) === voucher.applyGroup,
  );
}

/** Nhóm áp dụng còn sản phẩm và tổng tiền nhóm nằm trong khoảng tiền voucher. */
function checkGroupAndRange(
  voucher: VoucherCalcInput,
  lines: VoucherCartLine[],
): { ok: true; groupLines: VoucherCartLine[]; groupSubtotal: number } | { ok: false; reason: string } {
  const groupLines = groupLinesOf(voucher, lines);
  if (groupLines.length === 0) {
    return { ok: false, reason: "Hóa đơn không có sản phẩm thuộc nhóm áp dụng của voucher." };
  }
  const groupSubtotal = groupLines.reduce((sum, l) => sum + Math.max(0, l.lineTotalDong), 0);
  if (voucher.minOrderAmountDong != null && groupSubtotal < voucher.minOrderAmountDong) {
    return {
      ok: false,
      reason: `Tổng tiền nhóm áp dụng cần tối thiểu ${formatVnd(voucher.minOrderAmountDong)} (hiện tại ${formatVnd(groupSubtotal)}).`,
    };
  }
  if (voucher.maxOrderAmountDong != null && groupSubtotal > voucher.maxOrderAmountDong) {
    return {
      ok: false,
      reason: `Tổng tiền nhóm áp dụng chỉ tối đa ${formatVnd(voucher.maxOrderAmountDong)} (hiện tại ${formatVnd(groupSubtotal)}).`,
    };
  }
  return { ok: true, groupLines, groupSubtotal };
}

/** Dòng hàng có thể chọn cho voucher Type 2 / Type 4 (Type 4 chỉ sản phẩm hiển thị MÓN). */
export function listVoucherCandidateLines(
  voucher: Pick<VoucherRecord, "applyGroup" | "discountScope">,
  lines: VoucherCartLine[],
): VoucherCartLine[] {
  const groupLines = groupLinesOf(voucher, lines);
  if (voucher.discountScope === "ITEM_PIECE_DISCOUNT") {
    return groupLines.filter((line) => line.isPieceDisplay === true);
  }
  return groupLines;
}

/**
 * Type 2 / Type 4: mức giảm tối đa cho 1 sản phẩm, nhân số lượng dòng (PO 2026-12-27).
 * - Type 2 thường / Type 4: PERCENT = Math.round((giá bán × SL × %) / 100); FIXED = giá trị × SL.
 * - Type 2 chênh lệch: Math.round(((giá bán − giá mua) × % / 100) × SL), giá mua theo bảng giá liên kết.
 * - Trần max_discount_amount_dong (PERCENT) áp riêng từng sản phẩm rồi × SL; không vượt giá bán (hoặc chênh lệch) cả dòng.
 * Rule 7.1: Math.round một lần trên kết quả cuối.
 */
export function computeVoucherItemDiscount(
  voucher: VoucherCalcInput,
  line: VoucherCartLine,
): VoucherComputation {
  if (voucher.discountScope === "ITEM_PIECE_DISCOUNT" && line.isPieceDisplay !== true) {
    return ineligible("Sản phẩm hiển thị theo chỉ, không áp dụng voucher giảm giá sản phẩm.");
  }
  // START - Cursor - p18-voucher-type2-qty - 27/12/2026
  const qty = Math.max(0, Math.trunc(line.quantity));
  if (qty <= 0) {
    return ineligible("Số lượng sản phẩm bằng 0.");
  }
  const sellDong = Math.max(0, line.unitPriceDong);
  let base: number;
  let rawMax: number;
  let spreadAmountDong: number | undefined;
  if (isSpreadVoucher(voucher)) {
    const buy = line.buyPerPieceDong;
    if (buy == null || !(buy > 0)) {
      return ineligible("Sản phẩm chưa liên kết bảng giá mua vào.");
    }
    const spread = sellDong - buy;
    if (!(spread > 0)) {
      return ineligible("Giá bán không lớn hơn giá mua vào.");
    }
    base = Math.round(spread * qty);
    spreadAmountDong = Math.round(spread);
    rawMax = Math.round(((spread * voucher.discountValue) / 100) * qty);
  } else {
    if (sellDong <= 0) {
      return ineligible("Đơn giá sản phẩm bằng 0.");
    }
    base = sellDong * qty;
    rawMax =
      voucher.discountType === "PERCENT"
        ? Math.round(((sellDong * voucher.discountValue) / 100) * qty)
        : Math.round(voucher.discountValue) * qty;
  }
  if (voucher.discountType === "PERCENT" && voucher.maxDiscountAmountDong != null) {
    rawMax = Math.min(rawMax, voucher.maxDiscountAmountDong * qty);
  }
  return {
    eligible: true,
    baseAmountDong: base,
    maxDiscountDong: Math.max(0, Math.min(rawMax, base)),
    spreadAmountDong,
  };
  // END - Cursor - p18-voucher-type2-qty - 27/12/2026
}
// END - Cursor - p18-voucher-type2-type4 - 24/12/2026

/**
 * Tính giá trị cơ sở & mức giảm tối đa cho 1 voucher trên giỏ hàng hiện tại.
 *
 * Quy tắc đã chốt với PO & Rule 7.1 (không làm tròn trung gian):
 * - Option 1 (ORDER_TOTAL):
 *   - base = tổng lineTotalDong của các dòng thuộc nhóm voucher.
 *   - PERCENT: Math.round((base * discountValue) / 100), chặn tối đa ở base.
 *   - FIXED_AMOUNT: min(Math.round(discountValue), base).
 * - Option 2 (ITEM_UNIT_PRICE) / Option 4 (ITEM_PIECE_DISCOUNT) — PO 2026-12-27:
 *   - Áp nhiều sản phẩm khác nhau; mỗi sản phẩm nhân số lượng dòng.
 *   - Xem computeVoucherItemDiscount. Không truyền targetSkuId: xem trước theo sản phẩm hợp lệ đầu tiên.
 * - Option 3 (ITEM_LABOR_FEE):
 *   - Chọn 1 dòng SP thuộc nhóm; chỉ giảm trên giá công bán của toàn bộ số lượng dòng đó.
 *   - base = laborFinalUnitDong * quantity.
 *   - PERCENT: Math.round(((laborFinalUnitDong * quantity) * discountValue) / 100), chặn ở base.
 *   - FIXED_AMOUNT: min(Math.round(discountValue * quantity), base).
 */
export function computeVoucherMaxDiscount(
  voucher: VoucherCalcInput, // Cursor - p18-voucher-type2-type4 - 24/12/2026
  lines: VoucherCartLine[],
  targetSkuId?: string | null,
): VoucherComputation {
  // START - Cursor - p18-voucher-type2-type4 - 24/12/2026
  const range = checkGroupAndRange(voucher, lines);
  if (!range.ok) return ineligible(range.reason);
  const { groupLines, groupSubtotal } = range;

  if (isMultiItemVoucherScope(voucher.discountScope)) {
    const candidates = listVoucherCandidateLines(voucher, lines);
    if (targetSkuId) {
      const line = candidates.find((l) => l.skuId === targetSkuId);
      if (!line) {
        return ineligible("Sản phẩm được chọn không còn trong hóa đơn hoặc không thuộc nhóm voucher.");
      }
      return computeVoucherItemDiscount(voucher, line);
    }
    if (candidates.length === 0) {
      return ineligible("Hóa đơn không có sản phẩm hiển thị theo món thuộc nhóm voucher.");
    }
    let firstReason: string | undefined;
    for (const line of candidates) {
      const item = computeVoucherItemDiscount(voucher, line);
      if (item.eligible) return item;
      firstReason ??= item.reason;
    }
    return ineligible(firstReason ?? "Không có sản phẩm áp dụng được voucher.");
  }
  // END - Cursor - p18-voucher-type2-type4 - 24/12/2026

  if (voucher.discountScope === "ORDER_TOTAL") {
    const base = groupSubtotal; // Cursor - p18-voucher-amount-range - 23/12/2026
    if (base <= 0) {
      return ineligible("Tổng giá trị nhóm áp dụng bằng 0.");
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
    return ineligible("Vui lòng chọn 1 sản phẩm áp dụng voucher.");
  }

  const targetLine = groupLines.find((l) => l.skuId === targetSkuId);
  if (!targetLine) {
    return ineligible("Sản phẩm được chọn không còn trong hóa đơn hoặc không thuộc nhóm voucher.");
  }

  const qty = Math.max(0, Math.trunc(targetLine.quantity));
  const base = Math.max(0, targetLine.laborFinalUnitDong) * qty;

  if (base <= 0) {
    return ineligible("Sản phẩm được chọn không có giá công bán để giảm.");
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

// START - Cursor - p18-voucher-type2-type4 - 24/12/2026
/** SRS P18 Type 2 / Type 4: cảnh báo khi số giảm nhập tay vượt mức tối đa của sản phẩm. */
export const VOUCHER_ITEM_OVER_MAX_MESSAGE =
  "Số tiền giảm vượt quá số tiền giảm tối đa của voucher. Vui lòng chọn voucher khác.";

export function validateItemActualDiscount(
  actualDiscountDong: number,
  maxDiscountDong: number,
): { ok: true; value: number } | { ok: false; message: string } {
  if (Number.isInteger(actualDiscountDong) && actualDiscountDong > maxDiscountDong) {
    return { ok: false, message: VOUCHER_ITEM_OVER_MAX_MESSAGE };
  }
  return validateActualDiscount(actualDiscountDong, maxDiscountDong);
}

export type VoucherItemSelection = {
  skuId: string;
  actualDiscountDong: number;
  /** true: số giảm luôn bằng mức tối đa của sản phẩm (nhân viên chưa sửa tay). */
  followMax: boolean;
  /** Số nhân viên vừa nhập không hợp lệ; còn giá trị là còn chặn thanh toán. */
  inputError?: string | null;
};

export type ReconciledVoucherItem = VoucherItemSelection & {
  line: VoucherCartLine;
  computation: VoucherComputation;
};
// END - Cursor - p18-voucher-type2-type4 - 24/12/2026

export type VoucherSelectionSlot = {
  voucher: VoucherRecord;
  targetSkuId: string | null;
  actualDiscountDong: number;
  /** true: số giảm thực tế luôn bằng mức tối đa (nhân viên chưa sửa tay). */
  followMax: boolean;
  /** Số nhân viên vừa nhập không hợp lệ; còn giá trị là còn chặn thanh toán. */
  inputError?: string | null;
  // START - Cursor - p18-voucher-type2-type4 - 24/12/2026
  /**
   * Type 2 / Type 4: sản phẩm đã chọn. undefined = tự chọn sản phẩm hợp lệ đầu tiên;
   * [] = nhân viên đã bỏ chọn hết (chặn thanh toán).
   */
  items?: VoucherItemSelection[];
  // END - Cursor - p18-voucher-type2-type4 - 24/12/2026
};

/** Key = `voucherSlotKey(applyGroup, discountScope)`. Một hóa đơn giữ nhiều ô nếu khác hình thức giảm. */
export type VoucherSelections = Partial<Record<string, VoucherSelectionSlot>>;

export type ReconciledVoucherSlot = VoucherSelectionSlot & {
  computation: VoucherComputation;
  itemResults?: ReconciledVoucherItem[]; // Cursor - p18-voucher-type2-type4 - 24/12/2026
};

const GROUP_ORDER: VoucherApplyGroup[] = ["JEWELRY", "GOLD_INVESTMENT"];
const SCOPE_ORDER: VoucherDiscountScope[] = [
  "ORDER_TOTAL",
  "ITEM_UNIT_PRICE",
  "ITEM_LABOR_FEE",
  "ITEM_PIECE_DISCOUNT",
];

// START - Cursor - p18-voucher-stack-scope - 26/12/2026
/** Type 3: ưu tiên dòng cùng nhóm có tiền công > 0. */
export function defaultLaborTargetSkuId(
  voucher: Pick<VoucherRecord, "applyGroup">,
  lines: VoucherCartLine[],
): string | null {
  const groupLines = groupLinesOf(voucher, lines);
  const withLabor = groupLines.find((line) => Math.max(0, line.laborFinalUnitDong) > 0);
  return withLabor?.skuId ?? groupLines[0]?.skuId ?? null;
}

function selectionEntries(
  selections: VoucherSelections,
): Array<[string, VoucherSelectionSlot]> {
  const out: Array<[string, VoucherSelectionSlot]> = [];
  for (const slot of Object.values(selections)) {
    if (!slot) continue;
    out.push([voucherSlotKey(slot.voucher.applyGroup, slot.voucher.discountScope), slot]);
  }
  return out;
}
// END - Cursor - p18-voucher-stack-scope - 26/12/2026

// START - Cursor - p18-voucher-type2-type4 - 24/12/2026
function reconcileMultiItemSlot(
  slot: VoucherSelectionSlot,
  lines: VoucherCartLine[],
): ReconciledVoucherSlot {
  const range = checkGroupAndRange(slot.voucher, lines);
  if (!range.ok) {
    return {
      ...slot,
      targetSkuId: null,
      actualDiscountDong: 0,
      items: slot.items,
      itemResults: [],
      computation: ineligible(range.reason),
    };
  }
  const candidates = listVoucherCandidateLines(slot.voucher, lines);
  const requested: VoucherItemSelection[] =
    slot.items ??
    (slot.targetSkuId
      ? [{ skuId: slot.targetSkuId, actualDiscountDong: slot.actualDiscountDong, followMax: slot.followMax }]
      : []);

  const itemResults: ReconciledVoucherItem[] = [];
  for (const req of requested) {
    const line = candidates.find((l) => l.skuId === req.skuId);
    if (!line || itemResults.some((r) => r.skuId === req.skuId)) continue;
    const computation = computeVoucherItemDiscount(slot.voucher, line);
    if (!computation.eligible) continue;
    const max = computation.maxDiscountDong;
    const actual = req.followMax ? max : Math.min(Math.max(0, req.actualDiscountDong), max);
    itemResults.push({ ...req, actualDiscountDong: actual, line, computation });
  }

  const userClearedAll = slot.items !== undefined && slot.items.length === 0;
  if (itemResults.length === 0 && !userClearedAll) {
    for (const line of candidates) {
      const computation = computeVoucherItemDiscount(slot.voucher, line);
      if (!computation.eligible) continue;
      itemResults.push({
        skuId: line.skuId,
        actualDiscountDong: computation.maxDiscountDong,
        followMax: true,
        line,
        computation,
      });
      break;
    }
  }

  const items = itemResults.map(({ skuId, actualDiscountDong, followMax, inputError }) => ({
    skuId,
    actualDiscountDong,
    followMax,
    inputError: inputError ?? null,
  }));
  const actualDiscountDong = itemResults.reduce((sum, r) => sum + r.actualDiscountDong, 0);

  let computation: VoucherComputation;
  if (itemResults.length > 0) {
    computation = {
      eligible: true,
      baseAmountDong: itemResults.reduce((sum, r) => sum + r.computation.baseAmountDong, 0),
      maxDiscountDong: itemResults.reduce((sum, r) => sum + r.computation.maxDiscountDong, 0),
    };
  } else if (userClearedAll && candidates.length > 0) {
    computation = ineligible("Vui lòng chọn ít nhất 1 sản phẩm áp dụng voucher.");
  } else {
    computation = computeVoucherMaxDiscount(slot.voucher, lines, null);
    if (computation.eligible) {
      computation = ineligible("Vui lòng chọn ít nhất 1 sản phẩm áp dụng voucher.");
    }
  }

  return {
    ...slot,
    targetSkuId: null,
    actualDiscountDong,
    followMax: itemResults.every((r) => r.followMax),
    inputError: itemResults.find((r) => r.inputError)?.inputError ?? null,
    items,
    itemResults,
    computation,
  };
}
// END - Cursor - p18-voucher-type2-type4 - 24/12/2026

/**
 * Đồng bộ voucher đã chọn với giỏ hiện tại: bỏ voucher khi nhóm không còn sản phẩm,
 * chuyển dòng áp dụng khi dòng cũ bị xóa, chặn số giảm theo mức tối đa mới.
 */
export function reconcileVoucherSelections(
  selections: VoucherSelections,
  lines: VoucherCartLine[],
): { slots: Record<string, ReconciledVoucherSlot>; totalDiscountDong: number } {
  const slots: Record<string, ReconciledVoucherSlot> = {};
  let totalDiscountDong = 0;
  const pending = new Map(selectionEntries(selections));
  // START - Cursor - p18-voucher-stack-scope - 26/12/2026
  for (const group of GROUP_ORDER) {
    for (const scope of SCOPE_ORDER) {
      const key = voucherSlotKey(group, scope);
      const slot = pending.get(key);
      if (!slot) continue;
      const groupLines = lines.filter(
        (line) => line.quantity > 0 && resolveGroup(line.metalClass) === group,
      );
      if (groupLines.length === 0) continue;
      // START - Cursor - p18-voucher-type2-type4 - 24/12/2026
      if (isMultiItemVoucherScope(slot.voucher.discountScope)) {
        const reconciled = reconcileMultiItemSlot(slot, lines);
        slots[key] = reconciled;
        totalDiscountDong += reconciled.computation.eligible ? reconciled.actualDiscountDong : 0;
        continue;
      }
      // END - Cursor - p18-voucher-type2-type4 - 24/12/2026
      let targetSkuId: string | null = null;
      if (slot.voucher.discountScope !== "ORDER_TOTAL") {
        const kept = groupLines.some((line) => line.skuId === slot.targetSkuId) ? slot.targetSkuId : null;
        targetSkuId =
          kept ??
          (slot.voucher.discountScope === "ITEM_LABOR_FEE"
            ? defaultLaborTargetSkuId(slot.voucher, lines)
            : groupLines[0].skuId);
      }
      const computation = computeVoucherMaxDiscount(slot.voucher, lines, targetSkuId);
      const max = computation.eligible ? computation.maxDiscountDong : 0;
      const actualDiscountDong = slot.followMax ? max : Math.min(Math.max(0, slot.actualDiscountDong), max);
      slots[key] = { ...slot, targetSkuId, actualDiscountDong, computation };
      totalDiscountDong += actualDiscountDong;
    }
  }
  // END - Cursor - p18-voucher-stack-scope - 26/12/2026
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
