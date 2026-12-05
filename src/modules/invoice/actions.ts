"use server";

import { revalidatePath } from "next/cache";
import {
  actionFail,
  actionFailFromSupabase,
  actionOk,
  formatActionError,
  runAction,
  type ActionResult,
} from "@/shared/lib/action-result";
import { createServerSupabase } from "@/shared/supabase/server";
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
  InvoiceExportPage,
  InvoiceListFilter,
  InvoiceListPage,
  SalePaymentRecord,
} from "./types";
import type { StockReceiptDetail } from "./types-receipt";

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
  if (filter.transactionType || filter.fulfillment || filter.goldDelivery) {
    return listInvoices({
      ...filter,
      documentType: filter.goldDelivery ? "SALE_TO_CUSTOMER" : filter.documentType,
    });
  }
  return listDocuments(filter);
}

export async function exportInvoiceCsv(filter: InvoiceListFilter): Promise<InvoiceExportPage> {
  return exportDocuments(filter);
}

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
