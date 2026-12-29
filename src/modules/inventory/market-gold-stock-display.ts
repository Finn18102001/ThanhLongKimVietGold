/**
 * Kho hàng display-only: gộp SKU Vàng thị trường thành 4 nhóm + Bạc thị trường 1 nhóm.
 * Không đụng ledger/SKU.
 * Quy tắc class khớp pos_private.market_gold_class_from (P1-06).
 */

import {
  MARKET_GOLD_CLASS_LABEL,
  type MarketGoldClass,
} from "@/modules/pos/types";
import { stockStatus, type StockRow } from "./types";

export type GoldMarketDisplayClass = MarketGoldClass;

export const GOLD_MARKET_DISPLAY_CLASSES: GoldMarketDisplayClass[] = [
  "9999",
  "999",
  "99",
  "9",
  "SILVER",
];

export type StockDisplayRow = StockRow & {
  /** Synthetic group row id for React key; absent on raw SKU rows. */
  displayGroupKey?: string;
  isMarketGoldGroup?: boolean;
  isJewelryBuyGroup?: boolean;
  memberCount?: number;
  /** Raw member SKU ids when this is a market-gold display group (label-audit highlight). */
  memberSkuIds?: string[];
};

const JEWELRY_BUY_DISPLAY: Record<"9999" | "999", { name: string }> = {
  "9999": { name: "Vàng trang sức 999.9" },
  "999": { name: "Vàng trang sức 999" },
};

/** Mirror SQL market_gold_class_from for gold (not silver). */
export function marketGoldClassFrom(
  goldType: string | null | undefined,
  goldAge: string | null | undefined,
): GoldMarketDisplayClass {
  const type = goldType ?? "";
  if (/bạc|bac/i.test(type)) return "SILVER";

  const ageRaw = (goldAge ?? "").trim().replace(",", ".");
  const match = ageRaw.match(/[0-9]+(?:\.[0-9]+)?/);
  if (!match) {
    return type.includes("9999") ? "9999" : "999";
  }
  let v = Number(match[0]);
  if (/k/i.test(ageRaw)) v = (v * 100) / 24;
  while (v > 100) v /= 10;
  if (v >= 99.95) return "9999";
  if (v === 99) return "99";
  if (v >= 99.0) return "999";
  return "9";
}

export function resolveGoldMarketClass(row: StockRow): GoldMarketDisplayClass | null {
  if (!row.isMarketGold) return null;
  if (row.marketPurityClass === "SILVER") return "SILVER";
  if (
    row.marketPurityClass === "9999" ||
    row.marketPurityClass === "999" ||
    row.marketPurityClass === "99" ||
    row.marketPurityClass === "9"
  ) {
    return row.marketPurityClass;
  }
  return marketGoldClassFrom(row.name, row.purity ?? null);
}

function aggregateMarketGroup(
  cls: GoldMarketDisplayClass,
  members: StockRow[],
): StockDisplayRow {
  const quantity = members.reduce((s, m) => s + m.quantity, 0);
  const totalWeight = members.reduce((s, m) => s + m.quantity * m.weightChi, 0);
  const costSum = members.reduce((s, m) => {
    if (m.lastCostDong == null || m.quantity <= 0) return s;
    return s + m.lastCostDong * m.quantity;
  }, 0);
  const qtyForCost = members.reduce(
    (s, m) => (m.lastCostDong != null && m.quantity > 0 ? s + m.quantity : s),
    0,
  );
  const lastCostDong = qtyForCost > 0 ? Math.round(costSum / qtyForCost) : null;
  const valueSum = members.reduce((s, m) => {
    if (m.unitPriceDong == null) return s;
    return s + m.unitPriceDong * m.quantity;
  }, 0);
  const hasValue = members.some((m) => m.unitPriceDong != null);
  const isSilver = cls === "SILVER";
  return {
    skuId: `mg-group-${cls}`,
    sku: "—",
    name: MARKET_GOLD_CLASS_LABEL[cls],
    quantity,
    weightChi: quantity > 0 ? Number((totalWeight / quantity).toFixed(4)) : totalWeight,
    unitPriceDong: hasValue && quantity > 0 ? Math.round(valueSum / quantity) : null,
    lastCostDong,
    imageUrl: null,
    category: isSilver ? "Bạc thị trường" : "Vàng thị trường",
    brandId: null,
    brandName: isSilver ? "Bạc thị trường" : "Vàng thị trường",
    productTypeId: null,
    metalClass: null,
    purity: null,
    stockUpdatedAt: null,
    isMarketGold: true,
    marketPurityClass: cls,
    displayGroupKey: `mg-group-${cls}`,
    isMarketGoldGroup: true,
    memberCount: members.length,
    // START - Cursor - label-audit-stock - 10/12/2026
    memberSkuIds: members.map((m) => m.skuId),
    // END - Cursor - label-audit-stock - 10/12/2026
  };
}

