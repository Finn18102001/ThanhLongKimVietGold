/**
 * Market-gold buy: Giá mua thực tế (tổng tiền vàng dòng) =
 *   trọng lượng (chỉ) × giá card (đ/chỉ) × (tuổi vàng thực tế / tuổi chuẩn card)
 * Tuổi chuẩn theo card: 999.9 → 9999, 99.9 → 999, 9 → 9
 * → chọn đúng tuổi chuẩn thì Giá mua thực tế = TL × giá card.
 * Tuổi / hàm lượng: chỉ số nguyên (không dấu . ,).
 * unit_price_dong lưu suy từ tổng / TL để BE: gold = unit × weight × qty (qty=1).
 */

import type { MarketGoldClass } from "@/modules/pos/types";

/** Chỉ số nguyên 1–4 chữ số (9999, 999, 9, 980…). */
const GOLD_AGE_PATTERN = /^\d{1,4}$/;

/** Options tuổi vàng (datalist). */
export const MARKET_GOLD_AGE_OPTIONS = ["9999", "999", "9", "980"] as const;

/** Tuổi chuẩn của card — mẫu số công thức; option đầu khi mở card. */
export function marketGoldCanonicalAge(marketClass: MarketGoldClass | null | undefined): string {
  if (marketClass === "9999") return "9999";
  if (marketClass === "9") return "9";
  if (marketClass === "999") return "999";
  return "999";
}

/** Gợi ý datalist: tuổi chuẩn card đứng đầu. */
export function marketGoldAgeSuggestions(marketClass: MarketGoldClass | null | undefined): string[] {
  const head = marketGoldCanonicalAge(marketClass);
  return [head, ...MARKET_GOLD_AGE_OPTIONS.filter((v) => v !== head)];
}

/** Strip mọi ký tự không phải chữ số (chặn . , và chữ). */
export function sanitizeGoldAgeDigits(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 4);
}

export function isValidGoldAgeInput(raw: string): boolean {
  const t = raw.trim();
  if (!t) return false;
  return GOLD_AGE_PATTERN.test(t);
}

/** Parse tuổi vàng số học cho công thức; null nếu trống/không hợp lệ. */
export function parseGoldAgeForFormula(raw: string): number | null {
  const t = raw.trim();
  if (!GOLD_AGE_PATTERN.test(t)) return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

export function marketGoldAgeDenominator(marketClass: MarketGoldClass | null | undefined): number {
  return Number(marketGoldCanonicalAge(marketClass));
}

/** Tổng tiền vàng dòng (VND nguyên). */
export function marketGoldActualDong(
  weightChi: number,
  cardBuyDongPerChi: number,
  goldAgeRaw: string,
  marketClass?: MarketGoldClass | null,
): number | null {
  const age = parseGoldAgeForFormula(goldAgeRaw);
  const denom = marketGoldAgeDenominator(marketClass);
  if (age == null) return null;
  if (!(weightChi > 0) || !(cardBuyDongPerChi >= 0) || !(denom > 0)) return null;
  return Math.round(weightChi * cardBuyDongPerChi * (age / denom));
}

/**
 * Đơn giá/chỉ gửi BE (= giá card đã điều chỉnh tuổi).
 * Khi weight > 0: suy từ tổng thực tế / TL để khớp làm tròn tổng.
 */
export function marketGoldUnitPriceDong(
  weightChi: number,
  cardBuyDongPerChi: number,
  goldAgeRaw: string,
  marketClass?: MarketGoldClass | null,
): number | null {
  const actual = marketGoldActualDong(weightChi, cardBuyDongPerChi, goldAgeRaw, marketClass);
  if (actual == null) return null;
  if (!(weightChi > 0)) return null;
  return Math.round(actual / weightChi);
}
