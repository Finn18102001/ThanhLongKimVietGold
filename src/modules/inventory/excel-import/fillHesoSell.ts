import {
  boardUnitChiFromProductName,
  calcGoldSellDongFromHesoBoard,
  purityToDecimal,
} from "../priceLink";
import type { PriceRowOption } from "../types";
import type { ExcelImportPreviewRow, ExcelImportSheetKind } from "./types";

function fold(s: string): string {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function purityKey(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const t = String(raw).trim();
  if (!t) return null;
  const compact = t.replace(",", ".").replace(/\s+/g, "");
  const k = compact.match(/^(\d+(?:\.\d+)?)k$/i);
  if (k) return `${k[1].toLowerCase()}k`;
  const n = Number(compact);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n === 10 || n === 10.0) return "10k";
  if (Math.abs(n - 416) < 1e-9 || Math.abs(n - 420) < 1e-9 || Math.abs(n - 0.42) < 1e-9) {
    return "416";
  }
  if (Math.abs(n - 999.9) < 1e-6 || Math.abs(n - 9999) < 1e-9) return "999.9";
  if (Math.abs(n - 99.9) < 1e-6 || n === 999) return "99.9";
  return String(n);
}

/** Pull millesimal / 10K tokens from a free-text price-row label. */
function extractPurityKeys(raw: string): string[] {
  const keys = new Set<string>();
  const text = String(raw ?? "");
  for (const m of text.matchAll(/(\d+(?:[.,]\d+)?)\s*k\b/gi)) {
    const k = purityKey(`${m[1]}k`);
    if (k) keys.add(k);
  }
  for (const m of text.matchAll(/(\d{2,4}(?:[.,]\d+)?)/g)) {
    const k = purityKey(m[1]);
    if (k) keys.add(k);
  }
  return [...keys];
}

function brandFold(p: PriceRowOption): string {
  return fold(p.brand);
}

function productFold(p: PriceRowOption): string {
  return fold(p.product);
}

/**
 * Match Excel «Dòng bảng giá» to gold_price_rows.
 * Accepts exact product, «Product (999,9)», or «BRAND - PRODUCT 999,9».
 * Purity in the label / «Độ tinh khiết bảng giá» disambiguates duplicate names.
 * Ignore board-purity «10K» when the label already has 999,9 (file 10K hay ghi 10K nhầm).
 */
export function matchImportPriceRow(
  row: ExcelImportPreviewRow,
  priceRows: PriceRowOption[],
): PriceRowOption | null {
  const label = row.priceRowLabel.trim();
  const brandHint = row.priceBrandName.trim();
  if (!label && !brandHint) return null;

  const labelFold = fold(label);
  const brandHintFold = fold(brandHint);
  const fromLabel = extractPurityKeys(label);
  const fromCol = extractPurityKeys(row.pricePurity);
  const colIsTenK = fromCol.length === 1 && fromCol[0] === "10k";
  const purityHints = fromLabel.length ? fromLabel : colIsTenK ? [] : fromCol;

  const scored: Array<{ row: PriceRowOption; score: number }> = [];
  for (const p of priceRows) {
    if (!p.product?.trim() && !p.brand?.trim()) continue;
    const pf = productFold(p);
    const bf = brandFold(p);
    const pk = purityKey(p.purity);
    let score = 0;

    if (label && (pf === labelFold || fold(p.id) === labelFold)) score += 100;
    if (label && pf && (labelFold.includes(pf) || pf.includes(labelFold))) score += 40;
    const combo = [bf, pf, pk].filter(Boolean).join(" ");
    if (label && combo && (fold(combo) === labelFold || labelFold.includes(pf))) {
      if (labelFold.includes(bf) && pf) score += 20;
    }
    if (brandHintFold && bf && (bf === brandHintFold || brandHintFold.includes(bf))) score += 15;
    if (purityHints.length && pk && purityHints.includes(pk)) score += 25;
    if (purityHints.length && pk && !purityHints.includes(pk)) score -= 30;
    if (score > 0) scored.push({ row: p, score });
  }
  if (scored.length === 0) return null;
  scored.sort((a, b) => b.score - a.score);
  const best = scored[0];
  if (best.score < 40) return null;
  return best.row;
}

export function isExcelHesoSellMode(row: ExcelImportPreviewRow): boolean {
  const label = fold(row.sellModeLabel);
  if (label.includes("he so") || label.includes("heso")) return true;
  if (!label && row.heso != null && row.heso > 0) return true;
  return false;
}

/** Preview fill: (TL × HL × board_sell/chỉ + công bán) × hệ số. Null nếu thiếu input. */
export function suggestExcelHesoSellDong(
  row: ExcelImportPreviewRow,
  sheetKind: ExcelImportSheetKind,
  priceRows: PriceRowOption[],
): number | null {
  if (sheetKind !== "10K" && sheetKind !== "610") return null;
  if (!isExcelHesoSellMode(row)) return null;
  if (row.heso == null || row.heso <= 0) return null;
  const weight = row.metalWeightChi;
  if (weight == null || weight <= 0) return null;
  const hl = purityToDecimal(
    row.goldAgeNormalized ?? (row.goldAgeRaw.trim() === "" ? null : row.goldAgeRaw),
  );
  if (hl == null) return null;
  const priceRow = matchImportPriceRow(row, priceRows);
  if (!priceRow || priceRow.sellDong < 0) return null;
  const labor = row.laborFeeDong ?? 0;
  if (!Number.isInteger(labor) || labor < 0) return null;
  const unit = boardUnitChiFromProductName(priceRow.product);
  return calcGoldSellDongFromHesoBoard(
    priceRow.sellDong,
    unit,
    weight,
    hl,
    labor,
    row.heso,
  );
}

export function withFilledHesoSell(
  row: ExcelImportPreviewRow,
  sheetKind: ExcelImportSheetKind,
  priceRows: PriceRowOption[],
): ExcelImportPreviewRow {
  if (row.sellPriceFromFile) return row;
  if (row.sellPriceManual) return row;
  const suggested = suggestExcelHesoSellDong(row, sheetKind, priceRows);
  if (suggested == null) return row;
  if (row.sellPriceDong === suggested) return row;
  return { ...row, sellPriceDong: suggested };
}
