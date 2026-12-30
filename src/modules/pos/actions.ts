"use server";

import { revalidatePath } from "next/cache";
import { canMutateAdminData } from "@/shared/auth/permissions";
import { getPosSession } from "@/shared/auth/session";
import {
  actionFail,
  formatActionError,
  runAction,
  type ActionResult,
} from "@/shared/lib/action-result";
import { createServerSupabase } from "@/shared/supabase/server";
import { mapHeldOrderDetail, mapHeldOrderList } from "./heldOrderMap";
import type { HeldOrderDetail, HeldOrderListResult } from "./types";

type SaleResult = {
  ok: boolean;
  invoice_no: string;
  sale_no: string;
  total_dong: number;
  paid_dong: number;
  remaining_dong: number;
  payment_status: string;
  due_date: string | null;
  status: string;
  transaction_type?: string;
  fulfillment_status?: string;
  pickup_due_at?: string | null;
  sale_id?: string;
  deposit_workflow_status?: string | null;
  fund_request_codes?: string[];
};

/** Prefer Result over throw — production strips Server Action error messages (React #441). */
export type CompleteSaleActionResult =
  | { ok: true; sale: SaleResult }
  | { ok: false; message: string };

type CompleteSaleInput = {
  customerId: string;
  customerName: string;
  customerPhone: string;
  paymentMethod: "CASH" | "TRANSFER" | "CARD" | "MIXED";
  paymentSplits?: Array<{
    method: "CASH" | "TRANSFER";
    amount_dong: number;
    receive_account_kind?: "COMPANY" | "PERSONAL" | null;
    receive_account_note?: string | null;
  }>;
  note?: string;
  idempotencyKey?: string;
  paidDong?: number | null;
  dueDate?: string | null;
  charges?: Array<{ name: string; amount_dong: number; reason?: string }>;
  operatorStaffId?: string | null;
  pickupDueAt?: string | null;
  vouchers?: Array<{
    voucher_id: string;
    target_sku_id?: string | null;
    actual_discount_dong: number;
    items?: Array<{ target_sku_id: string; actual_discount_dong: number }>; // Cursor - p18-voucher-type2-type4 - 24/12/2026
  }>;
  items: Array<{
    sku_id: string;
    quantity: number;
    price_adjustment_per_chi?: number;
    /** Số lượng đá (viên) + đơn giá đá / viên khi bán; server tính thành tiền đá. Omit = mặc định SKU. */
    stone_quantity?: number;
    stone_unit_price_dong?: number;
    /** Chỉ dùng cho SKU cũ có tiền đá nhập tay (chưa có số lượng + đơn giá). */
    stone_price_dong?: number;
    labor_adjust_dong?: number;
  }>;
};

function rpcSalePayload(input: CompleteSaleInput) {
  return {
    p_customer_id: input.customerId,
    p_customer_name: input.customerName,
    p_customer_phone: input.customerPhone,
    p_payment_method: input.paymentMethod === "MIXED" ? "CASH" : input.paymentMethod,
    p_payment_splits: input.paymentSplits ?? null,
    p_note: input.note || null,
    p_items: input.items,
    p_paid_dong: input.paidDong ?? null,
    p_due_date: input.dueDate || null,
    p_charges: input.charges ?? [],
    p_operator_staff_id: input.operatorStaffId || null,
    p_pickup_due_at: input.pickupDueAt || null,
    ...(input.vouchers && input.vouchers.length > 0 ? { p_vouchers: input.vouchers } : {}),
  };
}

export async function completeSale(input: CompleteSaleInput): Promise<CompleteSaleActionResult> {
  try {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_complete_sale", {
      p_idempotency_key: input.idempotencyKey || crypto.randomUUID(),
      ...rpcSalePayload(input),
    });
    if (error) {
      return {
        ok: false,
        message: formatActionError(error.message, "Thanh toán hoặc phát hành hóa đơn thất bại."),
      };
    }
    const sale = data as SaleResult;
    // P10 §5.3: sau In phiếu / tạo YC → UNPAID đến khi QT confirm.
    const saleId = (sale as { sale_id?: string }).sale_id;
    if (saleId) {
      const { error: markError } = await supabase.rpc("pos_employee_fund_mark_awaiting_payment", {
        p_source_type: "sale",
        p_source_id: saleId,
      }); // Cursor - invoice-collect-wait-yc-confirm - 26/12/2026
      if (markError) {
        return {
          ok: false,
          message: formatActionError(markError.message, "Không chuyển được đơn sang chờ thanh toán."),
        };
      }
    }
    revalidatePath("/inventory");
    revalidatePath("/invoices");
    revalidatePath("/customers");
    return { ok: true, sale };
  } catch (err) {
    return {
      ok: false,
      message: formatActionError(err, "Thanh toán hoặc phát hành hóa đơn thất bại."),
    };
  }
}

