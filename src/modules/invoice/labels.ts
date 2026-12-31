// START - Cursor - tt-label-thu-chi - 22/12/2026
import {
  PAID_LABEL_PURCHASE,
  PAID_LABEL_SALE,
  PAYMENT_LABEL,
  PAYMENT_STATUS_FILTER_LABEL,
  PAYMENT_STATUS_LABEL,
  type PaymentStatus,
  type PaymentStatusFilter,
} from "./types";
// END - Cursor - tt-label-thu-chi - 22/12/2026

export function formatInvoicePhone(phone: string): string {
  if (!phone || phone === "WALKIN") return "";
  if (phone.length === 10) {
    return `${phone.slice(0, 4)} ${phone.slice(4, 7)} ${phone.slice(7)}`;
  }
  if (phone.length === 11) {
    return `${phone.slice(0, 4)} ${phone.slice(4, 7)} ${phone.slice(7)}`;
  }
  return phone;
}

export function formatChi(weightChi: number): string {
  return `${weightChi.toLocaleString("vi-VN", { maximumFractionDigits: 4 })} chỉ`;
}

/** Calendar parts of an issued timestamp in Asia/Ho_Chi_Minh (certificate fields). */
export function invoiceIssuedParts(isoDateTime: string): {
  day: string;
  month: string;
  year: string;
  time: string;
} {
  const date = new Date(isoDateTime);
  if (Number.isNaN(date.getTime())) {
    return { day: "", month: "", year: "", time: "" };
  }
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return {
    day: get("day"),
    month: get("month"),
    year: get("year"),
    time: `${get("hour")}:${get("minute")}`,
  };
}

export function invoiceStatusLabel(status: string, saleStatus: string): string {
  if (status === "VOIDED" || saleStatus === "VOIDED") return "Đã hủy";
  if (status === "ISSUED") return "Đã phát hành";
  if (saleStatus === "COMPLETED") return "Đã chốt giao dịch";
  return status;
}

export function fulfillmentLabel(
  transactionType: string | null | undefined,
  fulfillmentStatus: string | null | undefined,
): string {
  if (transactionType === "PREORDER" || transactionType === "DEPOSIT") {
    if (fulfillmentStatus === "FULFILLED") return "Đã trả hàng";
    if (fulfillmentStatus === "CANCELLED") return "Đã hủy đặt";
    if (fulfillmentStatus === "READY") return "Sẵn sàng giao";
    return "Chưa trả hàng";
  }
  // START - Cursor - sale-fulfillment-label - 26/12/2026
  // Flag ON: bán ngay giữ UNFULFILLED đến khi quỹ vàng xác nhận giao.
  if (fulfillmentStatus === "CANCELLED") return "Đã hủy";
  if (!fulfillmentStatus || fulfillmentStatus === "DELIVERED" || fulfillmentStatus === "FULFILLED") {
    return "Đã giao";
  }
  return "Chưa giao";
  // END - Cursor - sale-fulfillment-label - 26/12/2026
}

export function transactionTypeLabel(transactionType: string | null | undefined): string {
  if (transactionType === "PREORDER" || transactionType === "DEPOSIT") return "Đặt hàng";
  return "Bán ngay";
}

export function documentTypeLabel(type: string | null | undefined): string {
  if (type === "PURCHASE_FROM_CUSTOMER") return "Mua từ khách";
  if (type === "STOCK_RECEIPT") return "Nhập hàng";
  return "Bán cho khách";
}

export function paymentLabel(method: string): string {
  return PAYMENT_LABEL[method] ?? method;
}

export function paymentBadgeClass(method: string): string {
  if (method === "CASH") {
    return "bg-[var(--tlkv-green-soft)] text-[var(--tlkv-green)]";
  }
  if (method === "TRANSFER") {
    return "bg-[var(--tlkv-blue-soft)] text-[var(--tlkv-blue)]";
  }
  if (method === "CARD") {
    return "bg-[var(--tlkv-amber-soft)] text-[var(--tlkv-amber)]";
  }
  if (method === "MIXED") {
    return "bg-[var(--tlkv-violet-soft)] text-[var(--tlkv-violet)]";
  }
  return "bg-[var(--tlkv-slate-soft)] text-[var(--tlkv-slate)]";
}

