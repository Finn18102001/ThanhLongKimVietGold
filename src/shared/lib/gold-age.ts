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

/**
 * Display-only map for sell flow (POS / hóa đơn / phiếu bán / YC).
 * Does not change stored gold_age, pricing, or business formulas.
 * 420 → 10k · 750 → 18K · 960 → 23K · 610 → 610; other values unchanged.
 */
export function formatGoldAgeSellDisplay(
  raw: string | number | null | undefined,
): string {
  if (raw == null) return "";
  const text = String(raw).trim();
  if (!text) return "";
  const normalized = text.replace(",", ".");
  const num = Number(normalized);
  if (!Number.isFinite(num)) return text;
  if (Math.abs(num - 420) < 1e-9) return "10k";
  if (Math.abs(num - 750) < 1e-9) return "18K";
  if (Math.abs(num - 960) < 1e-9) return "23K";
  if (Math.abs(num - 610) < 1e-9) return "610";
  return text;
}

/** 10k aliases → certificate «417» (display only). */
function isInvoiceDisplay417(num: number): boolean {
  return (
    Math.abs(num - 41.6) < 1e-9 ||
    Math.abs(num - 41.7) < 1e-9 ||
    Math.abs(num - 420) < 1e-9
  );
}

/**
 * 610-class aliases (62.5 · 63 · 625 · 630 · …) → certificate «610» (display only).
 * PO 2026-12-15: quy chuẩn in 610; không đụng tính giá / kiểm toán.
 */
function isInvoiceDisplay610(num: number): boolean {
  const aliases = [610, 620, 625, 630, 62.5, 62.2, 63, 0.625, 0.63, 0.622];
  return aliases.some((a) => Math.abs(num - a) < 1e-9);
}

/**
 * Giấy đảm bảo / hóa đơn bán — display only; storage & POS cart / formulas unchanged.
 * PO 2026-12-15: 41.6 · 41.7 · 420 → «417»; nhóm 62.5–630 (610) → «610».
 */
export function formatGoldAgeInvoiceDisplay(
  raw: string | number | null | undefined,
): string {
  if (raw == null) return "";
  const text = String(raw).trim();
  if (!text) return "";
  const normalized = text.replace(",", ".");
  const num = Number(normalized);
  if (!Number.isFinite(num)) return text;
  if (isInvoiceDisplay417(num)) return "417";
  if (isInvoiceDisplay610(num)) return "610";
  if (Math.abs(num - 750) < 1e-9) return "18K";
  if (Math.abs(num - 960) < 1e-9) return "23K";
  return text;
}

/** Tiền công on certificate: chỉ tuổi vàng class 9999 / 999 (khớp market_gold_class_from). */
export function invoiceCertificateAllowsLaborLine(
  goldAgeRaw: string | null | undefined,
): boolean {
  const ageRaw = (goldAgeRaw ?? "").trim().replace(",", ".");
  if (!ageRaw) return false;
  const match = ageRaw.match(/[0-9]+(?:\.[0-9]+)?/);
  if (!match) {
    return ageRaw.includes("9999");
  }
  let v = Number(match[0]);
  if (!Number.isFinite(v)) return false;
  if (/k/i.test(ageRaw)) v = (v * 100) / 24;
  while (v > 100) v /= 10;
  if (v >= 99.95) return true;
  if (v >= 99.0) return true;
  return false;
}
