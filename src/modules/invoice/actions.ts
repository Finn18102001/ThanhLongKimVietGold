"use server";

import { revalidatePath } from "next/cache";
import ExcelJS from "exceljs";
import { canAdminRead, canMutateAdminData } from "@/shared/auth/permissions"; // ECO0692_ANHNT - hide-cost-excel-non-admin - 24/12/2026 // ECO0692_ANHNT - P26 - 28/12/2026
import { getPosSession } from "@/shared/auth/session"; // ECO0692_ANHNT - hide-cost-excel-non-admin - 24/12/2026
import {
  actionFail,
  actionFailFromSupabase,
  actionOk,
  formatActionError,
  runAction,
  type ActionResult,
} from "@/shared/lib/action-result";
import { formatViDate, formatViDateTime } from "@/shared/lib/datetime";
import { createServerSupabase } from "@/shared/supabase/server";
import { fundAuditPersonLabel } from "@/modules/fund-cash/fund-audit-types";
import type { FundAuditTrail } from "@/modules/fund-cash/fund-audit-types";
import { loadFundAuditBySaleIds } from "@/modules/fund-cash/fund-audit-query";
import { isEmployeeFundEnabled } from "@/modules/settings/query"; // Cursor - invoice-collect-wait-yc-confirm - 26/12/2026
import { confirmSaleGoldDelivery } from "@/modules/fund-gold/awaitingGoldActions";
import {
  documentTypeLabel,
  paymentLabel,
  paymentStatusLabel,
} from "./labels";
import {
  assertCanMutateInvoice,
  assertCanMutateSale,
  exportDocuments,
  getInvoiceByNo,
  listDocuments,
  listInvoices,
  listSalePayments,
} from "./query";
import type {
  InvoiceDetail,
  InvoiceListFilter,
  InvoiceListPage,
  SalePaymentRecord,
} from "./types";
import type { StockReceiptDetail } from "./types-receipt";
import { listVoucherSummariesByInvoiceNos } from "@/modules/voucher/query";
import { canCashFundPrintInvoice } from "./access"; // ECO0692_ANHNT - P26 - 28/12/2026

// START - ECO0692_ANHNT - P26 - 28/12/2026
export async function checkCashFundInvoicePrint(
  invoiceNo: string,
): Promise<ActionResult<{ invoiceNo: string }>> {
  try {
    const no = String(invoiceNo ?? "").trim();
    if (!no) return actionFail("Thiếu mã hóa đơn.");
    const session = await getPosSession();
    if (session && canAdminRead(session.role)) return actionOk({ invoiceNo: no });
    if (!(await canCashFundPrintInvoice(no))) {
      return actionFail(`Hóa đơn ${no} chưa thanh toán đủ hoặc chưa có YC thu đã xác nhận.`);
    }
    return actionOk({ invoiceNo: no });
  } catch (err) {
    return actionFail(formatActionError(err, "Không kiểm tra được quyền in hóa đơn."));
  }
}
// END - ECO0692_ANHNT - P26 - 28/12/2026

function asNumber(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value !== "") return Number(value);
  return 0;
}

