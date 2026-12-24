// START - ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
import type ExcelJS from "exceljs";
import type { TransactionExportRow } from "./types";

export function reportGroupKey(row: TransactionExportRow): string {
  return `${row.type}|${row.code}|${row.invoiceNo ?? ""}`;
}

/** Newest document first; inside a document, lines sharing a voucher code sit next to each other. */
export function sortReportRows(rows: TransactionExportRow[]): TransactionExportRow[] {
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const byTime = b.row.completedAt.localeCompare(a.row.completedAt);
      if (byTime !== 0) return byTime;
      const byDoc = reportGroupKey(a.row).localeCompare(reportGroupKey(b.row));
      if (byDoc !== 0) return byDoc;
      const codeA = a.row.voucherCodes;
      const codeB = b.row.voucherCodes;
      if (codeA !== codeB) {
        if (!codeA) return 1;
        if (!codeB) return -1;
        return codeA.localeCompare(codeB);
      }
      return a.index - b.index;
    })
    .map((entry) => entry.row);
}

/** Merge consecutive rows in [start, end) whose key is equal and non-empty. Row 1 is the header. */
export function mergeRuns(
  sheet: ExcelJS.Worksheet,
  rows: TransactionExportRow[],
  start: number,
  end: number,
  keyOf: (row: TransactionExportRow) => string | null,
  cols: number[],
  moneyCols: ReadonlySet<number>,
) {
  let runStart = start;
  while (runStart < end) {
    const key = keyOf(rows[runStart]);
    let runEnd = runStart + 1;
    while (key && runEnd < end && keyOf(rows[runEnd]) === key) runEnd += 1;
    if (key && runEnd - runStart > 1) {
      for (const col of cols) {
        sheet.mergeCells(runStart + 2, col, runEnd + 1, col);
        sheet.getCell(runStart + 2, col).alignment = {
          vertical: "middle",
          horizontal: moneyCols.has(col) ? "right" : "left",
        };
      }
    }
    runStart = runEnd;
  }
}
// END - ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
