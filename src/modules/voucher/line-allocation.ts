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
export function allocateSaleVouchersToLines(
  lines: VoucherLineInput[],
  snapshots: SaleVoucherSnapshot[],
): Array<VoucherLineAllocation | null> {
  const result: Array<VoucherLineAllocation | null> = lines.map(() => null);
  const firstFree = () => result.findIndex((entry) => entry === null);

  for (const snap of snapshots) {
    if (snap.discountScope === "ORDER_TOTAL") continue;
    const target = normalizeSku(snap.targetSkuSnapshot);
    let index = result.findIndex(
      (entry, i) => entry === null && target !== "" && normalizeSku(lines[i].sku) === target,
    );
    if (index < 0) index = firstFree();
    if (index < 0) continue;
    result[index] = {
      code: snap.voucherCode,
      formLabel: voucherFormLabel(snap),
      discountDong: snap.actualDiscountDong,
      orderMergeKey: null,
    };
  }

  for (const snap of snapshots) {
    if (snap.discountScope !== "ORDER_TOTAL") continue;
    let indexes = result
      .map((entry, i) => (entry === null ? i : -1))
      .filter(
        (i) => i >= 0 && resolveVoucherGroupFromMetalClass(lines[i].metalClass) === snap.applyGroup,
      );
    if (indexes.length === 0) {
      const free = firstFree();
      indexes = free < 0 ? [] : [free];
    }
    indexes.forEach((i, position) => {
      result[i] = {
        code: snap.voucherCode,
        formLabel: voucherFormLabel(snap),
        discountDong: position === 0 ? snap.actualDiscountDong : 0,
        orderMergeKey: snap.id,
      };
    });
  }

  return result;
}
// END - ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
