export const PAYMENT_LABEL: Record<string, string> = {
  CASH: "Tiền mặt",
  TRANSFER: "Chuyển khoản",
  CARD: "Thẻ",
  MIXED: "Tiền mặt + Chuyển khoản",
};

/** Spec §14 — independent of sale / invoice transaction status. */
export type PaymentStatus = "UNPAID" | "PARTIALLY_PAID" | "PAID" | "OVERDUE";

/** List filter Trạng thái TT: payment statuses + Đã hủy hóa đơn. */
export type PaymentStatusFilter = PaymentStatus | "VOIDED";

export type DocumentType = "SALE_TO_CUSTOMER" | "PURCHASE_FROM_CUSTOMER" | "STOCK_RECEIPT";

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  UNPAID: "Chưa thanh toán",
  PARTIALLY_PAID: "Thanh toán một phần",
  PAID: "Đã thu tiền", // Cursor - tt-label-thu-chi - 22/12/2026
  OVERDUE: "Quá hạn thanh toán",
};

// START - Cursor - tt-label-thu-chi - 22/12/2026
/** PAID wording by money direction: sale = thu tiền, buy / nhập hàng = thanh toán. */
export const PAID_LABEL_SALE = "Đã thu tiền";
export const PAID_LABEL_PURCHASE = "Đã thanh toán";

export const PAYMENT_STATUS_FILTER_LABEL: Record<PaymentStatusFilter, string> = {
  ...PAYMENT_STATUS_LABEL,
  PAID: `${PAID_LABEL_SALE} / ${PAID_LABEL_PURCHASE}`,
  VOIDED: "Đã hủy hóa đơn",
};
// END - Cursor - tt-label-thu-chi - 22/12/2026

export type InvoiceLine = {
  skuId: string;
  sku: string;
  name: string;
  quantity: number;
  qtyDelivered: number;
  itemStatus: string | null;
  stockQty: number;
  unitPriceDong: number;
  totalPriceDong: number;
  weightChi: number;
  purity: string | null;
  /** Raw sku purity (pos_list_sku_purity) for certificate rules; not shown in UI. */
  purityRaw?: string | null;
  /** products.metal_class — display KL vs «1 chiếc» (chỉ bạc không HL). */
  metalClass?: string | null;
  /** P25: SP phụ hiện trên Giấy đảm bảo vàng khi true. */
  invoiceShowGoldCertificate?: boolean;
  /** pos_skus.receive_metal_kind — SILVER → piece display when no KL. */
  receiveMetalKind?: string | null;
  /** products.weight đã nhập; null = không nhập KL (weight_chi tự = 1). Bạc: chỉ/chiếc. */
  measuredWeightChi?: number | null; // Cursor - silver-chi-by-weight - 18/12/2026
  /** MSP / shared_product_code when resolved for certificate product name. */
  msp?: string | null;
  imageUrl: string | null;
  /** Per piece snapshot (P4). Null on lines sold before the gold / stone / labor split. */
  goldAmountDong: number | null;
  stoneWeightChi: number;
  /** Số lượng đá (viên) / chiếc. 0 on lines sold with a hand-typed stone amount. */
  stoneQuantity: number;
  /** Đơn giá đá / viên. */
  stoneUnitPriceDong: number;
  /** Thành tiền đá / chiếc = đơn giá đá × số lượng đá. */
  stonePriceDong: number;
  laborFinalDong: number | null;
  /** Snapshot from SKU at sale. Null/undefined = legacy → show labor line. */
  invoiceShowLaborLine?: boolean | null;
};

export type InvoiceListRow = {
  id: string;
  invoiceNo: string;
  status: string;
  totalDong: number;
  paidDong: number;
  remainingDong: number;
  dueDate: string | null;
  paymentStatus: PaymentStatus;
  issuedAt: string;
  customerName: string;
  customerPhone: string;
  customerNo: string | null;
  isWalkIn: boolean;
  paymentMethod: string;
  saleNo: string;
  saleStatus: string;
  actorEmail: string;
  transactionType: "SALE" | "PREORDER" | "DEPOSIT";
  fulfillmentStatus: string;
  documentType: DocumentType;
  /** True when chứng từ đã hủy / đảo (hiện "Đã hủy hóa đơn" trên Trạng thái TT). */
  isVoided?: boolean;
  /** Document note (pos_sales.note / pos_buys.note / receipt.note). Null/blank = không cần theo dõi. */
  note?: string | null;
  branchName?: string | null;
};

export type GoldDeliveryFilter = "DELIVERED" | "UNFULFILLED";

export type ReceiveAccountKind = "COMPANY" | "PERSONAL";

export type InvoiceListFilter = {
  query?: string;
  from?: string | null;
  to?: string | null;
  /** FR-06: CASH | TRANSFER only (list filter). CARD not offered. */
  paymentMethod?: "CASH" | "TRANSFER" | null;
  /** FR-06: COMPANY | PERSONAL on TRANSFER payments. */
  receiveAccountKind?: ReceiveAccountKind | null;
  /** Single status, comma-joined multi (PAID,VOIDED), or null = tất cả. */
  paymentStatus?: PaymentStatusFilter | string | null;
  transactionType?: "SALE" | "PREORDER" | "DEPOSIT" | null;
  fulfillment?: "UNFULFILLED" | "FULFILLED" | null;
  /** Filter đặt hàng/đặt cọc theo trạng thái trả vàng (không đổi nghiệp vụ). */
  goldDelivery?: GoldDeliveryFilter | null;
  documentType?: DocumentType | null;
  limit?: number;
  offset?: number;
  /** ADMIN / ADMIN_VIEWER: xem gộp mọi cơ sở. Backend vẫn bỏ qua nếu role không đủ. */
  allBranches?: boolean;
  /**
   * CSV force-export: skip post-RPC enrichment (gold return / tài khoản TT lookups)
   * so chunks stay under API statement_timeout on secondary queries.
   */
  skipExportEnrichment?: boolean;
};

