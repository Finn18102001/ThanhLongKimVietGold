import { isSilverDisplayMetal } from "@/shared/lib/weight-display";
import type { StockRow } from "./types";

/** Định lượng 1 món cho kho / gia công — đồng bộ weight-display + RPC sku_inventory_unit_weight_chi. */
export function inventoryUnitWeightChi(
  row: Pick<StockRow, "weightChi" | "measuredWeightChi" | "metalClass" | "marketPurityClass">,
): number {
  if (
    isSilverDisplayMetal({
      metalClass: row.metalClass,
      marketClass: row.marketPurityClass,
    })
  ) {
    const measured = row.measuredWeightChi;
    if (measured != null && Number.isFinite(Number(measured)) && Number(measured) > 0) {
      return Number(measured);
    }
  }
  const w = Number(row.weightChi);
  return Number.isFinite(w) && w > 0 ? w : 0;
}

export function inventoryLineWeightChi(
  quantity: number,
  row: Pick<StockRow, "weightChi" | "measuredWeightChi" | "metalClass" | "marketPurityClass">,
): number {
  const qty = Number.isFinite(quantity) && quantity > 0 ? quantity : 0;
  return Number((qty * inventoryUnitWeightChi(row)).toFixed(4));
}

export function formatInventoryChi(v: number): string {
  return `${Number(v.toFixed(4))} chỉ`;
}