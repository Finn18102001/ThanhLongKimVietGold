/**
 * Shared gold-age / purity input rules for Nhập kho, CRUD, label receive, etc.
 * Dot-only decimals; never auto-convert comma → dot (avoids silent data changes).
 */

/** Jewelry millesimal / tuổi vàng typed in forms (max 3 decimal places). */
export const GOLD_AGE_INPUT_PATTERN = /^\d{1,4}(\.\d{1,3})?$/;

export const GOLD_AGE_COMMA_ERROR =
  "Chỉ dùng dấu chấm (.) làm dấu thập phân. Không nhập dấu phẩy (,).";

export const GOLD_AGE_FORMAT_ERROR =
  "Tuổi vàng/hàm lượng phải là số, tối đa 3 chữ số thập phân (vd: 99.9).";

export const GOLD_AGE_RANGE_ERROR = "Tuổi vàng/hàm lượng phải trong khoảng (0, 1000].";

export type GoldAgeParseOk = { ok: true; text: string; value: number };
export type GoldAgeParseErr = { ok: false; error: string };
export type GoldAgeParseResult = GoldAgeParseOk | GoldAgeParseErr;

/** True when the raw string contains a comma (invalid decimal separator). */
export function goldAgeInputHasComma(raw: string): boolean {
  return String(raw).includes(",");
}

/**
 * Validate typed gold-age / hàm lượng for forms and server actions.
 * Empty string is invalid here — callers that allow empty must check trim first.
 */
export function parseGoldAgeInputStrict(raw: string): GoldAgeParseResult {
  const text = String(raw ?? "").trim();
  if (!text) {
    return { ok: false, error: GOLD_AGE_FORMAT_ERROR };
  }
  if (goldAgeInputHasComma(text)) {
    return { ok: false, error: GOLD_AGE_COMMA_ERROR };
  }
  if (!GOLD_AGE_INPUT_PATTERN.test(text)) {
    return { ok: false, error: GOLD_AGE_FORMAT_ERROR };
  }
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0 || value > 1000) {
    return { ok: false, error: GOLD_AGE_RANGE_ERROR };
  }
  return { ok: true, text, value };
}

/** Optional field: empty → null; otherwise same rules as parseGoldAgeInputStrict. */
export function parseOptionalGoldAgeInput(raw: string): GoldAgeParseResult | { ok: true; text: ""; value: null } {
  const text = String(raw ?? "").trim();
  if (!text) return { ok: true, text: "", value: null };
  return parseGoldAgeInputStrict(text);
}

/**
 * Board / catalog `gold_price_rows.purity` is display text and may use VN commas (e.g. "999,9").
 * Normalize only when seeding forms/cart from the board — not when accepting free-typed user input.
 */
export function normalizeBoardPurityHint(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const text = String(raw).trim();
  if (!text) return null;
  return text.includes(",") ? text.replace(/,/g, ".") : text;
}
