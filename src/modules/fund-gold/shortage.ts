// START - ECO0692_ANHNT - P26 - 28/12/2026
import type { GoldShortageLine } from "./types";

function formatLine(line: GoldShortageLine): string {
  const name = line.productName ? ` ${line.productName}` : "";
  const parts = [
    line.fundQty != null ? `${line.fundCode ?? "Quỹ vàng"} có ${line.fundQty}` : null,
    `kho có ${line.storeQty}`,
  ].filter(Boolean);
  return `${line.skuCode}${name} cần ${line.need} (${parts.join(", ")})`;
}

export function formatGoldShortageAlert(lines: GoldShortageLine[]): string | null {
  if (lines.length === 0) return null;
  return `Chưa đủ vàng để trả: ${lines.map(formatLine).join("; ")}. Báo Quỹ vàng chính / Admin cấp.`;
}
// END - ECO0692_ANHNT - P26 - 28/12/2026
