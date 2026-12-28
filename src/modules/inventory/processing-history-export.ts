"use client";

import type { ProcessingHistoryRow } from "./processing-types";
import { PROCESSING_STATUS_LABEL } from "./processing-types";
import { formatViDateTime } from "@/shared/lib/datetime";

export async function downloadProcessingHistoryExcel(
  items: ProcessingHistoryRow[],
  filePrefix: string,
) {
  const ExcelJS = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  const sheetOrders = wb.addWorksheet("Phiếu");
  const sheetOut = wb.addWorksheet("Xuất đi");
  const sheetReturn = wb.addWorksheet("Nhập trả");

  sheetOrders.addRow([
    "Mã phiếu",
    "Trạng thái",
    "Cơ sở xuất",
    "Cơ sở nhập",
    "NV tiếp nhận xưởng",
    "Email tiếp nhận",
    "Ghi chú",
    "Xuất (SP)",
    "Xuất (chỉ)",
    "Nhập trả (SP)",
    "Nhập trả (chỉ)",
    "Hao hụt (chỉ)",
    "Người tạo",
    "Người gửi",
    "Người xác nhận",
    "Tạo lúc",
    "Đóng lúc",
    "Hủy lúc",
    "Lý do hủy",
  ]);

  sheetOut.addRow([
    "Mã phiếu",
    "Mã hàng",
    "Tên SP",
    "Thương hiệu",
    "SL",
    "Chỉ/SP",
    "Tổng chỉ",
  ]);

  sheetReturn.addRow([
    "Mã phiếu",
    "Mã hàng",
    "Tên SP",
    "Thương hiệu",
    "SL",
    "Chỉ/SP",
    "Tổng chỉ",
    "Giá vốn",
    "Công nhập",
  ]);

  for (const o of items) {
    sheetOrders.addRow([
      o.gcNo,
      PROCESSING_STATUS_LABEL[o.status],
      o.sourceBranchName ?? "",
      o.targetBranchName ?? "",
      o.facilityReceiverFullName ?? "",
      o.facilityReceiverEmail ?? "",
      o.note,
      o.totalOutQty,
      o.totalOutChi,
      o.totalReturnQty,
      o.totalReturnChi,
      o.lossChi,
      o.actorEmail,
      o.shippedBy ?? "",
      o.confirmedBy ?? "",
      formatViDateTime(o.createdAt),
      o.closedAt ? formatViDateTime(o.closedAt) : "",
      o.voidedAt ? formatViDateTime(o.voidedAt) : "",
      o.voidReason ?? "",
    ]);
    for (const l of o.outLines) {
      sheetOut.addRow([
        o.gcNo,
        l.sku,
        l.productName,
        l.brandName ?? "",
        l.quantity,
        l.weightChi,
        l.totalChi,
      ]);
    }
    for (const l of o.returnLines) {
      sheetReturn.addRow([
        o.gcNo,
        l.sku,
        l.productName,
        l.brandName ?? "",
        l.quantity,
        l.weightChi,
        l.totalChi,
        l.costPriceDong,
        l.laborDong,
      ]);
    }
  }

  [sheetOrders, sheetOut, sheetReturn].forEach((s) => {
    s.getRow(1).font = { bold: true };
    s.columns.forEach((col) => {
      col.width = 16;
    });
  });

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${filePrefix}-${new Date().toISOString().slice(0, 10)}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}