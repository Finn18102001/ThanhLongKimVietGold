import {
  isValidGoldAgeInput,
  marketGoldAgeSuggestions,
  marketGoldCanonicalAge,
  marketGoldUnitPriceDong,
} from "./market-gold-price";

export const JEWELRY_BUY_CLASSES = ["9999", "999"] as const;
export type JewelryBuyClass = (typeof JEWELRY_BUY_CLASSES)[number];

export const JEWELRY_BUY_CLASS_LABEL: Record<JewelryBuyClass, string> = {
  "9999": "Vàng trang sức 999.9",
  "999": "Vàng trang sức 999",
};

export type JewelryBuyCardPrice = {
  priceRowId: string;
  buyDong: number;
};

export type JewelryBuyCardPrices = Partial<Record<JewelryBuyClass, JewelryBuyCardPrice>>;

export function jewelryBuyCanonicalAge(jewelryClass: JewelryBuyClass): string {
  return marketGoldCanonicalAge(jewelryClass);
}

export function jewelryBuyAgeSuggestions(jewelryClass: JewelryBuyClass): string[] {
  return marketGoldAgeSuggestions(jewelryClass);
}

/** Giá / chỉ card trang sức. Tuổi khớp chuẩn card thì lấy nguyên giá card. */
export function jewelryBuyUnitPriceDong(
  cardBuyDongPerChi: number,
  goldAgeRaw: string,
  jewelryClass: JewelryBuyClass,
): number | null {
  if (!isValidGoldAgeInput(goldAgeRaw)) return null;
  return marketGoldUnitPriceDong(cardBuyDongPerChi, goldAgeRaw, jewelryClass);
}

export function isJewelryBuyClass(value: string | null | undefined): value is JewelryBuyClass {
  return value === "9999" || value === "999";
}
