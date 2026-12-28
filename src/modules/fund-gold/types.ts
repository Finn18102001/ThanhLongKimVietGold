export type EmployeeGoldAccountKind = "STAFF" | "ADMIN_POOL";

export type EmployeeGoldAccount = {
  id: string;
  code: string;
  name: string;
  kind: EmployeeGoldAccountKind;
  staffId: string | null;
  staffName: string | null;
  staffEmail: string | null;
  isActive: boolean;
  /** true = bán theo tồn Kho CH (như Flag OFF); false = chỉ custody đã cấp. */
  useStoreInventory: boolean;
  // START - Cursor - P24 - 26/12/2026
  fundRole: "MAIN" | "SUB" | null;
  // END - Cursor - P24 - 26/12/2026
  updatedAt: string | null;
};

export type EmployeeGoldStockRow = {
  accountId: string;
  accountCode: string;
  accountName: string;
  skuId: string;
  skuCode: string;
  skuName: string;
  quantity: number;
  storeQuantity: number;
  updatedAt: string | null;
};

export type EmployeeGoldLedgerRow = {
  id: string;
  accountId: string;
  accountCode: string;
  skuId: string;
  skuCode: string;
  skuName: string;
  txnType: string;
  direction: "IN" | "OUT";
  quantity: number;
  qtyBefore: number;
  qtyAfter: number;
  content: string;
  reason: string | null;
  referenceCode: string | null;
  transferGroupId: string | null;
  actorEmail: string;
  occurredAt: string;
};

export type EmployeeGoldLedgerPage = {
  items: EmployeeGoldLedgerRow[];
  total: number;
  limit: number;
  offset: number;
};

export type EmployeeGoldCountLine = {
  skuId: string;
  skuCode: string;
  skuName: string;
  systemQty: number;
  countedQty: number;
  diffQty: number;
  note: string | null;
};

export type EmployeeGoldCountRow = {
  id: string;
  code: string;
  accountId: string;
  accountCode: string;
  note: string | null;
  countedByEmail: string;
  countedAt: string;
  lines: EmployeeGoldCountLine[];
};

export type GoldSkuOption = {
  skuId: string;
  skuCode: string;
  skuName: string;
  storeQuantity: number;
};

export type EmployeeGoldAccess = {
  canAccess: boolean;
  isAdmin: boolean;
  staffAccountId: string | null;
  /** QV STAFF dùng tồn Kho CH — POS không filter custody. */
  useStoreInventory: boolean;
  // START - Cursor - P24 - 26/12/2026
  fundRole: "MAIN" | "SUB" | null;
  // END - Cursor - P24 - 26/12/2026
};

// START - ECO0692_ANHNT - P26 - 28/12/2026
export type GoldShortageLine = {
  skuCode: string;
  productName: string;
  need: number;
  fundCode: string | null;
  /** null khi QV dùng tồn Kho CH (không trừ custody). */
  fundQty: number | null;
  storeQty: number;
};
// END - ECO0692_ANHNT - P26 - 28/12/2026

/** P10-03: đơn SALE đã lưu, chờ QT rồi QV xác nhận trả vàng */
export type SaleAwaitingGoldRow = {
  saleId: string;
  saleNo: string;
  invoiceNo: string | null;
  totalDong: number;
  paidDong: number;
  paymentStatus: string;
  fulfillmentStatus: string;
  createdAt: string | null;
  customerName: string | null;
  pendingYcCount: number;
  confirmedYcCount: number;
  canConfirmGold: boolean;
  canActGold: boolean; // ECO0692_ANHNT - P26 - 28/12/2026
  goldShortages: GoldShortageLine[]; // ECO0692_ANHNT - P26 - 28/12/2026
};

export type SaleAwaitingGoldList = {
  items: SaleAwaitingGoldRow[];
  total: number;
};

/** Chứng từ chuyển vàng CTCV (hoàn tất ngay — không chờ xác nhận như CTCT). */
export type GoldTransferRow = {
  id: string;
  code: string;
  quantity: number;
  content: string;
  fromAccountId: string;
  fromAccountCode: string;
  fromAccountName: string;
  fromStaffName: string | null;
  toAccountId: string;
  toAccountCode: string;
  toAccountName: string;
  toStaffName: string | null;
  skuId: string;
  skuCode: string;
  skuName: string;
  createdByEmail: string;
  createdAt: string;
  transferGroupId: string | null;
};

export type GoldTransferListPage = {
  items: GoldTransferRow[];
  total: number;
};

export type FundAdjOpType =
  | "CAPITAL_IN"
  | "CAPITAL_OUT"
  | "ALLOCATE_IN"
  | "ALLOCATE_OUT";

export type FundAdjRequestRow = {
  id: string;
  code: string;
  fundKind: "CASH" | "GOLD";
  opType: FundAdjOpType;
  status: "PENDING" | "CONFIRMED" | "REJECTED" | "CANCELLED";
  confirmAccountId: string;
  staffAccountId: string | null;
  amountDong: number | null;
  quantity: number | null;
  skuId: string | null;
  moneyKind: string | null;
  content: string;
  reason: string | null;
  createdByEmail: string;
  createdAt: string;
  confirmedByEmail: string | null;
  confirmedAt: string | null;
  cashAccountCode: string | null;
  cashAccountName: string | null;
  goldAccountCode: string | null;
  goldAccountName: string | null;
  skuCode: string | null;
  canConfirm: boolean;
  // START - Cursor - fund-gold-batch-yc - 26/12/2026
  lines?: { skuId: string; skuCode: string | null; skuName: string | null; quantity: number }[];
  // END - Cursor - fund-gold-batch-yc - 26/12/2026
};

export type FundAdjRequestListPage = {
  items: FundAdjRequestRow[];
  total: number;
  limit: number;
  offset: number;
};
