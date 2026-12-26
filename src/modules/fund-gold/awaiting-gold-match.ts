import type { SaleAwaitingGoldRow } from "./types";

export function normalizeAwaitingGoldScanCode(raw: string): string {
  return raw.trim().toUpperCase();
}

/** Match invoice / deposit code or sale number already visible on «Đơn đã lưu». */
export function matchAwaitingGoldRow(
  rows: SaleAwaitingGoldRow[],
  rawCode: string,
): SaleAwaitingGoldRow | null {
  const needle = normalizeAwaitingGoldScanCode(rawCode);
  if (!needle) return null;
  return (
    rows.find((row) => {
      const invoiceNo = normalizeAwaitingGoldScanCode(row.invoiceNo ?? "");
      const saleNo = normalizeAwaitingGoldScanCode(row.saleNo);
      return invoiceNo === needle || saleNo === needle;
    }) ?? null
  );
}