function aggregateJewelryGroup(
  cls: "9999" | "999",
  members: StockRow[],
): StockDisplayRow {
  const quantity = members.reduce((s, m) => s + m.quantity, 0);
  const totalWeight = members.reduce((s, m) => s + m.quantity * m.weightChi, 0);
  const costSum = members.reduce((s, m) => {
    if (m.lastCostDong == null || m.quantity <= 0) return s;
    return s + m.lastCostDong * m.quantity;
  }, 0);
  const qtyForCost = members.reduce(
    (s, m) => (m.lastCostDong != null && m.quantity > 0 ? s + m.quantity : s),
    0,
  );
  const lastCostDong = qtyForCost > 0 ? Math.round(costSum / qtyForCost) : null;
  const valueSum = members.reduce((s, m) => {
    if (m.unitPriceDong == null) return s;
    return s + m.unitPriceDong * m.quantity;
  }, 0);
  const hasValue = members.some((m) => m.unitPriceDong != null);
  return {
    skuId: `gj-group-${cls}`,
    sku: "—",
    name: JEWELRY_BUY_DISPLAY[cls].name,
    quantity,
    weightChi: quantity > 0 ? Number((totalWeight / quantity).toFixed(4)) : totalWeight,
    unitPriceDong: hasValue && quantity > 0 ? Math.round(valueSum / quantity) : null,
    lastCostDong,
    imageUrl: null,
    category: "Vàng trang sức",
    brandId: null,
    brandName: "Vàng trang sức",
    productTypeId: null,
    metalClass: "GOLD_JEWELRY",
    purity: null,
    stockUpdatedAt: null,
    isMarketGold: false,
    jewelryBuyClass: cls,
    displayGroupKey: `gj-group-${cls}`,
    isJewelryBuyGroup: true,
    memberCount: members.length,
    memberSkuIds: members.map((m) => m.skuId),
  };
}

/**
 * UI rows: non-MG stay 1:1; MG collapse to ≤5 group rows (9999/999/99/9/SILVER).
 * Jewelry buy cards collapse by jewelry_buy_class.
 * Export must use the original `rows` / filtered raw list — never these groups.
 */
export function toStockDisplayRows(rows: StockRow[]): StockDisplayRow[] {
  const groups = new Map<GoldMarketDisplayClass, StockRow[]>();
  const jewelryGroups = new Map<"9999" | "999", StockRow[]>();
  const passthrough: StockDisplayRow[] = [];

  for (const row of rows) {
    if (row.jewelryBuyClass === "9999" || row.jewelryBuyClass === "999") {
      const list = jewelryGroups.get(row.jewelryBuyClass) ?? [];
      list.push(row);
      jewelryGroups.set(row.jewelryBuyClass, list);
      continue;
    }
    if (!row.isMarketGold) {
      passthrough.push(row);
      continue;
    }
    const cls = resolveGoldMarketClass(row);
    if (cls == null) {
      passthrough.push(row);
      continue;
    }
    const list = groups.get(cls) ?? [];
    list.push(row);
    groups.set(cls, list);
  }

  const groupRows: StockDisplayRow[] = GOLD_MARKET_DISPLAY_CLASSES.flatMap((cls) => {
    const members = groups.get(cls);
    if (!members || members.length === 0) return [];
    return [aggregateMarketGroup(cls, members)];
  });

  const jewelryRows: StockDisplayRow[] = (["9999", "999"] as const).flatMap((cls) => {
    const members = jewelryGroups.get(cls);
    if (!members || members.length === 0) return [];
    return [aggregateJewelryGroup(cls, members)];
  });

  return [...groupRows, ...jewelryRows, ...passthrough];
}

export function stockDisplayStatus(row: StockDisplayRow) {
  return stockStatus(row.quantity);
}
