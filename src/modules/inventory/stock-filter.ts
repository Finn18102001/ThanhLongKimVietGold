import { stockStatus, type StockFilter, type StockRow } from "./types";

export type StockListFilter = {
  query?: string;
  brand?: string;
  category?: string;
  productTypeId?: string;
  metalClass?: string;
  tab?: StockFilter;
  /** SKU ids matched by MSP search (OR into text query). */
  mspSkuIds?: string[];
};

/** Shared client/server filter for Kho hàng list + label-audit export. */
export function filterStockRows(rows: StockRow[], filter: StockListFilter = {}): StockRow[] {
  const q = String(filter.query ?? "")
    .trim()
    .toLowerCase();
  const brand = filter.brand ?? "";
  const category = filter.category ?? "";
  const productTypeId = filter.productTypeId ?? "";
  const metalClass = filter.metalClass ?? "";
  const tab = filter.tab ?? "ALL";
  const mspSkuIds = filter.mspSkuIds ?? [];

  return rows.filter((row) => {
    if (brand === "__none__") {
      if (row.brandName) return false;
    } else if (brand && row.brandName !== brand) {
      return false;
    }

    const status = stockStatus(row.quantity);
    if (tab !== "ALL" && status !== tab) return false;
    if (category && row.category !== category) return false;

    if (productTypeId === "__none__") {
      if (row.productTypeId) return false;
    } else if (productTypeId && row.productTypeId !== productTypeId) {
      return false;
    }

    if (metalClass === "__none__") {
      if (row.metalClass) return false;
    } else if (metalClass && row.metalClass !== metalClass) {
      return false;
    }

    if (!q) return true;
    const matchesText =
      row.name.toLowerCase().includes(q) ||
      row.sku.toLowerCase().includes(q) ||
      row.category.toLowerCase().includes(q) ||
      (row.brandName ?? "").toLowerCase().includes(q);
    const matchesMsp = q.length >= 2 && mspSkuIds.includes(row.skuId);
    return matchesText || matchesMsp;
  });
}