function mapStockReceipt(raw: Record<string, unknown>): StockReceiptDetail {
  const items = (raw.items as Array<Record<string, unknown>> | null) ?? [];
  const payments = (raw.payments as Array<Record<string, unknown>> | null) ?? [];
  return {
    id: String(raw.id),
    receiptNo: String(raw.receiptNo ?? ""),
    status: String(raw.status ?? ""),
    documentStatus: (raw.documentStatus as StockReceiptDetail["documentStatus"]) ?? "COMPLETED",
    goodsStatus: (raw.goodsStatus as StockReceiptDetail["goodsStatus"]) ?? "RECEIVED",
    supplierId: raw.supplierId == null ? null : String(raw.supplierId),
    supplierName: String(raw.supplierName ?? ""),
    reason: String(raw.reason ?? ""),
    note: (raw.note as string | null) ?? null,
    totalDong: asNumber(raw.totalDong),
    paidDong: asNumber(raw.paidDong),
    remainingDong: asNumber(raw.remainingDong),
    paymentStatus: (raw.paymentStatus as StockReceiptDetail["paymentStatus"]) ?? "UNPAID",
    paymentMethod: String(raw.paymentMethod ?? "CASH"),
    expectedReceiveAt: (raw.expectedReceiveAt as string | null) ?? null,
    actorEmail: String(raw.actorEmail ?? ""),
    receivedAt: (raw.receivedAt as string | null) ?? null,
    completedAt: (raw.completedAt as string | null) ?? null,
    stockAppliedAt: (raw.stockAppliedAt as string | null) ?? null,
    createdAt: String(raw.createdAt ?? ""),
    voidedAt: (raw.voidedAt as string | null) ?? (raw.voided_at as string | null) ?? null,
    voidedBy: (raw.voidedBy as string | null) ?? (raw.voided_by as string | null) ?? null,
    voidReason: (raw.voidReason as string | null) ?? (raw.void_reason as string | null) ?? null,
    items: items.map((row) => ({
      id: String(row.id),
      skuId: String(row.skuId),
      sku: String(row.sku ?? ""),
      name: String(row.name ?? ""),
      brandName: (row.brandName as string | null) ?? null,
      expectedQty: asNumber(row.expectedQty),
      receivedQty: asNumber(row.receivedQty),
      costPriceDong: asNumber(row.costPriceDong),
      costAmountDong: asNumber(row.costAmountDong),
      weightChi: row.weightChi == null ? null : Number(row.weightChi),
      unitCostDongPerChi: row.unitCostDongPerChi == null ? null : asNumber(row.unitCostDongPerChi),
      skuWeightChi: row.skuWeightChi == null ? null : Number(row.skuWeightChi),
    })),
    payments: payments.map((row) => ({
      id: String(row.id),
      amountDong: asNumber(row.amountDong),
      paymentMethod: String(row.paymentMethod ?? "CASH"),
      paidAt: String(row.paidAt ?? ""),
      actorEmail: String(row.actorEmail ?? ""),
      note: (row.note as string | null) ?? null,
    })),
  };
}

export async function fetchStockReceiptDetail(
  receiptId: string,
): Promise<ActionResult<StockReceiptDetail>> {
  return runAction(async () => {
    const session = await getPosSession();
    if (!session || !canAdminRead(session.role)) {
      throw new Error("Không có quyền xem phiếu nhập.");
    }
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_get_purchase_receipt", {
      p_receipt_id: receiptId,
    });
    if (error) throw new Error(error.message);
    const mapped = mapStockReceipt((data ?? {}) as Record<string, unknown>);
    if (mapped.voidReason != null || mapped.voidedAt != null) return mapped;
    const { data: voidMeta } = await supabase
      .from("pos_purchase_receipts")
      .select("void_reason, voided_at, voided_by")
      .eq("id", receiptId)
      .maybeSingle();
    if (!voidMeta) return mapped;
    return {
      ...mapped,
      voidReason: (voidMeta.void_reason as string | null) ?? null,
      voidedAt: (voidMeta.voided_at as string | null) ?? null,
      voidedBy: (voidMeta.voided_by as string | null) ?? null,
    };
  }, "Không tải được phiếu nhập.");
}

export async function collectStockReceiptPayment(input: {
  receiptId: string;
  amountDong: number;
  paymentMethod: "CASH" | "TRANSFER" | "CARD";
  note?: string;
  idempotencyKey?: string;
}): Promise<ActionResult<{ paidDong: number; remainingDong: number; paymentStatus: string }>> {
  if (!Number.isInteger(input.amountDong) || input.amountDong <= 0) {
    return actionFail("Số tiền phải là số nguyên VND > 0");
  }
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_collect_purchase_payment", {
      p_receipt_id: input.receiptId,
      p_amount_dong: input.amountDong,
      p_payment_method: input.paymentMethod,
      p_note: input.note || null,
      p_idempotency_key: input.idempotencyKey || crypto.randomUUID(),
    });
    if (error) throw new Error(error.message);
    revalidatePath("/invoices");
    revalidatePath("/inventory");
    revalidatePath("/cashflow");
    revalidatePath("/suppliers");
    const payload = data as Record<string, unknown>;
    return {
      paidDong: asNumber(payload.paidDong),
      remainingDong: asNumber(payload.remainingDong),
      paymentStatus: String(payload.paymentStatus ?? ""),
    };
  }, "Thu tiền phiếu nhập thất bại.");
}