export async function saveHeldOrder(input: {
  customerId: string;
  paymentMethod: "CASH" | "TRANSFER" | "CARD";
  note?: string;
  heldOrderId?: string | null;
  items: Array<{ sku_id: string; quantity: number; price_adjustment_per_chi?: number }>;
}): Promise<ActionResult<HeldOrderDetail>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_save_held_order", {
      p_items: input.items,
      p_customer_id: input.customerId,
      p_payment_method: input.paymentMethod,
      p_note: input.note || null,
      p_held_order_id: input.heldOrderId || null,
    });
    if (error) throw new Error(error.message);
    revalidatePath("/pos");
    return mapHeldOrderDetail(data);
  }, "Lưu đơn thất bại. Giỏ hàng vẫn giữ nguyên.");
}

export async function fetchHeldOrders(): Promise<ActionResult<HeldOrderListResult>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_list_held_orders");
    if (error) throw new Error(error.message);
    return mapHeldOrderList(data);
  }, "Không tải được danh sách đơn lưu.");
}

export async function getHeldOrder(id: string): Promise<ActionResult<HeldOrderDetail>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_get_held_order", { p_id: id });
    if (error) throw new Error(error.message);
    return mapHeldOrderDetail(data);
  }, "Không tải được chi tiết đơn lưu.");
}

export async function cancelHeldOrder(
  id: string,
): Promise<ActionResult<{ ok: boolean; holdNo: string }>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_cancel_held_order", { p_id: id });
    if (error) throw new Error(error.message);
    revalidatePath("/pos");
    const payload = data as { ok?: boolean; hold_no?: string };
    return { ok: payload.ok !== false, holdNo: payload.hold_no ?? "" };
  }, "Hủy đơn lưu thất bại.");
}

export async function completeHeldSale(
  input: CompleteSaleInput & { heldOrderId: string },
): Promise<CompleteSaleActionResult> {
  try {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_complete_held_sale", {
      p_held_order_id: input.heldOrderId,
      p_idempotency_key: input.idempotencyKey || crypto.randomUUID(),
      ...rpcSalePayload(input),
    });
    if (error) {
      return {
        ok: false,
        message: formatActionError(error.message, "Thanh toán hoặc phát hành hóa đơn thất bại."),
      };
    }
    const sale = data as SaleResult;
    const saleId = (sale as { sale_id?: string }).sale_id;
    if (saleId) {
      const { error: markError } = await supabase.rpc("pos_employee_fund_mark_awaiting_payment", {
        p_source_type: "sale",
        p_source_id: saleId,
      }); // Cursor - invoice-collect-wait-yc-confirm - 26/12/2026
      if (markError) {
        return {
          ok: false,
          message: formatActionError(markError.message, "Không chuyển được đơn sang chờ thanh toán."),
        };
      }
    }
    revalidatePath("/inventory");
    revalidatePath("/invoices");
    revalidatePath("/customers");
    return { ok: true, sale };
  } catch (err) {
    return {
      ok: false,
      message: formatActionError(err, "Thanh toán hoặc phát hành hóa đơn thất bại."),
    };
  }
}

/** Fresh stock only — never cache. Call on POS tab focus / enter. */
export async function refreshPosStock(
  skuIds?: string[],
): Promise<ActionResult<Record<string, number>>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_list_sku_stock", {
      p_sku_ids: skuIds?.length ? skuIds : null,
    });
    if (error) throw new Error(error.message);
    const items = (
      data as { items?: Array<{ sku_id: string; quantity: number | string }> } | null
    )?.items;
    const map: Record<string, number> = {};
    for (const row of items ?? []) {
      map[row.sku_id] = Number(row.quantity ?? 0);
    }
    return map;
  }, "Không tải được số lượng tồn hiện tại.");
}

