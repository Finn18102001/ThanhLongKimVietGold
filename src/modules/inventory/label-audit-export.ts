"use client";

import ExcelJS from "exceljs";
import { withExportTime } from "@/shared/lib/csv";
import { formatViDate } from "@/shared/lib/datetime";
import {
  LINE_STATUS_LABEL,
  systemTotalChi,
  type StockCountLine,
} from "./count-types";

/** System template soft red (`--tlkv-red-soft` in globals.css). */
export const LABEL_AUDIT_MARKED_FILL = "FDE8EA";
/** System template red ink (`--tlkv-red`). */
export const LABEL_AUDIT_MARKED_FONT = "C41A2B";

export type StockCountLabelAuditExportOptions = {
  countNo: string;
  rows: StockCountLine[];
  markedSkuIds: ReadonlySet<string> | readonly string[];
  filename?: string;
};

function isMarked(skuId: string, marked: ReadonlySet<string> | readonly string[]): boolean {
  if (marked instanceof Set) return marked.has(skuId);
  return (marked as readonly string[]).includes(skuId);
}

/** Real .xlsx for Kiểm kê kho · kiểm kê tem (highlight đã in tem). */
export async function downloadStockCountLabelAuditXlsx(
  options: StockCountLabelAuditExportOptions,
): Promise<void> {
  const markedSet =
    options.markedSkuIds instanceof Set
      ? options.markedSkuIds
      : new Set(options.markedSkuIds);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "TLKV POS";
  const sheet = workbook.addWorksheet("Kiem ke tem", {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  const headers = [
    "Mã phiên",
    "Mã hàng",
    "Tên sản phẩm",
    "Thương hiệu",
    "Danh mục",
    "Hàm lượng",
    "Định lượng",
    "Tồn đầu",
    "Nhập trong ngày",
    "Xuất trong ngày",
    "Ngày nhập",
    "Tồn hệ thống",
    "Tổng số chỉ",
    "Thực tế",
    "Lệch",
    "Trạng thái dòng",
    "Giá bán",
    "Tiền công bán",
    "Trạng thái in tem",
  ];

  const headerRow = sheet.addRow(headers);
  headerRow.font = { bold: true };
  headerRow.alignment = { vertical: "middle" };

  for (const line of options.rows) {
    const marked = isMarked(line.skuId, markedSet);
    const excelRow = sheet.addRow([
      options.countNo,
      line.sku,
      line.name,
      line.brandName || "Không brand",
      line.category ?? "",
      line.purity ?? "",
      line.weightChi,
      line.openingQty,
      line.qtyIn,
      line.qtyOut,
      line.lastReceivedAt ? formatViDate(line.lastReceivedAt) : "",
      line.systemQty,
      systemTotalChi(line.systemQty, line.weightChi),
      line.actualQty ?? "",
      line.difference ?? "",
      LINE_STATUS_LABEL[line.lineStatus],
      line.sellPriceDong ?? "",
      line.sellLaborDong ?? "",
      marked ? "Đã in tem" : "Chưa in tem",
    ]);
    if (marked) {
      excelRow.eachCell({ includeEmpty: true }, (cell) => {
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: `FF${LABEL_AUDIT_MARKED_FILL}` },
        };
        cell.font = { color: { argb: `FF${LABEL_AUDIT_MARKED_FONT}` } };
      });
    }
  }

  sheet.columns.forEach((col) => {
    col.width = 14;
  });
  sheet.getColumn(3).width = 28;

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = withExportTime(
    options.filename ?? `kiem-ke-tem-${options.countNo}.xlsx`,
  );
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