export async function receiveOrderedStockReceipt(input: {
  receiptId: string;
  idempotencyKey?: string;
}): Promise<ActionResult<{ goodsStatus: string }>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_receive_ordered_purchase", {
      p_receipt_id: input.receiptId,
      p_idempotency_key: input.idempotencyKey || crypto.randomUUID(),
    });
    if (error) throw new Error(error.message);
    revalidatePath("/invoices");
    revalidatePath("/inventory");
    revalidatePath("/pos");
    const payload = data as Record<string, unknown>;
    return { goodsStatus: String(payload.goodsStatus ?? "RECEIVED") };
  }, "Nhận hàng phiếu nhập thất bại.");
}

export async function reverseStockReceipt(input: {
  receiptId: string;
  reason: string;
  idempotencyKey?: string;
}): Promise<
  ActionResult<{
    ok: boolean;
    receiptNo: string;
    documentStatus: string;
    goodsStatus: string;
  }>
> {
  const reason = input.reason.trim();
  if (reason.length < 3) {
    return actionFail("Phải nhập lý do đảo phiếu nhập (tối thiểu 3 ký tự).");
  }
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_void_purchase_receipt", {
      p_receipt_id: input.receiptId,
      p_reason: reason,
      p_idempotency_key: input.idempotencyKey || crypto.randomUUID(),
    });
    if (error) throw new Error(error.message);
    revalidatePath("/invoices");
    revalidatePath("/inventory");
    revalidatePath("/cashflow");
    revalidatePath("/suppliers");
    revalidatePath("/pos");
    const payload = data as Record<string, unknown>;
    return {
      ok: Boolean(payload.ok),
      receiptNo: String(payload.receiptNo ?? ""),
      documentStatus: String(payload.documentStatus ?? "CANCELLED"),
      goodsStatus: String(payload.goodsStatus ?? "CANCELLED"),
    };
  }, "Đảo phiếu nhập thất bại.");
}

export async function searchInvoices(filter: InvoiceListFilter): Promise<InvoiceListPage> {
  // goldDelivery / fulfillment / transactionType still use direct sale query;
  // payment method + account kind are applied there via pos_sale_payments.
  // START - Cursor - invoice-filter-tt - 13/12/2026
  // When goldDelivery is set, listInvoices must parse comma multi-TT (same as RPC).
  // END - Cursor - invoice-filter-tt - 13/12/2026
  if (filter.transactionType || filter.fulfillment || filter.goldDelivery) {
    return listInvoices({
      ...filter,
      documentType: filter.goldDelivery ? "SALE_TO_CUSTOMER" : filter.documentType,
    });
  }
  return listDocuments(filter);
}

export type ExportInvoiceTiming = {
  /** Wall time for RPC/query phase (ms). */
  queryMs: number;
  /** Wall time to build file (ms) — CSV legacy name kept for UI stats. */
  csvMs: number;
  /** queryMs + csvMs. */
  serverTotalMs: number;
  /** RPC round-trips used. */
  rpcCalls: number;
  /** Chunk size; 0 = single RPC for full target. */
  chunkSize: number;
  mode: "chunked" | "single";
};

// START - ECO0692_ANHNT - invoice-export-xlsx-p1 - 14/12/2026
export type ExportInvoiceXlsxData = {
  /** Base64 of .xlsx bytes (no data-URL prefix). */
  xlsxBase64: string;
  total: number;
  exportedDocuments: number;
  lineCount: number;
  /** Byte length of xlsx binary. */
  fileBytes: number;
  timing: ExportInvoiceTiming;
};

/** @deprecated Alias for Phase-1 XLSX payload (UI stats still say csvMs). */
export type ExportInvoiceCsvData = ExportInvoiceXlsxData & {
  /** Present only for older callers; prefer xlsxBase64. */
  csvText?: string;
  csvBytes?: number;
};

export type BenchmarkInvoiceExportData = {
  targetDocs: number;
  before: Omit<ExportInvoiceXlsxData, "xlsxBase64">;
  after: Omit<ExportInvoiceXlsxData, "xlsxBase64">;
};
// END - ECO0692_ANHNT - invoice-export-xlsx-p1 - 14/12/2026

type ExportRow = Awaited<ReturnType<typeof exportDocuments>>["items"][number];

/** Legacy slow path — kept for before/after benchmark. */
const BENCH_CHUNK_BEFORE = 100;

function resolveTargetDocs(filter: InvoiceListFilter): number {
  if (filter.limit == null || filter.limit <= 0) return 5000;
  return Math.min(Math.max(filter.limit, 1), 5000);
}

