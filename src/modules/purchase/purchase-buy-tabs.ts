import type { PurchaseCatalogItem } from "./types";

export const PURCHASE_BUY_TABS = [
  "GOLD_INVESTMENT",
  "GOLD_JEWELRY",
  "MARKET_GOLD",
  "SILVER",
] as const;

export type PurchaseBuyTab = (typeof PURCHASE_BUY_TABS)[number];

export const PURCHASE_BUY_TAB_LABEL: Record<PurchaseBuyTab, string> = {
  GOLD_INVESTMENT: "Vàng tích trữ",
  GOLD_JEWELRY: "Vàng trang sức",
  MARKET_GOLD: "Vàng thị trường",
  SILVER: "Bạc",
};

export const PURCHASE_MARKET_GOLD_CLASSES = ["9999", "999", "9"] as const;

export function catalogItemMatchesBuyTab(
  item: PurchaseCatalogItem,
  tab: PurchaseBuyTab,
): boolean {
  const metal = (item.metalClass || "").trim().toUpperCase();
  if (tab === "GOLD_INVESTMENT") return metal === "GOLD_INVESTMENT";
  if (tab === "GOLD_JEWELRY") return metal === "GOLD_JEWELRY";
  if (tab === "MARKET_GOLD") return false;
  return metal === "SILVER_INVESTMENT" || metal === "SILVER_JEWELRY";
}
