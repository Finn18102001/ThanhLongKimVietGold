/**
 * Market-gold buy:
 *   Giá thực tế (đ/chỉ) = giá card × % tuổi vàng
 *     980 → 98%, 990 → 99%, 9990 → 99.9%  (age / 10^số_chữ_số)
 *     tuổi khớp chuẩn card (999/9999/9) → 100% giá card (lấy trực tiếp)
 *   Tổng tiền vàng = Giá thực tế × trọng lượng (chỉ).
 * Không chia tuổi chuẩn card (không còn /999).
 * unit_price_dong lưu = Giá thực tế (đ/chỉ) để BE: gold = unit × weight × qty (qty=1).
 */

import type { MarketGoldClass } from "@/modules/pos/types";

/** Chỉ số nguyên 1–4 chữ số (9999, 999, 9, 980…). */
const GOLD_AGE_PATTERN = /^\d{1,4}$/;

/** Options tuổi vàng (datalist). */
export const MARKET_GOLD_AGE_OPTIONS = ["9999", "999", "99", "9", "980"] as const;

/** Tuổi chuẩn của card — option đầu khi mở card; khớp → lấy giá card. */
export function marketGoldCanonicalAge(marketClass: MarketGoldClass | null | undefined): string {
  if (marketClass === "9999") return "9999";
  if (marketClass === "99") return "99";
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

/**
 * Đổi tuổi nguyên → hệ số tinh khiết.
 * 9 → 0.9, 99 → 0.99, 990 → 0.99, 9990 → 0.999
 */
export function goldAgePurityFactor(age: number): number | null {
  if (!(age > 0) || !Number.isFinite(age)) return null;
  const digits = String(Math.trunc(age)).length;
  if (digits < 1 || digits > 4) return null;
  return age / 10 ** digits;
}

/**
 * Giá thực tế (đ/chỉ). Tuổi khớp chuẩn card → bằng giá card.
 * Không phụ thuộc trọng lượng. Không chia tuổi chuẩn card (999/9999…).
 */
export function marketGoldUnitPriceDong(
  cardBuyDongPerChi: number,
  goldAgeRaw: string,
  marketClass?: MarketGoldClass | null,
): number | null {
  const age = parseGoldAgeForFormula(goldAgeRaw);
  const canonical = marketGoldAgeDenominator(marketClass);
  if (age == null) return null;
  if (!(cardBuyDongPerChi >= 0) || !(canonical > 0)) return null;
  if (age === canonical) return Math.round(cardBuyDongPerChi);
  const factor = goldAgePurityFactor(age);
  if (factor == null) return null;
  return Math.round(cardBuyDongPerChi * factor);
}

/** Tổng tiền vàng dòng = Giá thực tế × TL (VND nguyên). */
export function marketGoldActualDong(
  weightChi: number,
  cardBuyDongPerChi: number,
  goldAgeRaw: string,
  marketClass?: MarketGoldClass | null,
): number | null {
  const unit = marketGoldUnitPriceDong(cardBuyDongPerChi, goldAgeRaw, marketClass);
  if (unit == null) return null;
  if (!(weightChi > 0)) return null;
  return Math.round(unit * weightChi);
}
