// START - ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { mergeRuns, reportGroupKey, sortReportRows } from "./transaction-xlsx-merge.ts";
import type { TransactionExportRow } from "./types.ts";

function row(partial: Partial<TransactionExportRow>): TransactionExportRow {
  return {
    type: "SELL",
    code: "BAN-1",
    invoiceNo: "HD1",
    completedAt: "2026-12-24T03:00:00Z",
    sku: "",
    voucherCodes: "",
    voucherDiscountDong: 0,
    voucherFormLabel: "",
    voucherOrderMergeKey: null,
    ...partial,
  } as TransactionExportRow;
}

const CODE_COL = 20;
const FORM_COL = 21;
const DISCOUNT_COL = 22;

function layout(rows: TransactionExportRow[]) {
  const sorted = sortReportRows(rows);
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("t");
  sheet.addRow(["header"]);
  for (const r of sorted) {
    const values: Array<string | number | null> = new Array(DISCOUNT_COL).fill(null);
    values[0] = r.sku;
    values[CODE_COL - 1] = r.voucherCodes;
    values[FORM_COL - 1] = r.voucherFormLabel;
    values[DISCOUNT_COL - 1] = r.voucherDiscountDong > 0 ? r.voucherDiscountDong : null;
    sheet.addRow(values);
  }
  const money = new Set([DISCOUNT_COL]);
  let start = 0;
  while (start < sorted.length) {
    const key = reportGroupKey(sorted[start]);
    let end = start + 1;
    while (end < sorted.length && reportGroupKey(sorted[end]) === key) end += 1;
    mergeRuns(sheet, sorted, start, end, (r) => r.voucherCodes || null, [CODE_COL, FORM_COL], money);
    mergeRuns(sheet, sorted, start, end, (r) => r.voucherOrderMergeKey, [DISCOUNT_COL], money);
    start = end;
  }
  const merges = (sheet.model as { merges?: string[] }).merges ?? [];
  return { sorted, sheet, merges: [...merges].sort() };
}

describe("report xlsx voucher merge", () => {
  it("HD006196: Type 1 lines become adjacent and share one merged discount; Type 2 line stays separate", () => {
    const { sorted, sheet, merges } = layout([
      row({ sku: "TLKVTS002032", voucherCodes: "UUDAIDVTS-SP", voucherFormLabel: "Tổng hóa đơn (Trang sức)", voucherDiscountDong: 483234, voucherOrderMergeKey: "s1" }),
      row({ sku: "btmc-vrtl-1", voucherCodes: "GIOVANG", voucherFormLabel: "Đơn giá sản phẩm", voucherDiscountDong: 80000 }),
      row({ sku: "TLKVTS001159", voucherCodes: "UUDAIDVTS-SP", voucherFormLabel: "Tổng hóa đơn (Trang sức)", voucherDiscountDong: 0, voucherOrderMergeKey: "s1" }),
    ]);
    assert.deepEqual(sorted.map((r) => r.sku), ["btmc-vrtl-1", "TLKVTS002032", "TLKVTS001159"]);
    assert.deepEqual(merges, ["T3:T4", "U3:U4", "V3:V4"]);
    assert.equal(sheet.getCell(2, DISCOUNT_COL).value, 80000);
    assert.equal(sheet.getCell(3, DISCOUNT_COL).value, 483234);
  });

  it("HD006202: same Type 2 code merges code + form only, discount stays per line", () => {
    const { sheet, merges } = layout([
      row({ sku: "tlkv-nt-3", voucherCodes: "GIOVANG", voucherFormLabel: "Đơn giá sản phẩm", voucherDiscountDong: 90000 }),
      row({ sku: "tlkv-nt-1", voucherCodes: "GIOVANG", voucherFormLabel: "Đơn giá sản phẩm", voucherDiscountDong: 30000 }),
    ]);
    assert.deepEqual(merges, ["T2:T3", "U2:U3"]);
    assert.equal(sheet.getCell(2, DISCOUNT_COL).value, 90000);
    assert.equal(sheet.getCell(3, DISCOUNT_COL).value, 30000);
  });

  it("does not merge voucher cells across different documents or lines without voucher", () => {
    const { merges } = layout([
      row({ code: "BAN-1", invoiceNo: "HD1", sku: "A", voucherCodes: "X", voucherDiscountDong: 1000 }),
      row({ code: "BAN-1", invoiceNo: "HD1", sku: "B" }),
      row({ code: "BAN-2", invoiceNo: "HD2", sku: "C", voucherCodes: "X", voucherDiscountDong: 1000 }),
    ]);
    assert.deepEqual(merges, []);
  });
});
// END - ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