// START - Cursor - tt-label-thu-chi - 22/12/2026
/** Money-out documents (mua từ khách / nhập hàng / BUY row) read "Đã thanh toán"; sales read "Đã thu tiền". */
export function isMoneyOutDocument(documentType: string | null | undefined): boolean {
  return (
    documentType === "PURCHASE_FROM_CUSTOMER" ||
    documentType === "STOCK_RECEIPT" ||
    documentType === "BUY"
  );
}

export function paymentStatusLabel(
  status: PaymentStatus | string,
  documentType?: string | null,
): string {
  if (status === "VOIDED") return "Đã hủy hóa đơn";
  if (status === "PAID") {
    return isMoneyOutDocument(documentType) ? PAID_LABEL_PURCHASE : PAID_LABEL_SALE;
  }
  return PAYMENT_STATUS_LABEL[status as PaymentStatus] ?? status;
}

export function paymentStatusFilterLabel(status: PaymentStatus | "VOIDED" | string): string {
  return PAYMENT_STATUS_FILTER_LABEL[status as PaymentStatusFilter] ?? status;
}
// END - Cursor - tt-label-thu-chi - 22/12/2026

/** Display status: amounts win over a stale PAID flag. */
export function effectivePaymentStatus(
  status: PaymentStatus | string,
  remainingDong: number,
  dueDate: string | null,
  todayIso = new Date().toISOString().slice(0, 10),
  paidDong?: number,
): PaymentStatus {
  if (remainingDong > 0 && dueDate && dueDate < todayIso) return "OVERDUE";
  if (remainingDong <= 0) return "PAID";
  if ((paidDong ?? 0) <= 0) return "UNPAID";
  if (status === "UNPAID" || status === "PARTIALLY_PAID" || status === "OVERDUE") {
    return status;
  }
  return "PARTIALLY_PAID";
}

export function paymentStatusBadgeClass(status: PaymentStatus | string): string {
  if (status === "PAID") {
    return "bg-[var(--tlkv-green-soft)] text-[var(--tlkv-green)]";
  }
  if (status === "PARTIALLY_PAID") {
    return "bg-[var(--tlkv-amber-soft)] text-[var(--tlkv-amber)]";
  }
  if (status === "OVERDUE" || status === "VOIDED") {
    return "bg-[var(--tlkv-red-soft)] text-[var(--tlkv-red)]";
  }
  if (status === "UNPAID") {
    return "bg-[var(--tlkv-slate-soft)] text-[var(--tlkv-slate)]";
  }
  return "bg-[var(--tlkv-slate-soft)] text-[var(--tlkv-slate)]";
}

/** Customer req §7: aggregate from payment × gold delivery (not staff-picked). */
export type InvoiceLifecycleStatus =
  | "PARTIAL"
  | "AWAITING_GOLD"
  | "AWAITING_PAYMENT"
  | "COMPLETED";

export function isPaymentSettled(
  remainingDong: number,
  paymentStatus?: PaymentStatus | string,
): boolean {
  if (remainingDong <= 0) return true;
  return paymentStatus === "PAID";
}

export function isGoldDelivered(
  transactionType: string | null | undefined,
  fulfillmentStatus: string | null | undefined,
): boolean {
  if (fulfillmentStatus === "CANCELLED") return false;
  if (fulfillmentStatus === "UNFULFILLED" || fulfillmentStatus === "READY") return false;
  if (transactionType === "PREORDER" || transactionType === "DEPOSIT") {
    return fulfillmentStatus === "FULFILLED";
  }
  // Immediate sale / delivered default
  if (!fulfillmentStatus || fulfillmentStatus === "DELIVERED" || fulfillmentStatus === "FULFILLED") {
    return true;
  }
  return false;
}

export function invoiceLifecycleStatus(
  remainingDong: number,
  transactionType: string | null | undefined,
  fulfillmentStatus: string | null | undefined,
  paymentStatus?: PaymentStatus | string,
): InvoiceLifecycleStatus {
  const paid = isPaymentSettled(remainingDong, paymentStatus);
  const delivered = isGoldDelivered(transactionType, fulfillmentStatus);
  if (paid && delivered) return "COMPLETED";
  if (paid && !delivered) return "AWAITING_GOLD";
  if (!paid && delivered) return "AWAITING_PAYMENT";
  return "PARTIAL";
}

