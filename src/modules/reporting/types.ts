export type ReportingSnapshot = {
  from: string;
  to: string;
  totalRevenueDong: number;
  invoiceCount: number;
  avgInvoiceDong: number;
  returnsTotalDong: number;
  netRevenueDong: number;
  daily: Array<{ date: string; revenueDong: number; invoiceCount: number }>;
  topProducts: Array<{
    sku: string;
    name: string;
    quantitySold: number;
    weightChiSold: number;
    revenueDong: number;
  }>;
};

export type StaffSalesRow = {
  actorEmail: string;
  invoiceCount: number;
  grossDong: number;
  collectedDong: number;
  remainingDong: number;
};

export type TransactionExportRow = {
  type: "SELL" | "BUY";
  code: string;
  invoiceNo: string | null;
  customerName: string;
  customerPhone: string;
  /** Tổng tiền chứng từ đã lưu (Σ dòng + phụ thu). Dùng đối chiếu Đã thanh toán. */
  totalDong: number;
  /** Thành tiền dòng đã lưu (không gồm phụ thu chứng từ). */
  lineTotalDong: number;
  paidDong: number;
  /** Tổng tiền − Đã thanh toán (âm = thanh toán thừa). */
  remainingDong: number;
  paymentStatus: string;
  paymentMethod: string | null;
  dueDate: string | null;
  /** Max paid_at of sale/buy payments. Null if chưa thu. */
  lastPaidAt: string | null;
  actorEmail: string;
  completedAt: string;
  /** Line quantity (one Excel row per product line). */
  quantitySold: number;
  /** Line quantity × weight_chi. */
  weightChiSold: number;
  /** SKU code from the transaction product line. */
  sku: string;
  /** Brand name from the transaction product (buy snapshot / sale SKU brand). */
  brandName: string;
  /** Product name from the transaction line snapshot. */
  productName: string;
  /** Hàm lượng: sale = price row saved at sale; buy = gold age typed at buy (RPC `purity`). */
  purity: string;
  /**
   * Hàm lượng thật: buy = `pos_buy_items.gold_age` only; sale = empty (no line snapshot).
   * Does not replace `purity`.
   */
  realPurity: string;
  /** Unit price snapshot at transaction time, quy đổi / 1 chỉ (đồng). */
  unitPriceDong: number;
  /**
   * Current POS sell unit price (đ/chỉ) at export time. Null/empty when price cannot be resolved.
   * Never overwrites `unitPriceDong`.
   */
  currentUnitPriceDong: number | null;
  /**
   * Đơn giá bán gốc trước ±/chỉ (cùng đơn vị raw với sale_items).
   * Dùng «Tổng tiền trước điều chỉnh» = reference × qty.
   */
  referenceUnitPriceDong: number | null;
  /** Giá vốn / chiếc từ lần nhập hoàn tất gần nhất ≤ completed_at. */
  costUnitPriceDong: number | null;
  /** CCCD khách hàng gắn giao dịch; rỗng nếu chưa có. */
  customerCccd: string;
  /** Note of the sale/buy voucher mapped to this row. Empty if none. */
  note: string;
  /** Gold handover state of the order. Empty for buy rows. */
  goldReturnStatus: string;
  /** Promised gold handover date (ISO). Null when none was set. */
  goldReturnDueAt: string | null;
  /** Actual gold handover timestamp. Null until the gold is handed over. */
  goldReturnedAt: string | null;
  /** Line labor total (labor_final_dong × quantity). 0 for buy rows. */
  laborFinalDong: number;
  /** Sale-level phụ thu thêm (sum of pos_sale_charges), repeated on each line. 0 for buy. */
  extraChargesDong: number;
  // START - ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
  /** Mã voucher áp cho dòng này. "" nếu dòng không có voucher. */
  voucherCodes: string;
  /** Tiền giảm voucher của dòng; Type 1 chỉ ghi ở dòng đầu nhóm (các dòng sau = 0). */
  voucherDiscountDong: number;
  /** Cột «Hình thức giảm». "" nếu không có voucher. */
  voucherFormLabel: string;
  /** Type 1: khóa nhóm dòng dùng chung 1 khoản giảm (gộp ô tiền giảm). null nếu giảm riêng dòng. */
  voucherOrderMergeKey: string | null;
  // END - ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
  // START - Cursor - report-excel-void-metal - 22/12/2026
  /** Chứng từ đã hủy (sale / buy status VOIDED). */
  isVoided: boolean;
  /** products.metal_class (GOLD_INVESTMENT…); "" when SKU has no catalog class. */
  metalClass: string;
  // END - Cursor - report-excel-void-metal - 22/12/2026
  branchName: string;
};

export type PurchaseReportFilters = {
  from: string;
  to: string;
  brandId?: string | null;
  skuId?: string | null;
  actorEmail?: string | null;
  /** P7: MSP / shared product code — resolved via piece/unit links only. */
  mspQuery?: string | null;
  allBranches?: boolean;
};

export type PurchaseReportOption = {
  id: string;
  label: string;
};

export type PurchaseReportSnapshot = {
  from: string;
  to: string;
  totalPurchaseDong: number;
  quantityPurchased: number;
  voucherCount: number;
  totalSellDong: number;
  quantitySold: number;
  daily: Array<{
    date: string;
    purchaseDong: number;
    sellDong: number;
    voucherCount: number;
  }>;
  topProducts: Array<{
    skuId: string;
    sku: string;
    name: string;
    quantity: number;
    totalDong: number;
  }>;
  topBrands: Array<{
    brandId: string | null;
    brandName: string;
    quantity: number;
    totalDong: number;
  }>;
  history: Array<{
    buyNo: string;
    completedAt: string;
    actorEmail: string;
    customerName: string;
    totalDong: number;
    quantity: number;
  }>;
  filterOptions: {
    brands: PurchaseReportOption[];
    products: PurchaseReportOption[];
    staff: PurchaseReportOption[];
  };
};
