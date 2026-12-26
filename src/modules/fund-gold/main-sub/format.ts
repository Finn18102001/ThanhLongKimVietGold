// START - Cursor - P24 - 26/12/2026
import type { GoldFundGroup, GoldOpenDiscrepancy } from "./types";

export const GROUP_LABEL: Record<GoldFundGroup, string> = {
  JEWELRY: "Trang sức",
  INVESTMENT: "Tích trữ",
  OTHER: "Loại khác",
};

export function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("vi-VN", { hour12: false });
}

export function formatSignedQty(n: number): string {
  if (n > 0) return `+${n}`;
  return String(n);
}

export function goldDiscrepancyNote(d: GoldOpenDiscrepancy): string {
  const parts = [
    d.diffJewelry !== 0 ? `trang sức ${formatSignedQty(d.diffJewelry)}` : null,
    d.diffInvestment !== 0 ? `tích trữ ${formatSignedQty(d.diffInvestment)}` : null,
    d.diffOther !== 0 ? `loại khác ${formatSignedQty(d.diffOther)}` : null,
  ].filter(Boolean);
  return `${d.code} lệch ${parts.join(", ")}.`;
}
// END - Cursor - P24 - 26/12/2026