export function invoiceLifecycleLabel(status: InvoiceLifecycleStatus): string {
  switch (status) {
    case "PARTIAL":
      return "Thanh toán một phần";
    case "AWAITING_GOLD":
      return "Đặt hàng / Chờ giao hàng";
    case "AWAITING_PAYMENT":
      return "Chưa thanh toán đủ";
    case "COMPLETED":
      return "Hoàn thành";
  }
}

export function invoiceLifecycleBadgeClass(status: InvoiceLifecycleStatus): string {
  if (status === "COMPLETED") {
    return "bg-[var(--tlkv-green-soft)] text-[var(--tlkv-green)]";
  }
  if (status === "AWAITING_GOLD") {
    return "bg-[var(--tlkv-amber-soft)] text-[var(--tlkv-amber)]";
  }
  if (status === "AWAITING_PAYMENT") {
    return "bg-[var(--tlkv-red-soft)] text-[var(--tlkv-red)]";
  }
  return "bg-[var(--tlkv-slate-soft)] text-[var(--tlkv-slate)]";
}

/** Incomplete = not fully paid+delivered; may still collect payment / fulfill. */
export function isInvoiceIncomplete(status: InvoiceLifecycleStatus): boolean {
  return status !== "COMPLETED";
}

/** Req: in hóa đơn bán hàng only after deposit handover is confirmed. Full-pay sales stay printable.
 * PO 2026-12-26: Flag quỹ ON — ẩn In hóa đơn khi HĐ chưa hoàn thành và Quỹ tiền chưa xác nhận YC-THU.
 */
export function canPrintSalesInvoice(input: {
  depositWorkflowStatus?: string | null;
  fulfillmentStatus?: string | null;
  employeeFundEnabled?: boolean;
  cashFundConfirmed?: boolean;
  invoiceCompleted?: boolean;
}): boolean {
  const workflow = input.depositWorkflowStatus;
  const depositOk = !workflow || workflow === "COMPLETED" || input.fulfillmentStatus === "FULFILLED";
  if (!depositOk) return false;
  // START - Cursor - invoice-print-after-cash-confirm - 26/12/2026
  if (!input.employeeFundEnabled) return true;
  if (input.invoiceCompleted) return true;
  return Boolean(input.cashFundConfirmed);
  // END - Cursor - invoice-print-after-cash-confirm - 26/12/2026
}

/** PO 2026-12-31: in HĐ bán ngay đã thu đủ nhưng chưa trả vàng → cảnh báo quỹ vàng, rồi vẫn in. */
export function invoicePrintNeedsGoldFundWarning(input: {
  allowSalesInvoicePrint: boolean;
  voided: boolean;
  transactionType: string | null | undefined;
  fulfillmentStatus: string | null | undefined;
  remainingDong: number;
  paymentStatus?: PaymentStatus | string | null;
  employeeFundEnabled?: boolean;
}): boolean {
  if (!input.allowSalesInvoicePrint || input.voided) return false;
  if (!input.employeeFundEnabled) return false;
  if (input.transactionType !== "SALE") return false;
  if (!isPaymentSettled(input.remainingDong, input.paymentStatus ?? undefined)) return false;
  return !isGoldDelivered(input.transactionType, input.fulfillmentStatus);
}

export function invoiceGoldFundPrintWarning(invoiceNo: string): string {
  return `Yêu cầu quỹ vàng xác nhận trả vàng với hóa đơn ${invoiceNo}`;
}

/** FR-03: note non-empty (after trim) ⇒ cần theo dõi. No separate status column. */
export function invoiceNeedsFollowUp(note: string | null | undefined): boolean {
  return Boolean(note && note.trim().length > 0);
}

export function receiveAccountKindLabel(kind: string | null | undefined): string {
  if (kind === "COMPANY") return "TK công ty";
  if (kind === "PERSONAL") return "TK cá nhân";
  return "";
}

export function truncateInvoiceNote(note: string, max = 48): string {
  const trimmed = note.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max - 1)}…`;
}
