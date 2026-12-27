export type StockCountLineStatus = "PENDING" | "MATCH" | "EXCESS" | "LACK";

export type StockCountStatus =
  | "DRAFT"
  | "COUNTING"
  | "PENDING_APPROVAL"
  | "APPROVED"
  | "COMPLETED"
  | "REJECTED";

export type StockCountLine = {
  id: string;
  skuId: string;
  sku: string;
  name: string;
  brandName: string | null;
  /** Danh mục catalog (text) — enrich từ products, chỉ để lọc UI. */
  category?: string | null;
  /** Loại sản phẩm — enrich từ products.product_type_id. */
  productTypeId?: string | null;
  /** Định lượng vàng (chỉ) của SKU — nguồn pos_skus.weight_chi. */
  weightChi: number;
  /** Hàm lượng hiện tại của SKU (RPC pos_list_sku_purity). */
  purity?: string | null;
  /** Tồn cuối ngày liền trước (lịch sử ledger, không đổi tồn hiện tại). */
  openingQty: number;
  /** Tổng số lượng nhập kho trong ngày kiểm kê (delta dương trên ledger). */
  qtyIn: number;
  /** Tổng số lượng xuất kho trong ngày kiểm kê (delta âm trên ledger, lấy dương). */
  qtyOut: number;
  /**
   * Ngày nhập gần nhất (ISO date yyyy-mm-dd) — max(created_at) giao dịch nhập
   * PURCHASE_RECEIVED / STOCK_ADJUSTMENT_IN / PREORDER_FULFILL; fallback unit IN_STOCK.
   */
  lastReceivedAt: string | null;
  systemQty: number;
  actualQty: number | null;
  difference: number | null;
  lineStatus: StockCountLineStatus;
  /** Giá bán hiện tại lúc mở/xuất phiên (cùng công thức kho). */
  sellPriceDong?: number | null;
  /** Tiền công bán hiện tại (`labor_fee_dong`). */
  sellLaborDong?: number | null;
};

/** Tổng số chỉ = tồn hệ thống × định lượng. Làm tròn 4 chữ số thập phân (tránh lỗi float 0.1×N). */
export function systemTotalChi(systemQty: number, weightChi: number): number {
  return Number((systemQty * weightChi).toFixed(4));
}

export function formatSystemTotalChi(systemQty: number, weightChi: number): string {
  return `${systemTotalChi(systemQty, weightChi).toLocaleString("vi-VN", {
    maximumFractionDigits: 4,
  })} chỉ`;
}

export function formatWeightChi(weightChi: number): string {
  return `${weightChi.toLocaleString("vi-VN", { maximumFractionDigits: 4 })} chỉ`;
}

export type StockCountSummary = {
  totalLines: number;
  matchCount: number;
  excessCount: number;
  lackCount: number;
  pendingCount: number;
};

export type StockCountSession = {
  id: string;
  countNo: string;
  warehouse: string;
  scopeType: "ALL" | "CATEGORY";
  scopeValue: string | null;
  status: StockCountStatus;
  note: string | null;
  actorEmail: string;
  approvedBy: string | null;
  rejectedReason: string | null;
  createdAt: string;
  submittedAt: string | null;
  approvedAt: string | null;
  completedAt: string | null;
  summary: StockCountSummary;
  items: StockCountLine[];
};

export type StockCountListRow = {
  id: string;
  countNo: string;
  warehouse: string;
  scopeType: "ALL" | "CATEGORY" | string;
  scopeValue: string | null;
  status: StockCountStatus;
  actorEmail: string;
  createdAt: string;
  completedAt: string | null;
};

// START - ECO0692_ANHNT - P20 label audit persist - 24/12/2026
/** Label-audit scan state per (count, signed-in account); `skuIds` newest mark first. */
export type StockCountLabelAudit = {
  id: string;
  countId: string;
  status: "OPEN" | "ENDED";
  startedAt: string;
  endedAt: string | null;
  skuIds: string[];
};
// END - ECO0692_ANHNT - P20 label audit persist - 24/12/2026

export const COUNT_STATUS_LABEL: Record<StockCountStatus, string> = {
  DRAFT: "Nháp",
  COUNTING: "Đang kiểm",
  PENDING_APPROVAL: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  COMPLETED: "Hoàn tất",
  REJECTED: "Từ chối",
};

export const LINE_STATUS_LABEL: Record<StockCountLineStatus, string> = {
  PENDING: "Chưa nhập",
  MATCH: "Khớp",
  EXCESS: "Thừa",
  LACK: "Thiếu",
};
