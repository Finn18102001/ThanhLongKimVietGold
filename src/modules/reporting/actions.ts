"use server";

import ExcelJS from "exceljs";
import { canMutateAdminData } from "@/shared/auth/permissions"; // ECO0692_ANHNT - hide-cost-excel-non-admin - 24/12/2026
import { getPosSession } from "@/shared/auth/session"; // ECO0692_ANHNT - hide-cost-excel-non-admin - 24/12/2026
import { actionFail, actionOk, runAction, type ActionResult } from "@/shared/lib/action-result"; // ECO0692_ANHNT - P28 - 28/12/2026
import { limitExportRows } from "@/shared/lib/csv";
import { formatViDate, formatViDateTime, formatVnIsoDate } from "@/shared/lib/datetime";
import { METAL_CLASS_LABELS, parseMetalClass } from "@/shared/lib/metal-class";
import { paymentStatusLabel } from "@/modules/invoice/labels";
import { PAYMENT_LABEL } from "@/modules/invoice/types";
import {
  getPurchaseReportSnapshot as loadPurchaseReportSnapshot,
  getReportingSnapshot as loadReportingSnapshot,
  getStaffSalesReport as loadStaffSalesReport,
  getTransactionExport as loadTransactionExport,
} from "./query";
// START - ECO0692_ANHNT - P28 - 28/12/2026
import type {
  PurchaseReportFilters,
  PurchaseReportSnapshot,
  ReportingSnapshot,
  StaffSalesRow,
  TransactionExportRow,
} from "./types";
// END - ECO0692_ANHNT - P28 - 28/12/2026
import { fundAuditPersonLabel } from "@/modules/fund-cash/fund-audit-types";
import type { FundAuditTrail } from "@/modules/fund-cash/fund-audit-types";
import { loadFundAuditBySaleIds } from "@/modules/fund-cash/fund-audit-query";
import { createServerSupabase } from "@/shared/supabase/server";
import { mergeRuns, reportGroupKey, sortReportRows } from "./transaction-xlsx-merge"; // ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026

const REPORT_EXPORT_HEADERS = [
  "Loại",
  "Mã phiếu",
  "Số hóa đơn",
  "Khách hàng",
  "SĐT",
  "CCCD khách hàng",
  "Mã hàng",
  "Thương hiệu",
  "Tên sản phẩm",
  "Loại vàng/bạc",
  "Hàm lượng",
  "Hàm lượng thật",
  "Giá Vốn",
  "Đơn giá",
  "Số cái",
  "Số chỉ",
  "Công",
  "Phụ thu thêm",
  "Tổng tiền trước điều chỉnh",
  "Mã voucher",
  "Hình thức giảm", // ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
  "Giảm giá voucher",
  "Tổng tiền",
  "Đã thanh toán",
  "Còn phải thanh toán",
  "Ghi chú còn phải",
  "Trạng thái thanh toán",
  "Hình thức thanh toán",
  "Ngày hẹn trả tiền",
  "Ngày trả tiền",
  "Người bán",
  "Hoàn tất lúc",
  "Ghi chú",
  "Trạng thái trả vàng",
  "Ngày hẹn trả vàng",
  "Thời gian trả vàng",
  "Cơ sở",
  "Người lập YC",
  "TK đăng nhập quỹ tiền",
  "Sở hữu phiên quỹ tiền",
  "Xác nhận trả vàng",
] as const;

// START - ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
/** 1-based Excel columns merged per document (Mã phiếu, Số hóa đơn, Khách hàng, SĐT, Tổng tiền, Đã thanh toán, Trạng thái TT, Hình thức TT, Hoàn tất lúc). */
const REPORT_MERGE_COLS = [2, 3, 4, 5, 23, 24, 27, 28, 32, 37, 38, 39, 40, 41] as const;
const REPORT_VOUCHER_CODE_COL = 20;
const REPORT_VOUCHER_FORM_COL = 21;
const REPORT_VOUCHER_DISCOUNT_COL = 22;
const REPORT_NOTE_COL = 33;
const REPORT_MONEY_COLS = new Set([13, 14, 17, 18, 19, 22, 23, 24, 25]);
// END - ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
const MONEY_FMT = "#,##0";

