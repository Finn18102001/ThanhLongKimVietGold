"use server";

// START - ECO0692_ANHNT - P21 processing - 24/12/2026
import { revalidatePath } from "next/cache";
import { assertAdminWrite } from "@/shared/auth/assert";
import {
  actionFail,
  actionOk,
  formatActionError,
  type ActionResult,
} from "@/shared/lib/action-result";
import { createServerSupabase } from "@/shared/supabase/server";
import type {
  ProcessingOrderDetail,
  ProcessingOrderStatus,
  ProcessingOrderSummary,
} from "./processing-types";

function revalidateProcessing() {
  revalidatePath("/inventory/processing");
  revalidatePath("/inventory");
  revalidatePath("/inventory/history");
  revalidatePath("/pos");
}

function mapSummary(raw: Record<string, unknown>): ProcessingOrderSummary {
  return {
    id: String(raw.id),
    gcNo: String(raw.gcNo),
    status: String(raw.status) as ProcessingOrderStatus,
    note: String(raw.note ?? ""),
    totalOutQty: Number(raw.totalOutQty ?? 0),
    totalOutChi: Number(raw.totalOutChi ?? 0),
    totalReturnQty: Number(raw.totalReturnQty ?? 0),
    totalReturnChi: Number(raw.totalReturnChi ?? 0),
    lossChi: Number(raw.lossChi ?? 0),
    actorEmail: String(raw.actorEmail ?? ""),
    createdAt: String(raw.createdAt),
    closedAt: raw.closedAt ? String(raw.closedAt) : null,
    voidedAt: raw.voidedAt ? String(raw.voidedAt) : null,
  };
}

function mapDetail(raw: Record<string, unknown>): ProcessingOrderDetail {
  return {
    ...mapSummary(raw),
    closedBy: raw.closedBy ? String(raw.closedBy) : null,
    voidedBy: raw.voidedBy ? String(raw.voidedBy) : null,
    voidReason: raw.voidReason ? String(raw.voidReason) : null,
    outLines: ((raw.outLines ?? []) as Array<Record<string, unknown>>).map((l) => ({
      id: String(l.id),
      skuId: String(l.skuId),
      sku: String(l.sku),
      productName: String(l.productName),
      brandName: l.brandName ? String(l.brandName) : null,
      quantity: Number(l.quantity ?? 0),
      weightChi: Number(l.weightChi ?? 0),
      totalChi: Number(l.totalChi ?? 0),
    })),
    returnLines: ((raw.returnLines ?? []) as Array<Record<string, unknown>>).map((r) => ({
      id: String(r.id),
      skuId: String(r.skuId),
      sku: String(r.sku),
      productName: String(r.productName),
      brandName: r.brandName ? String(r.brandName) : null,
      quantity: Number(r.quantity ?? 0),
      weightChi: Number(r.weightChi ?? 0),
      totalChi: Number(r.totalChi ?? 0),
      costPriceDong: Number(r.costPriceDong ?? 0),
      laborDong: Number(r.laborDong ?? 0),
    })),
  };
}

export async function listProcessingOrders(
  status?: ProcessingOrderStatus | "",
  limit = 50,
  offset = 0,
): Promise<ActionResult<{ items: ProcessingOrderSummary[]; total: number }>> {
  try {
    await assertAdminWrite();
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_list_processing_orders", {
      p_status: status || null,
      p_limit: limit,
      p_offset: offset,
    });
    if (error) return actionFail(error.message || "Không tải được danh sách phiếu gia công.");
    const payload = (data ?? {}) as { items?: Array<Record<string, unknown>>; total?: number };
    return actionOk({
      items: (payload.items ?? []).map(mapSummary),
      total: Number(payload.total ?? 0),
    });
  } catch (err) {
    return actionFail(formatActionError(err, "Không tải được danh sách phiếu gia công."));
  }
}

export async function getProcessingOrder(
  gcNo: string,
): Promise<ActionResult<ProcessingOrderDetail | null>> {
  try {
    await assertAdminWrite();
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_get_processing_order", {
      p_gc_no: gcNo.trim(),
    });
    if (error) return actionFail(error.message || "Không tải được phiếu gia công.");
    if (!data) return actionOk(null);
    return actionOk(mapDetail(data as Record<string, unknown>));
  } catch (err) {
    return actionFail(formatActionError(err, "Không tải được phiếu gia công."));
  }
}

export async function createProcessingOut(input: {
  lines: Array<{ skuId: string; quantity: number }>;
  note: string;
}): Promise<ActionResult<ProcessingOrderDetail>> {
  try {
    await assertAdminWrite();
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_create_processing_out", {
      p_lines: input.lines,
      p_note: input.note,
    });
    if (error) return actionFail(error.message || "Không tạo được phiếu xuất gia công.");
    if (!data) return actionFail("Không tạo được phiếu xuất gia công.");
    revalidateProcessing();
    return actionOk(mapDetail(data as Record<string, unknown>));
  } catch (err) {
    return actionFail(formatActionError(err, "Không tạo được phiếu xuất gia công."));
  }
}

export async function completeProcessingReturn(input: {
  gcNo: string;
  lines: Array<{ skuId: string; quantity: number; costPriceDong: number; laborDong: number }>;
}): Promise<ActionResult<ProcessingOrderDetail>> {
  try {
    await assertAdminWrite();
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_complete_processing_return", {
      p_gc_no: input.gcNo.trim(),
      p_lines: input.lines,
    });
    if (error) return actionFail(error.message || "Không lưu được phiếu nhập trả gia công.");
    if (!data) return actionFail("Không lưu được phiếu nhập trả gia công.");
    revalidateProcessing();
    return actionOk(mapDetail(data as Record<string, unknown>));
  } catch (err) {
    return actionFail(formatActionError(err, "Không lưu được phiếu nhập trả gia công."));
  }
}

export async function voidProcessingOrder(
  gcNo: string,
  reason: string,
): Promise<ActionResult<ProcessingOrderDetail>> {
  try {
    await assertAdminWrite();
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_void_processing_order", {
      p_gc_no: gcNo.trim(),
      p_reason: reason,
    });
    if (error) return actionFail(error.message || "Không hủy được phiếu gia công.");
    if (!data) return actionFail("Không hủy được phiếu gia công.");
    revalidateProcessing();
    return actionOk(mapDetail(data as Record<string, unknown>));
  } catch (err) {
    return actionFail(formatActionError(err, "Không hủy được phiếu gia công."));
  }
}
// END - ECO0692_ANHNT - P21 processing - 24/12/2026
