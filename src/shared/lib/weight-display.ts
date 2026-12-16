/**
 * Weight / piece display.
 * PO 2026-12-16: «1 chiếc» khi không HL **chỉ áp bạc**.
 * Vàng: giữ KL theo weightChi như trước (có TL → «N chỉ»).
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
  const mc = String(opts?.metalClass ?? "")
    .trim()
    .toUpperCase();
  if (mc.startsWith("SILVER")) return true;
  if (String(opts?.receiveMetalKind ?? "").trim().toUpperCase() === "SILVER") return true;
  if (String(opts?.marketClass ?? "").trim().toUpperCase() === "SILVER") return true;
  return false;
}

export type WeightDisplayOpts = {
  isSilver?: boolean;
  metalClass?: string | null;
  receiveMetalKind?: string | null;
  marketClass?: string | null;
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
  if (resolveIsSilver(opts)) {
    if (!hasPurityHl(hl)) return true;
    return noWeight;
  }
  // Vàng / khác: chỉ «1 chiếc» khi không có định lượng — không phụ thuộc HL.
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