async function fetchExportRows(
  filter: InvoiceListFilter,
  opts: { chunkSize: number | null },
): Promise<{
  items: ExportRow[];
  total: number;
  exportedDocuments: number;
  queryMs: number;
  rpcCalls: number;
  chunkSize: number;
  mode: "chunked" | "single";
}> {
  const targetDocs = resolveTargetDocs(filter);
  const t0 = performance.now();
  const merged: ExportRow[] = [];
  let total = 0;
  let exportedDocuments = 0;
  let rpcCalls = 0;

  if (opts.chunkSize == null || opts.chunkSize <= 0) {
    const page = await exportDocuments({
      ...filter,
      limit: targetDocs,
      offset: 0,
      skipExportEnrichment: true,
    });
    rpcCalls = 1;
    return {
      items: page.items,
      total: page.total,
      exportedDocuments: page.exportedDocuments ?? 0,
      queryMs: Math.round(performance.now() - t0),
      rpcCalls,
      chunkSize: 0,
      mode: "single",
    };
  }

  const chunkSize = opts.chunkSize;
  for (let offset = 0; offset < targetDocs; offset += chunkSize) {
    const take = Math.min(chunkSize, targetDocs - offset);
    const page = await exportDocuments({
      ...filter,
      limit: take,
      offset,
      skipExportEnrichment: true,
    });
    rpcCalls += 1;
    total = page.total;
    const docsThisPage = page.exportedDocuments ?? 0;
    exportedDocuments += docsThisPage;
    merged.push(...page.items);
    if (docsThisPage < take) break;
  }

  return {
    items: merged,
    total,
    exportedDocuments,
    queryMs: Math.round(performance.now() - t0),
    rpcCalls,
    chunkSize,
    mode: "chunked",
  };
}

// START - ECO0692_ANHNT - invoice-export-xlsx-p1 - 14/12/2026
// START - ECO0692_ANHNT - invoice-excel-cost-preadj - 14/12/2026
const EXPORT_HEADERS = [
  "Loại",
  "Số chứng từ",
  "Đối tác",
  "SĐT",
  "Tên sản phẩm",
  "Thương hiệu",
  "Hàm lượng",
  "Giá Vốn",
  "Đơn giá",
  "Số lượng",
  "Số chỉ",
  "Tổng tiền trước điều chỉnh",
  "Mã voucher",
  "Hình thức giảm", // ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
  "Giảm giá voucher",
  "Tổng",
  "Đã trả",
  "Còn lại",
  "Trạng thái TT",
  "Hình thức",
  "Tài khoản TT",
  "Thời gian",
  "Trạng thái trả vàng",
  "Ngày hẹn trả vàng",
  "Ngày xuất vàng",
  "Thu lần 1 (đặt cọc)",
  "Thu lần 2 (còn lại)",
  "Tham chiếu",
  "Ngày hẹn trả tiền",
  "Ngày trả tiền",
  "Ghi chú",
  "Nhân viên thực hiện", // Cursor - invoice-staff-display - 24/12/2026
  "Sở hữu phiên quỹ tiền",
  "Xác nhận trả vàng",
  "Cơ sở",
] as const;

// START - ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
/** 1-based Excel columns merged per document (Số chứng từ, Đối tác, SĐT, Mã voucher, Hình thức giảm, Giảm giá voucher, Tổng, Đã trả, Trạng thái TT, Hình thức, Thời gian, Nhân viên thực hiện). */
const MERGE_COLS = [2, 3, 4, 13, 14, 15, 16, 17, 19, 20, 22, 32, 33, 34, 35] as const;
const MONEY_COLS = new Set([8, 9, 12, 15, 16, 17, 18, 26, 27]);
// END - ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
const MONEY_FMT = "#,##0";
// END - ECO0692_ANHNT - invoice-excel-cost-preadj - 14/12/2026

function documentGroupKey(row: ExportRow): string {
  return `${row.documentType}|${row.invoiceNo}|${row.id}`;
}

/** reference × qty; null nếu thiếu một trong hai (không nhân Số chỉ). */
function totalBeforeAdjustmentDong(row: ExportRow): number | null {
  if (row.referenceUnitPriceDong == null || row.quantity == null) return null;
  return Math.round(row.referenceUnitPriceDong * row.quantity); // ECO0692_ANHNT - invoice-excel-cost-preadj - 14/12/2026
}