const TYPE_LABEL: Record<TransactionExportRow["type"], string> = {
  SELL: "Bán",
  BUY: "Mua vào",
};

function reportPaymentStatusLabel(row: TransactionExportRow): string {
  if (row.isVoided) return paymentStatusLabel("VOIDED");
  return paymentStatusLabel(row.paymentStatus, row.type === "BUY" ? "BUY" : null);
}

function reportMetalClassLabel(row: TransactionExportRow): string {
  const parsed = parseMetalClass(row.metalClass);
  return parsed ? METAL_CLASS_LABELS[parsed] : "";
}

function totalBeforeAdjustmentDong(row: TransactionExportRow): number | null {
  if (row.referenceUnitPriceDong == null || !Number.isFinite(row.quantitySold)) return null;
  return Math.round(row.referenceUnitPriceDong * row.quantitySold);
}

// START - ECO0692_ANHNT - hide-cost-excel-non-admin - 24/12/2026
const REPORT_COST_COL = 13; // 1-based column for "Giá vốn"
// END - ECO0692_ANHNT - hide-cost-excel-non-admin - 24/12/2026

export async function exportTransactionsXlsx(
  from: string,
  to: string,
  mspQuery?: string | null,
  exportLimit = 0,
  allBranches = false,
): Promise<ActionResult<{ xlsxBase64: string; rowCount: number }>> {
  try {
    // START - ECO0692_ANHNT - hide-cost-excel-non-admin - 24/12/2026
    const session = await getPosSession();
    const includeCost = Boolean(session && canMutateAdminData(session.role));
    const adj = (col: number) => (!includeCost && col > REPORT_COST_COL ? col - 1 : col);
    const headers = includeCost
      ? [...REPORT_EXPORT_HEADERS]
      : REPORT_EXPORT_HEADERS.filter((_, i) => i !== REPORT_COST_COL - 1);
    const mergeCols = REPORT_MERGE_COLS.map(adj);
    const moneyCols = new Set(
      [...REPORT_MONEY_COLS].filter((c) => includeCost || c !== REPORT_COST_COL).map(adj),
    );
    const voucherCodeCol = adj(REPORT_VOUCHER_CODE_COL);
    const voucherFormCol = adj(REPORT_VOUCHER_FORM_COL);
    const voucherDiscountCol = adj(REPORT_VOUCHER_DISCOUNT_COL);
    const noteCol = adj(REPORT_NOTE_COL);
    // END - ECO0692_ANHNT - hide-cost-excel-non-admin - 24/12/2026
    const rows = await loadTransactionExport(from, to, mspQuery, allBranches);
    const selected = limitExportRows(sortReportRows(rows), exportLimit); // ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026

    const saleNos = [
      ...new Set(selected.filter((r) => r.type === "SELL").map((r) => r.code).filter(Boolean)),
    ];
    const auditBySaleNo = new Map<string, FundAuditTrail>();
    if (saleNos.length > 0) {
      const supabase = await createServerSupabase();
      const { data: sales, error: saleErr } = await supabase
        .from("pos_sales")
        .select("id, sale_no")
        .in("sale_no", saleNos.slice(0, 500));
      if (!saleErr && sales?.length) {
        const auditById = await loadFundAuditBySaleIds(sales.map((s) => String(s.id)));
        for (const s of sales) {
          const trail = auditById.get(String(s.id));
          if (trail) auditBySaleNo.set(String(s.sale_no), trail);
        }
      }
    }

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "TLKV POS";
    const sheet = workbook.addWorksheet("Giao dich", {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: headers.length }, // ECO0692_ANHNT - hide-cost-excel-non-admin - 24/12/2026
    };

    const headerRow = sheet.addRow(headers); // ECO0692_ANHNT - hide-cost-excel-non-admin - 24/12/2026
    headerRow.font = { bold: true };
    headerRow.alignment = { vertical: "middle", wrapText: true };

    for (const row of selected) {
      const rowValues = [
        TYPE_LABEL[row.type],
        row.code,
        row.invoiceNo ?? "",
        row.customerName,
        row.customerPhone ? String(row.customerPhone) : "",
        row.customerCccd ? String(row.customerCccd) : "",
        row.sku,
        row.brandName,
        row.productName,
        reportMetalClassLabel(row),
        row.purity,
        row.realPurity,
        row.costUnitPriceDong ?? null,
        row.unitPriceDong,
        row.quantitySold,
        Number(row.weightChiSold.toFixed(4)),
        row.laborFinalDong,
        row.extraChargesDong,
        totalBeforeAdjustmentDong(row),
        row.voucherCodes,
        row.voucherFormLabel, // ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
        row.voucherDiscountDong > 0 ? row.voucherDiscountDong : null,
        row.totalDong,
        row.paidDong,
        row.remainingDong,
        row.remainingDong < 0
          ? `Thừa ${Math.abs(row.remainingDong)}`
          : row.remainingDong > 0
            ? "Còn thiếu"
            : "Đủ",
        reportPaymentStatusLabel(row),
        row.paymentMethod ? (PAYMENT_LABEL[row.paymentMethod] ?? row.paymentMethod) : "",
        row.dueDate ? formatViDate(String(row.dueDate).slice(0, 10)) : "",
        row.lastPaidAt ? formatViDateTime(row.lastPaidAt) : "",
        row.actorEmail,
        formatViDateTime(row.completedAt),
        row.note,
        row.goldReturnStatus,
        row.goldReturnDueAt ? formatViDate(formatVnIsoDate(row.goldReturnDueAt)) : "",
        row.goldReturnedAt ? formatViDateTime(row.goldReturnedAt) : "",
        row.branchName,
        row.type === "SELL"
          ? fundAuditPersonLabel(
              auditBySaleNo.get(row.code)?.ycRequestedByName,
              auditBySaleNo.get(row.code)?.ycRequestedBy,
            )
          : "",
        row.type === "SELL"
          ? (auditBySaleNo.get(row.code)?.cashFundLoginEmail ??
            auditBySaleNo.get(row.code)?.ycConfirmedBy ??
            "")
          : "",
        row.type === "SELL"
          ? fundAuditPersonLabel(
              auditBySaleNo.get(row.code)?.cashFundSessionOwnerName,
              auditBySaleNo.get(row.code)?.cashFundSessionOwner,
            )
          : "",
        row.type === "SELL"
          ? fundAuditPersonLabel(
              auditBySaleNo.get(row.code)?.goldReturnByName,
              auditBySaleNo.get(row.code)?.goldReturnBy,
            )
          : "",
      ];
      // START - ECO0692_ANHNT - hide-cost-excel-non-admin - 24/12/2026
      const excelRow = sheet.addRow(
        includeCost ? rowValues : rowValues.filter((_, i) => i !== REPORT_COST_COL - 1),
      );
      // END - ECO0692_ANHNT - hide-cost-excel-non-admin - 24/12/2026
      excelRow.eachCell({ includeEmpty: true }, (cell: ExcelJS.Cell, colNumber: number) => {
        if (moneyCols.has(colNumber) && typeof cell.value === "number") { // ECO0692_ANHNT - hide-cost-excel-non-admin - 24/12/2026
          cell.numFmt = MONEY_FMT;
        }
        if (colNumber === 5 || colNumber === 6) {
          cell.numFmt = "@";
        }
      });
    }

    let groupStart = 0;
    while (groupStart < selected.length) {
      const key = reportGroupKey(selected[groupStart]);
      let groupEnd = groupStart + 1;
      while (groupEnd < selected.length && reportGroupKey(selected[groupEnd]) === key) {
        groupEnd += 1;
      }
      // START - ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
      mergeRuns(sheet, selected, groupStart, groupEnd, () => key, mergeCols, moneyCols); // ECO0692_ANHNT - hide-cost-excel-non-admin - 24/12/2026
      mergeRuns(sheet, selected, groupStart, groupEnd, (row) => row.voucherCodes || null, [
        voucherCodeCol,
        voucherFormCol,
      ], moneyCols); // ECO0692_ANHNT - hide-cost-excel-non-admin - 24/12/2026
      mergeRuns(sheet, selected, groupStart, groupEnd, (row) => row.voucherOrderMergeKey, [
        voucherDiscountCol,
      ], moneyCols); // ECO0692_ANHNT - hide-cost-excel-non-admin - 24/12/2026
      // END - ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
      groupStart = groupEnd;
    }

    sheet.columns.forEach((col: Partial<ExcelJS.Column>, idx: number) => {
      col.width = idx === 8 || idx === noteCol - 1 ? 28 : 14; // ECO0692_ANHNT - hide-cost-excel-non-admin - 24/12/2026
    });

    const raw = await workbook.xlsx.writeBuffer();
    const buffer = Buffer.isBuffer(raw) ? raw : Buffer.from(raw as ArrayBuffer);
    return actionOk({
      xlsxBase64: buffer.toString("base64"),
      rowCount: selected.length,
    });
  } catch (err) {
    return actionFail(
      err instanceof Error ? err.message : "Không xuất được Excel giao dịch",
    );
  }
}

