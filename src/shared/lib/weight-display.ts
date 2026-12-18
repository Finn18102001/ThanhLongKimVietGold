/**
 * Weight / piece display.
 * PO 2026-12-18: Bạc không dùng HL — có khối lượng thật (products.weight) → «N chỉ», không → «chiếc».
 * PO 2026-12-18: Vàng không có «chiếc» — luôn hiển thị chỉ.
 * Không rõ kim loại (vd. dòng đá): chỉ khi có TL, không TL → chiếc.
 */

export function hasPurityHl(raw: string | null | undefined): boolean {
  return String(raw ?? "").trim() !== "";
}

/** Bạc: metal_class SILVER_*, receive_metal_kind SILVER, hoặc MG class SILVER. */
export function isSilverDisplayMetal(opts?: {
  metalClass?: string | null;
  receiveMetalKind?: string | null;
  marketClass?: string | null;
}): boolean {
  // START - Cursor - silver-no-hl - 18/12/2026
  // receive_metal_kind (chốt lúc nhập) thắng metal_class — có SKU vàng 10K bị gán nhầm SILVER_*.
  const rk = String(opts?.receiveMetalKind ?? "").trim().toUpperCase();
  if (rk === "SILVER") return true;
  if (rk === "GOLD") return false;
  // END - Cursor - silver-no-hl - 18/12/2026
  const mc = String(opts?.metalClass ?? "")
    .trim()
    .toUpperCase();
  if (mc.startsWith("SILVER")) return true;
  if (String(opts?.marketClass ?? "").trim().toUpperCase() === "SILVER") return true;
  return false;
}

// START - Cursor - gold-always-chi - 18/12/2026
/** Vàng: metal_class GOLD_*, receive_metal_kind GOLD, hoặc MG class 9999/999/9. */
export function isGoldDisplayMetal(opts?: {
  metalClass?: string | null;
  receiveMetalKind?: string | null;
  marketClass?: string | null;
}): boolean {
  const mc = String(opts?.metalClass ?? "")
    .trim()
    .toUpperCase();
  if (mc.startsWith("GOLD")) return true;
  if (String(opts?.receiveMetalKind ?? "").trim().toUpperCase() === "GOLD") return true;
  const market = String(opts?.marketClass ?? "").trim().toUpperCase();
  if (market !== "" && market !== "SILVER") return true;
  return false;
}
// END - Cursor - gold-always-chi - 18/12/2026

export type WeightDisplayOpts = {
  isSilver?: boolean;
  metalClass?: string | null;
  receiveMetalKind?: string | null;
  marketClass?: string | null;
  /** Bạc: products.weight đã nhập (pos_skus.weight_chi tự = 1 khi bỏ trống). undefined → dùng weightChi. */
  measuredWeightChi?: number | null; // Cursor - silver-chi-by-weight - 18/12/2026
};

function resolveIsSilver(opts?: WeightDisplayOpts): boolean {
  if (opts?.isSilver === true) return true;
  if (opts?.isSilver === false) return false;
  return isSilverDisplayMetal(opts);
}

/** True when UI should show piece (SL) instead of chỉ (KL). */
export function displayAsPiece(
  weightChi: number | null | undefined,
  hl: string | null | undefined,
  opts?: WeightDisplayOpts,
): boolean {
  const w = Number(weightChi);
  const noWeight = !Number.isFinite(w) || w <= 0;
  // START - Cursor - silver-only-piece-display - 16/12/2026
  // START - Cursor - silver-chi-by-weight - 18/12/2026
  if (resolveIsSilver(opts)) {
    if (opts?.measuredWeightChi === undefined) return noWeight;
    const measured = Number(opts.measuredWeightChi);
    return !(Number.isFinite(measured) && measured > 0);
  }
  // END - Cursor - silver-chi-by-weight - 18/12/2026
  if (isGoldDisplayMetal(opts)) return false; // Cursor - gold-always-chi - 18/12/2026
  // Không rõ kim loại: «chiếc» khi không có định lượng.
  return noWeight;
  // END - Cursor - silver-only-piece-display - 16/12/2026
}

export function formatWeightChiOrPiece(
  weightChi: number | null | undefined,
  hl: string | null | undefined,
  quantityOrOpts: number | WeightDisplayOpts = 1,
  maybeOpts?: WeightDisplayOpts,
): string {
  const quantity =
    typeof quantityOrOpts === "number" ? quantityOrOpts : 1;
  const opts =
    typeof quantityOrOpts === "number" ? maybeOpts : quantityOrOpts;
  const qty = Number.isFinite(quantity) && quantity > 0 ? Math.trunc(quantity) : 1;
  if (displayAsPiece(weightChi, hl, opts)) {
    return qty > 1 ? `${qty} chiếc` : "1 chiếc";
  }
  const w = Number(weightChi);
  const chi = `${w.toLocaleString("vi-VN", { maximumFractionDigits: 4 })} chỉ`;
  return qty > 1 ? `${chi} × ${qty}` : chi;
}

export function weightMeasureLabel(
  weightChi: number | null | undefined,
  hl: string | null | undefined,
  opts?: WeightDisplayOpts,
): "KL" | "SL" {
  return displayAsPiece(weightChi, hl, opts) ? "SL" : "KL";
}