// START - Cursor - invoice-excel-so-chi - 22/12/2026
/** Same as Báo cáo export: Số chỉ = số lượng × trọng lượng / chiếc. */
function exportTotalChi(row: ExportRow): number | null {
  if (row.weightChi == null) return null;
  const qty = row.quantity ?? 1;
  return Number((qty * row.weightChi).toFixed(4));
}
// END - Cursor - invoice-excel-so-chi - 22/12/2026

// START - ECO0692_ANHNT - hide-cost-excel-non-admin - 24/12/2026
const INVOICE_COST_COL = 8; // 1-based column for "Giá Vốn"
// END - ECO0692_ANHNT - hide-cost-excel-non-admin - 24/12/2026

async function buildInvoiceXlsxBuffer(
  items: ExportRow[],
): Promise<{ buffer: Buffer; buildMs: number }> {
  const t0 = performance.now();
  // START - ECO0692_ANHNT - hide-cost-excel-non-admin - 24/12/2026
  const session = await getPosSession();
  const includeCost = Boolean(session && canMutateAdminData(session.role));
  const adj = (col: number) => (!includeCost && col > INVOICE_COST_COL ? col - 1 : col);
  const headers = includeCost
    ? [...EXPORT_HEADERS]
    : EXPORT_HEADERS.filter((_, i) => i !== INVOICE_COST_COL - 1);
  const mergeCols = MERGE_COLS.map(adj);
  const moneyCols = new Set(
    [...MONEY_COLS].filter((c) => includeCost || c !== INVOICE_COST_COL).map(adj),
  );
  // END - ECO0692_ANHNT - hide-cost-excel-non-admin - 24/12/2026
  const voucherByInvoiceNo = await listVoucherSummariesByInvoiceNos(
    items.filter((row) => row.documentType === "SALE_TO_CUSTOMER").map((row) => row.invoiceNo),
  );
  const saleNos = [
    ...new Set(
      items
        .filter((row) => row.documentType === "SALE_TO_CUSTOMER")
        .map((row) => row.saleNo)
        .filter(Boolean),
    ),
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
  const sheet = workbook.addWorksheet("Chung tu", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: headers.length }, // ECO0692_ANHNT - hide-cost-excel-non-admin - 24/12/2026
  };

  const headerRow = sheet.addRow(headers); // ECO0692_ANHNT - hide-cost-excel-non-admin - 24/12/2026
  headerRow.font = { bold: true };
  headerRow.alignment = { vertical: "middle", wrapText: true };

  for (const row of items) {
    const paymentStatusText =
      row.status === "VOIDED" || row.saleStatus === "VOIDED" || row.isVoided
        ? "Đã hủy hóa đơn"
        : paymentStatusLabel(row.paymentStatus, row.documentType); // Cursor - tt-label-thu-chi - 22/12/2026
    const voucher =
      row.documentType === "SALE_TO_CUSTOMER" ? voucherByInvoiceNo.get(row.invoiceNo) : undefined;
    const fundAudit =
      row.documentType === "SALE_TO_CUSTOMER" ? auditBySaleNo.get(row.saleNo) : undefined;
    // START - ECO0692_ANHNT - invoice-excel-cost-preadj - 14/12/2026
    const rowValues = [
      documentTypeLabel(row.documentType),
      row.invoiceNo,
      row.customerName,
      row.customerPhone ? String(row.customerPhone) : "",
      row.productName,
      row.brandName,
      row.purity,
      row.costUnitPriceDong,
      row.unitPriceDong,
      row.quantity,
      exportTotalChi(row), // Cursor - invoice-excel-so-chi - 22/12/2026
      totalBeforeAdjustmentDong(row),
      voucher?.codes ?? "",
      voucher?.formLabels ?? "", // ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
      voucher ? voucher.discountDong : null,
      row.totalDong,
      row.paidDong,
      row.remainingDong,
      paymentStatusText,
      paymentLabel(row.paymentMethod),
      row.transferAccountTt ?? "",
      formatViDateTime(row.issuedAt),
      row.goldReturnStatus,
      row.pickupDueAt ? formatViDateTime(row.pickupDueAt) : "",
      row.goldDeliveredAt ? formatViDateTime(row.goldDeliveredAt) : "",
      row.firstPaidDong,
      row.secondPaidDong,
      row.saleNo,
      row.dueDate ? formatViDate(String(row.dueDate).slice(0, 10)) : "",
      row.lastPaidAt ? formatViDateTime(row.lastPaidAt) : "",
      row.note,
      row.operatorName ?? "", // Cursor - invoice-staff-display - 24/12/2026
      fundAudit
        ? fundAuditPersonLabel(
            fundAudit.cashFundSessionOwnerName,
            fundAudit.cashFundSessionOwner,
          )
        : "",
      fundAudit
        ? fundAuditPersonLabel(fundAudit.goldReturnByName, fundAudit.goldReturnBy)
        : "",
      row.branchName ?? "",
    ];
    // START - ECO0692_ANHNT - hide-cost-excel-non-admin - 24/12/2026
    const excelRow = sheet.addRow(
      includeCost ? rowValues : rowValues.filter((_, i) => i !== INVOICE_COST_COL - 1),
    );
    // END - ECO0692_ANHNT - hide-cost-excel-non-admin - 24/12/2026
    // END - ECO0692_ANHNT - invoice-excel-cost-preadj - 14/12/2026
    excelRow.eachCell({ includeEmpty: true }, (cell: ExcelJS.Cell, colNumber: number) => {
      if (moneyCols.has(colNumber) && typeof cell.value === "number") { // ECO0692_ANHNT - hide-cost-excel-non-admin - 24/12/2026
        cell.numFmt = MONEY_FMT;
      }
      if (colNumber === 4) {
        cell.numFmt = "@";
      }
    });
  }

  // Merge document-level columns for consecutive lines of the same document.
  let groupStart = 0;
  while (groupStart < items.length) {
    const key = documentGroupKey(items[groupStart]);
    let groupEnd = groupStart + 1;
    while (groupEnd < items.length && documentGroupKey(items[groupEnd]) === key) {
      groupEnd += 1;
    }
    if (groupEnd - groupStart > 1) {
      const excelStart = groupStart + 2; // header = row 1
      const excelEnd = groupEnd + 1;
      for (const col of mergeCols) { // ECO0692_ANHNT - hide-cost-excel-non-admin - 24/12/2026
        sheet.mergeCells(excelStart, col, excelEnd, col);
        sheet.getCell(excelStart, col).alignment = {
          vertical: "middle",
          horizontal: moneyCols.has(col) ? "right" : "left", // ECO0692_ANHNT - hide-cost-excel-non-admin - 24/12/2026
        };
      }
    }
    groupStart = groupEnd;
  }

  sheet.columns.forEach((col: Partial<ExcelJS.Column>, idx: number) => {
    col.width = idx === 4 || idx === 30 ? 28 : idx === 31 ? 22 : 14; // ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
  });

  const raw = await workbook.xlsx.writeBuffer();
  const buffer = Buffer.isBuffer(raw) ? raw : Buffer.from(raw as ArrayBuffer);
  return { buffer, buildMs: Math.round(performance.now() - t0) };
}