export async function fulfillPreorder(input: {
  saleId: string;
  operatorStaffId?: string | null;
  idempotencyKey?: string;
}): Promise<
  ActionResult<{ fulfillmentStatus: string; remainingDong: number; paymentStatus: string }>
> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_fulfill_preorder", {
      p_sale_id: input.saleId,
      p_idempotency_key: input.idempotencyKey || crypto.randomUUID(),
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

export async function cancelPreorder(input: {
  saleId: string;
  reason?: string;
  idempotencyKey?: string;
}): Promise<ActionResult<{ fulfillmentStatus: string }>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_cancel_preorder", {
      p_sale_id: input.saleId,
      p_idempotency_key: input.idempotencyKey || crypto.randomUUID(),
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

/** After In phiếu (complete_sale Flag ON): load YC-THU for A4 print (QV gold OK). */
export async function loadSaleFundRequestForPrint(
  saleId: string,
): Promise<ActionResult<import("@/modules/fund-cash/types").CashRequestRow>> {
  return runAction(async () => {
    const { getCashRequestBySource } = await import("@/modules/fund-cash/query");
    return getCashRequestBySource({
      sourceType: "sale",
      sourceId: saleId,
      kind: "THU",
    });
  }, "Không tải phiếu YC-THU để in được.");
}

/** P25/P29: Quỹ vàng / Quỹ tiền (phiên mở) / Admin — hủy YC thu PENDING từ «Đơn đã lưu». */
export async function rejectAwaitingSaleYc(input: {
  saleId: string;
  reason: string;
}): Promise<ActionResult<{ code: string; invoiceNo: string | null }>> {
  return runAction(async () => {
    const session = await getPosSession();
    if (!session) throw new Error("Forbidden");

    const { getCashFundState } = await import("@/modules/fund-cash/main-sub/query");
    const { canOpenEmployeeGoldModule } = await import("@/modules/fund-gold/query");
    const fund = await getCashFundState();
    const gold = await canOpenEmployeeGoldModule();
    const hasFundSession = fund?.mySession?.status === "ACTIVE";
    const goldStaffCanReject = Boolean(gold.allowed && gold.access.staffAccountId);
    if (!canMutateAdminData(session.role) && !hasFundSession && !goldStaffCanReject) {
      throw new Error("Forbidden");
    }

    const reason = input.reason?.trim() ?? "";
    if (!reason) throw new Error("Hủy YC bắt buộc nhập lý do.");

    const { getCashRequestBySource } = await import("@/modules/fund-cash/query");
    const { rejectCashRequest } = await import("@/modules/fund-cash/actions");
    const yc = await getCashRequestBySource({
      sourceType: "sale",
      sourceId: input.saleId,
      kind: "THU",
    });
    if (yc.status !== "PENDING") {
      const who =
        yc.status === "CONFIRMED"
          ? yc.confirmedByEmail || "máy khác"
          : yc.rejectedByEmail || "máy khác";
      const did = yc.status === "CONFIRMED" ? "xác nhận thanh toán" : "hủy";
      throw new Error(
        `${yc.code} đã được ${who} ${did}. Tải lại trang để lấy dữ liệu mới nhất.`,
      );
    }

    const res = await rejectCashRequest({ requestId: yc.id, reason });
    if (!res.ok) throw new Error(res.message);

    revalidatePath("/pos");
    revalidatePath("/invoices");
    revalidatePath("/fund-cash");
    revalidatePath("/fund-gold");
    return { code: res.data.code, invoiceNo: yc.sourceCode ?? null };
  }, "Không hủy được yêu cầu thu.");
}

/** P14 — Bán đổi dùng cùng RPC atomic với Mua đổi (contract purchase). */
export async function completeExchangeAction(
  input: Parameters<typeof import("@/modules/purchase/actions").completeExchange>[0],
): Promise<import("@/shared/lib/action-result").ActionResult<
  import("@/modules/purchase/types").CompleteExchangeResult
>> {
  const { completeExchange } = await import("@/modules/purchase/actions");
  return completeExchange(input);
}

export { actionFail, formatActionError };