export async function fetchPurchaseReport(filters: PurchaseReportFilters) {
  return loadPurchaseReportSnapshot(filters);
}

const TOP_PRODUCT_HEADERS = [
  "Mã hàng",
  "Sản phẩm",
  "SL bán",
  "Số chỉ",
  "Doanh thu",
] as const;

/** P29: Excel tổng SP đã bán theo filter ngày báo cáo. */
export async function exportTopSoldProductsXlsx(
  from: string,
  to: string,
  allBranches = false,
): Promise<ActionResult<{ xlsxBase64: string; rowCount: number }>> {
  try {
    const snapshot = await loadReportingSnapshot(from, to, allBranches);
    const rows = snapshot.topProducts;
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "TLKV POS";
    const sheet = workbook.addWorksheet("Top SP ban", {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    const headerRow = sheet.addRow([...TOP_PRODUCT_HEADERS]);
    headerRow.font = { bold: true };
    for (const row of rows) {
      sheet.addRow([
        row.sku,
        row.name,
        row.quantitySold,
        Number(row.weightChiSold.toFixed(4)),
        row.revenueDong,
      ]);
    }
    sheet.columns.forEach((col, idx) => {
      col.width = idx === 1 ? 36 : 14;
    });
  // Money col
    sheet.getColumn(5).numFmt = "#,##0";
    const raw = await workbook.xlsx.writeBuffer();
    const buffer = Buffer.isBuffer(raw) ? raw : Buffer.from(raw as ArrayBuffer);
    return actionOk({
      xlsxBase64: buffer.toString("base64"),
      rowCount: rows.length,
    });
  } catch (err) {
    return actionFail(
      err instanceof Error ? err.message : "Không xuất được Excel sản phẩm đã bán",
    );
  }
}

// START - ECO0692_ANHNT - P28 - 28/12/2026
/**
 * One action for the report screen: Server Actions run one at a time per client, so the
 * former client-side Promise.all of 4 actions ran back to back. Parts run in parallel here.
 */
export async function fetchReportingBundle(input: {
  from: string;
  to: string;
  allBranches: boolean;
  mspQuery: string | null;
  includeSnapshot: boolean;
  purchase: PurchaseReportFilters | null;
}): Promise<
  ActionResult<{
    snapshot: ReportingSnapshot | null;
    staff: StaffSalesRow[];
    purchase: PurchaseReportSnapshot | null;
    transactions: TransactionExportRow[];
  }>
> {
  const { from, to, allBranches } = input;
  return runAction(async () => {
    const [snapshot, staff, purchase, transactions] = await Promise.all([
      input.includeSnapshot ? loadReportingSnapshot(from, to, allBranches) : null,
      loadStaffSalesReport(from, to, allBranches),
      input.purchase ? loadPurchaseReportSnapshot(input.purchase) : null,
      loadTransactionExport(from, to, input.mspQuery, allBranches),
    ]);
    return { snapshot, staff, purchase, transactions };
  }, "Không tải được báo cáo.");
}
// END - ECO0692_ANHNT - P28 - 28/12/2026