function toExportResult(
  fetched: Awaited<ReturnType<typeof fetchExportRows>>,
  built: { buffer: Buffer; buildMs: number },
): ExportInvoiceXlsxData {
  const serverTotalMs = fetched.queryMs + built.buildMs;
  return {
    xlsxBase64: built.buffer.toString("base64"),
    total: fetched.total,
    exportedDocuments: fetched.exportedDocuments,
    lineCount: fetched.items.length,
    fileBytes: built.buffer.byteLength,
    timing: {
      queryMs: fetched.queryMs,
      csvMs: built.buildMs,
      serverTotalMs,
      rpcCalls: fetched.rpcCalls,
      chunkSize: fetched.chunkSize,
      mode: fetched.mode,
    },
  };
}

/** Production export: 1 RPC (single) + timed XLSX build (Phase 1). */
export async function exportInvoiceCsv(
  filter: InvoiceListFilter,
): Promise<ActionResult<ExportInvoiceXlsxData>> {
  return runAction(async () => {
    const fetched = await fetchExportRows(filter, { chunkSize: null });
    const built = await buildInvoiceXlsxBuffer(fetched.items);
    return toExportResult(fetched, built);
  }, "Không xuất được Excel. Thu hẹp bộ lọc hoặc thử giới hạn nhỏ hơn.");
}

/**
 * Đo trước/sau trên cùng bộ lọc:
 * - before: chunk 100 tuần tự (logic cũ)
 * - after: 1 RPC single (logic mới)
 * Không trả file đầy đủ (tránh payload khổng lồ ×2).
 */
