// START - ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
import {
  VOUCHER_APPLY_GROUP_LABELS,
  VOUCHER_DISCOUNT_SCOPE_LABELS,
  resolveVoucherGroupFromMetalClass,
  type SaleVoucherSnapshot,
} from "./types";

export type VoucherLineInput = {
  sku: string;
  metalClass: string | null | undefined;
};

export type VoucherLineAllocation = {
  code: string;
  /** Cột «Hình thức giảm». */
  formLabel: string;
  /** Tiền giảm ghi trên dòng; Type 1 chỉ ghi ở dòng đầu của nhóm (các dòng sau = 0). */
  discountDong: number;
  /** Type 1: id snapshot dùng chung cho cả nhóm dòng (gộp ô tiền giảm). Type 2/3/4: null. */
  orderMergeKey: string | null;
};

export function voucherFormLabel(
  snapshot: Pick<SaleVoucherSnapshot, "discountScope" | "applyGroup">,
): string {
  const scopeLabel = VOUCHER_DISCOUNT_SCOPE_LABELS[snapshot.discountScope] ?? snapshot.discountScope;
  if (snapshot.discountScope !== "ORDER_TOTAL") return scopeLabel;
  const groupLabel = VOUCHER_APPLY_GROUP_LABELS[snapshot.applyGroup] ?? snapshot.applyGroup;
  return `${scopeLabel} (${groupLabel})`;
}

function normalizeSku(value: string | null | undefined): string {
  return String(value ?? "").trim().toLowerCase();
}

/**
 * Published contract cho Excel Báo cáo: gán voucher của 1 hóa đơn về từng dòng sản phẩm.
 * - Type 2/3/4: theo SKU đích, mỗi dòng giữ tiền giảm riêng.
 * - Type 1 (ORDER_TOTAL): các dòng thuộc nhóm áp dụng dùng chung 1 khoản giảm (gộp ô).
 * Snapshot không khớp dòng nào được gán vào dòng trống đầu tiên để tổng tiền giảm không bị mất.
 */
function appendUnique(current: string, next: string): string {
  if (!next) return current;
  if (!current) return next;
  return current.split(", ").includes(next) ? current : `${current}, ${next}`;
}

/** Một dòng Excel giữ 1 ô mã/hình thức/tiền giảm; voucher chồng lên cùng dòng thì cộng tiền và ghép mã. */
function writeAllocation(
  result: Array<VoucherLineAllocation | null>,
  index: number,
  next: VoucherLineAllocation,
) {
  const current = result[index];
  if (!current) {
    result[index] = next;
    return;
  }
  result[index] = {
    code: appendUnique(current.code, next.code),
    formLabel: appendUnique(current.formLabel, next.formLabel),
    discountDong: current.discountDong + next.discountDong,
    orderMergeKey: null,
  };
}

export function allocateSaleVouchersToLines(
  lines: VoucherLineInput[],
  snapshots: SaleVoucherSnapshot[],
): Array<VoucherLineAllocation | null> {
  const result: Array<VoucherLineAllocation | null> = lines.map(() => null);
  const firstFree = () => result.findIndex((entry) => entry === null);

  for (const snap of snapshots) {
    if (snap.discountScope === "ORDER_TOTAL") continue;
    const target = normalizeSku(snap.targetSkuSnapshot);
    const matched = target === "" ? -1 : lines.findIndex((line) => normalizeSku(line.sku) === target);
    let index = matched;
    if (index < 0) index = firstFree();
    if (index < 0) continue;
    writeAllocation(result, index, {
      code: snap.voucherCode,
      formLabel: voucherFormLabel(snap),
      discountDong: snap.actualDiscountDong,
      orderMergeKey: null,
    });
  }

  for (const snap of snapshots) {
    if (snap.discountScope !== "ORDER_TOTAL") continue;
    const groupIndexes = lines
      .map((line, i) =>
        resolveVoucherGroupFromMetalClass(line.metalClass) === snap.applyGroup ? i : -1,
      )
      .filter((i) => i >= 0);
    const freeIndexes = groupIndexes.filter((i) => result[i] === null);
    if (freeIndexes.length > 0) {
      freeIndexes.forEach((i, position) => {
        result[i] = {
          code: snap.voucherCode,
          formLabel: voucherFormLabel(snap),
          discountDong: position === 0 ? snap.actualDiscountDong : 0,
          orderMergeKey: snap.id,
        };
      });
      continue;
    }
    // START - Cursor - p18-voucher-stack-scope - 26/12/2026
    const fallback = groupIndexes[0] ?? firstFree();
    if (fallback < 0) continue;
    writeAllocation(result, fallback, {
      code: snap.voucherCode,
      formLabel: voucherFormLabel(snap),
      discountDong: snap.actualDiscountDong,
      orderMergeKey: null,
    });
    // END - Cursor - p18-voucher-stack-scope - 26/12/2026
  }

  return result;
}
// END - ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
