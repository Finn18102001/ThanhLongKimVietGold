// START - ECO0692_ANHNT - P21 processing - 24/12/2026
export type ProcessingOrderStatus = "OPEN" | "CLOSED" | "VOIDED";

export const PROCESSING_STATUS_LABEL: Record<ProcessingOrderStatus, string> = {
  OPEN: "Đang gia công",
  CLOSED: "Đã nhập trả",
  VOIDED: "Đã hủy",
};

export type ProcessingOutLine = {
  id: string;
  skuId: string;
  sku: string;
  productName: string;
  brandName: string | null;
  quantity: number;
  weightChi: number;
  totalChi: number;
};

export type ProcessingReturnLine = {
  id: string;
  skuId: string;
  sku: string;
  productName: string;
  brandName: string | null;
  quantity: number;
  weightChi: number;
  totalChi: number;
  costPriceDong: number;
  laborDong: number;
};

export type ProcessingOrderSummary = {
  id: string;
  gcNo: string;
  status: ProcessingOrderStatus;
  note: string;
  totalOutQty: number;
  totalOutChi: number;
  totalReturnQty: number;
  totalReturnChi: number;
  lossChi: number;
  actorEmail: string;
  createdAt: string;
  closedAt: string | null;
  voidedAt: string | null;
};

export type ProcessingOrderDetail = ProcessingOrderSummary & {
  closedBy: string | null;
  voidedBy: string | null;
  voidReason: string | null;
  outLines: ProcessingOutLine[];
  returnLines: ProcessingReturnLine[];
};

export type ProcessingSkuOption = {
  skuId: string;
  sku: string;
  name: string;
  brandName: string | null;
  weightChi: number;
  quantity: number;
  metalClass: string | null;
};
// END - ECO0692_ANHNT - P21 processing - 24/12/2026