export async function benchmarkInvoiceExport(
  filter: InvoiceListFilter,
): Promise<ActionResult<BenchmarkInvoiceExportData>> {
  return runAction(async () => {
    const targetDocs = resolveTargetDocs(filter);

    const beforeFetched = await fetchExportRows(filter, {
      chunkSize: BENCH_CHUNK_BEFORE,
    });
    const beforeBuilt = await buildInvoiceXlsxBuffer(beforeFetched.items);
    const beforeFull = toExportResult(beforeFetched, beforeBuilt);

    const afterFetched = await fetchExportRows(filter, { chunkSize: null });
    const afterBuilt = await buildInvoiceXlsxBuffer(afterFetched.items);
    const afterFull = toExportResult(afterFetched, afterBuilt);

    const strip = (full: ExportInvoiceXlsxData): Omit<ExportInvoiceXlsxData, "xlsxBase64"> => {
      const { xlsxBase64: _omit, ...rest } = full;
      return rest;
    };

    return {
      targetDocs,
      before: strip(beforeFull),
      after: strip(afterFull),
    };
  }, "Không đo được tốc độ xuất Excel.");
}
// END - ECO0692_ANHNT - invoice-export-xlsx-p1 - 14/12/2026

export async function fetchInvoiceDetail(invoiceNo: string): Promise<ActionResult<InvoiceDetail>> {
  return runAction(async () => {
    const invoice = await getInvoiceByNo(invoiceNo);
    if (!invoice) throw new Error(`Không tìm thấy hóa đơn ${invoiceNo}.`);
    return invoice;
  }, `Không tải được hóa đơn ${invoiceNo}.`);
}

export async function fetchSalePayments(saleId: string): Promise<SalePaymentRecord[]> {
  return listSalePayments(saleId);
}

export type CollectSalePaymentData = {
  paidDong: number;
  remainingDong: number;
  paymentStatus: string;
  dueDate: string | null;
};

export async function collectSalePayment(input: {
  saleId: string;
  amountDong: number;
  paymentMethod: "CASH" | "TRANSFER" | "CARD";
  note?: string;
  dueDate?: string | null;
  idempotencyKey?: string;
  receivedByStaffId?: string | null;
  receiveAccountKind?: "COMPANY" | "PERSONAL" | null;
  receiveAccountNote?: string | null;
}): Promise<ActionResult<CollectSalePaymentData>> {
  if (!Number.isInteger(input.amountDong) || input.amountDong <= 0) {
    return actionFail("Số tiền thu phải là số nguyên VND > 0");
  }
  // START - Cursor - invoice-collect-wait-yc-confirm - 26/12/2026
  if (await isEmployeeFundEnabled()) {
    return actionFail("Khi bật quỹ nhân viên, tiền hóa đơn chỉ được ghi nhận sau khi Quỹ tiền xác nhận YC-THU.");
  }
  // END - Cursor - invoice-collect-wait-yc-confirm - 26/12/2026
  return runAction(async () => {
    await assertCanMutateSale(input.saleId);
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_collect_sale_payment", {
      p_sale_id: input.saleId,
      p_amount_dong: input.amountDong,
      p_payment_method: input.paymentMethod,
      p_note: input.note || null,
      p_idempotency_key: input.idempotencyKey || crypto.randomUUID(),
      p_due_date: input.dueDate || null,
      p_operator_staff_id: input.receivedByStaffId || null,
      p_receive_account_kind: input.receiveAccountKind || null,
      p_receive_account_note: input.receiveAccountNote || null,
    });
    if (error) throw new Error(error.message);
    revalidatePath("/invoices");
    revalidatePath("/customers");
    revalidatePath("/pos");
    const payload = data as {
      paid_dong: number;
      remaining_dong: number;
      payment_status: string;
      due_date: string | null;
    };
    return {
      paidDong: Number(payload.paid_dong),
      remainingDong: Number(payload.remaining_dong),
      paymentStatus: payload.payment_status,
      dueDate: payload.due_date,
    };
  }, "Thu tiền hóa đơn thất bại.");
}

/** PO 2026-12-31: chi tiết HĐ bán đã thu đủ + chưa trả vàng → xác nhận trả vàng rồi mới in. */
export async function confirmInvoiceGoldDelivery(input: {
  saleId: string;
}): Promise<
  ActionResult<{ invoiceNo: string; alreadyConfirmed: boolean; saleNo: string; confirmedByEmail: string | null }>
> {
  return runAction(async () => {
    await assertCanMutateSale(input.saleId);
    const result = await confirmSaleGoldDelivery(input.saleId);
    if (!result.ok) throw new Error(result.message);
    return result.data;
  }, "Không xác nhận trả vàng.");
}

