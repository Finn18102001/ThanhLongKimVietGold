// START - ECO0692_ANHNT - P21 processing - 24/12/2026
export type ProcessingOrderStatus =
  | "OPEN"
  | "AT_FACILITY"
  | "PENDING_INBOUND"
  | "CLOSED"
  | "VOIDED";

export const PROCESSING_STATUS_LABEL: Record<ProcessingOrderStatus, string> = {
  OPEN: "Đang gia công (cũ)",
  AT_FACILITY: "Đang ở xưởng",
  PENDING_INBOUND: "Chờ nhập kho",
  CLOSED: "Đã nhập trả",
  VOIDED: "Đã hủy",
};

export type ProcessingListScope = "SOURCE" | "INBOUND";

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

export type ProcessingDraftLineKind = "EXISTING_SKU" | "NEW_PRODUCT";

export type ProcessingNewProductJson = Record<string, unknown>;

export type ProcessingFacilityReceiver = {
  id: string;
  email: string;
  fullName: string;
};

export type ProcessingDraftLine = {
  id: string;
  lineKind: ProcessingDraftLineKind;
  targetBranchId: string | null;
  targetSkuId: string | null;
  sourceOutLineId: string | null;
  newProductJson: ProcessingNewProductJson | null;
  quantity: number;
  weightChi: number;
  totalChi: number;
  costPriceDong: number;
  laborDong: number;
  productName: string | null;
  brandName: string | null;
  sortOrder: number;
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
  targetBranchId?: string | null;
  pendingInboundAt?: string | null;
};

export type ProcessingOrderDetail = ProcessingOrderSummary & {
  closedBy: string | null;
  voidedBy: string | null;
  voidReason: string | null;
  sourceBranchId: string | null;
  facilityBranchId: string | null;
  facilityReceiverStaffId: string | null;
  facilityReceiverEmail: string | null;
  facilityReceiverFullName: string | null;
  shippedBy: string | null;
  confirmedBy: string | null;
  outLines: ProcessingOutLine[];
  returnLines: ProcessingReturnLine[];
  draftLines: ProcessingDraftLine[];
};

export type ProcessingHistoryRow = ProcessingOrderDetail & {
  sourceBranchName: string | null;
  targetBranchName: string | null;
};

export type ProcessingHistoryList = {
  total: number;
  items: ProcessingHistoryRow[];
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

export type ProcessingWorkspaceCounts = {
  atFacility: number;
  pendingInbound: number;
};
// END - ECO0692_ANHNT - P21 processing - 24/12/2026