export type InvoiceListPage = {
  items: InvoiceListRow[];
  total: number;
  limit: number;
  offset: number;
};

/** One CSV row per product line (document fields repeated). */
export type InvoiceExportRow = InvoiceListRow & {
  productName: string;
  quantity: number | null;
  weightChi: number | null;
  /** Brand of the product line — SKU brand / buy-line brand. Empty if none. */
  brandName: string;
  /** Hàm lượng (sku_purity): tuổi SP / tuổi mua MG; chỉ khi trống mới dùng purity bảng giá link. */
  purity: string;
  /** Snapshot unit price at transaction time (export: đồng / chỉ when weight>0, else / SP). */
  unitPriceDong: number | null;
  /**
   * Đơn giá bán gốc trước ±/chỉ (cùng đơn vị với unitPriceDong).
   * Dùng tính «Tổng tiền trước điều chỉnh» = reference × qty. Không phải Giá vốn.
   */
  referenceUnitPriceDong: number | null; // ECO0692_ANHNT - invoice-export-xlsx-p1 - 14/12/2026
  /**
   * Giá vốn / chiếc (VND) từ lần nhập hoàn tất gần nhất ≤ issued_at.
   * Null khi không có phiếu nhập phù hợp (để trống Excel).
   */
  costUnitPriceDong: number | null; // ECO0692_ANHNT - invoice-excel-cost-preadj - 14/12/2026
  /** Order/invoice note (not product note). Empty if staff left it blank. */
  note: string;
  /** Hẹn trả vàng (đặt hàng / đặt cọc). */
  pickupDueAt: string | null;
  /** Ngày khách thực sự nhận vàng (stock out / fulfill). */
  goldDeliveredAt: string | null;
  /** Trạng thái giao/trả vàng. Rỗng với phiếu mua và phiếu nhập. */
  goldReturnStatus: string;
  /** Số tiền thu lần 1 (đặt cọc / thanh toán đầu). */
  firstPaidDong: number | null;
  /** Số tiền thu lần 2 trở đi (phần còn lại đã thu). */
  secondPaidDong: number | null;
  /** CSV «Tài khoản TT»: Công ty / Cá nhân 1…5; trống nếu tiền mặt hoặc thiếu dữ liệu. */
  transferAccountTt: string;
  /** Lần thanh toán gần nhất (max paid_at). Null nếu chưa thu. */
  lastPaidAt?: string | null;
  /** Nhân viên đứng quầy / nhân viên thực hiện giao dịch (xuất Excel). */
  operatorName?: string | null; // Cursor - invoice-staff-display - 24/12/2026
};

export type InvoiceExportPage = {
  items: InvoiceExportRow[];
  /** Total documents matching filters (before export limit). */
  total: number;
  limit: number;
  offset: number;
  /** Documents actually included in this export (after limit). */
  exportedDocuments?: number;
};

export type InvoiceVoucher = {
  code: string;
  name: string;
  /** Dòng sản phẩm áp dụng (Option 2/3); null khi giảm trên tổng đơn. */
  targetSku: string | null;
  targetName: string | null;
  discountDong: number;
};

export type InvoiceDetail = {
  id: string;
  invoiceNo: string;
  saleId: string;
  status: string;
  totalDong: number;
  paidDong: number;
  remainingDong: number;
  dueDate: string | null;
  paymentStatus: PaymentStatus;
  issuedAt: string;
  actorEmail: string;
  saleNo: string;
  saleStatus: string;
  paymentMethod: string;
  note: string | null;
  customerName: string;
  customerPhone: string;
  customerAddress: string | null;
  customerCitizenId: string | null;
  customerDateOfBirth: string | null;
  customerNo: string | null;
  isWalkIn: boolean;
  lines: InvoiceLine[];
  charges: InvoiceCharge[];
  /** P18: voucher đã áp dụng (snapshot lúc bán). */
  vouchers?: InvoiceVoucher[];
  payments: SalePaymentRecord[];
  transactionType: "SALE" | "PREORDER" | "DEPOSIT";
  fulfillmentStatus: string;
  pickupDueAt: string | null;
  operatorStaffId: string | null;
  operatorName: string | null;
  depositWorkflowStatus: string | null;
  depositAgreementNo: string | null;
  depositSlipNo: string | null;
  deliveryReceiptNo: string | null;
  voidedAt: string | null;
  voidedBy: string | null;
  voidReason: string | null;
  /** P14: HĐ thuộc nhóm đổi — hủy qua pos_void_exchange, không voidInvoice một phía. */
  exchangeGroupId?: string | null;
  /** Flag quỹ NV lúc mở HĐ. */
  employeeFundEnabled?: boolean;
  /** Có ít nhất một YC-THU CONFIRMED của Quỹ tiền. */
  cashFundConfirmed?: boolean;
  branchId?: string | null;
  /** P29: audit quỹ (YC + trả vàng + sở hữu phiên QT). */
  fundAudit?: import("@/modules/fund-cash/fund-audit-types").FundAuditTrail;
};

export type InvoiceCharge = {
  id: string;
  name: string;
  amountDong: number;
  reason: string | null;
};

export type SalePaymentRecord = {
  id: string;
  saleId: string;
  amountDong: number;
  paymentMethod: string;
  paidAt: string;
  actorEmail: string;
  note: string | null;
  receivedByName: string | null;
  receiveAccountKind?: ReceiveAccountKind | null;
  receiveAccountNote?: string | null;
};