export type FulfillPreorderResult = ActionResult<{
  fulfillmentStatus: string;
  remainingDong: number;
  paymentStatus: string;
}>;

export type CancelPreorderResult = ActionResult<{ fulfillmentStatus: string }>;

export async function fulfillInvoicePreorder(input: {
  saleId: string;
  operatorStaffId?: string | null;
}): Promise<FulfillPreorderResult> {
  return runAction(async () => {
    await assertCanMutateSale(input.saleId);
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_fulfill_preorder", {
      p_sale_id: input.saleId,
      p_idempotency_key: crypto.randomUUID(),
      p_operator_staff_id: input.operatorStaffId || null,
    });
    if (error) throw new Error(error.message);
    revalidatePath("/invoices");
    revalidatePath("/inventory");
    revalidatePath("/gold-management");
    revalidatePath("/pos");
    const payload = data as {
      fulfillment_status: string;
      remaining_dong: number;
      payment_status: string;
    };
    return {
      fulfillmentStatus: payload.fulfillment_status,
      remainingDong: Number(payload.remaining_dong ?? 0),
      paymentStatus: payload.payment_status,
    };
  }, "Giao hàng thất bại.");
}

export async function cancelInvoicePreorder(input: {
  saleId: string;
  reason?: string;
}): Promise<CancelPreorderResult> {
  return runAction(async () => {
    await assertCanMutateSale(input.saleId);
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_cancel_preorder", {
      p_sale_id: input.saleId,
      p_idempotency_key: crypto.randomUUID(),
      p_reason: input.reason || null,
    });
    if (error) throw new Error(error.message);
    revalidatePath("/invoices");
    revalidatePath("/gold-management");
    revalidatePath("/pos");
    const payload = data as { fulfillment_status: string };
    return { fulfillmentStatus: payload.fulfillment_status };
  }, "Hủy đặt hàng thất bại.");
}

export async function voidInvoice(input: {
  invoiceId: string;
  reason: string;
}): Promise<ActionResult<{ ok: boolean; invoiceNo: string; status: string }>> {
  const reason = input.reason.trim();
  if (reason.length < 3) {
    return actionFail("Phải nhập lý do hủy hóa đơn (tối thiểu 3 ký tự).");
  }
  return runAction(async () => {
    await assertCanMutateInvoice(input.invoiceId);
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_void_invoice", {
      p_invoice_id: input.invoiceId,
      p_reason: reason,
      p_idempotency_key: crypto.randomUUID(),
    });
    if (error) throw new Error(error.message);
    revalidatePath("/invoices");
    revalidatePath("/inventory");
    revalidatePath("/cashflow");
    revalidatePath("/pos");
    revalidatePath("/customers");
    const payload = data as {
      ok?: boolean;
      invoice_no?: string;
      status?: string;
    };
    return {
      ok: Boolean(payload.ok),
      invoiceNo: String(payload.invoice_no ?? ""),
      status: String(payload.status ?? "VOIDED"),
    };
  }, "Không hủy được hóa đơn.");
}

/** P14 Q8: hủy cả cặp mua+bán qua exchange_group_id (không void HĐ một phía). */
export async function voidExchangeInvoice(input: {
  exchangeGroupId: string;
  reason: string;
}): Promise<ActionResult<{ exchangeNo: string }>> {
  const reason = input.reason.trim();
  if (reason.length < 3) {
    return actionFail("Phải nhập lý do hủy đổi (tối thiểu 3 ký tự).");
  }
  if (!input.exchangeGroupId) {
    return actionFail("Thiếu mã nhóm đổi.");
  }
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_void_exchange", {
      p_exchange_group_id: input.exchangeGroupId,
      p_reason: reason,
      p_idempotency_key: crypto.randomUUID(),
    });
    if (error) throw new Error(error.message);
    revalidatePath("/invoices");
    revalidatePath("/purchase");
    revalidatePath("/inventory");
    revalidatePath("/fund-cash");
    revalidatePath("/pos");
    const raw = (data ?? {}) as Record<string, unknown>;
    return { exchangeNo: String(raw.exchangeNo ?? raw.exchange_no ?? "") };
  }, "Không hủy được phiếu đổi.");
}

/** Re-export for invoice UI — prefer shared helper. */
export { actionFail, actionFailFromSupabase, actionOk, formatActionError };
