"use server";

// START - ECO0692_ANHNT - P21 processing - 24/12/2026
import { revalidatePath } from "next/cache";
import {
  assertAdminWrite,
  assertProcessingFacility,
  assertProcessingReader,
} from "@/shared/auth/assert";
import {
  actionFail,
  actionOk,
  formatActionError,
  type ActionResult,
} from "@/shared/lib/action-result";
import { createServerSupabase } from "@/shared/supabase/server";
import type {
  ProcessingDraftLine,
  ProcessingDraftLineKind,
  ProcessingFacilityReceiver,
  ProcessingHistoryList,
  ProcessingListScope,
  ProcessingOrderDetail,
  ProcessingOrderStatus,
  ProcessingOrderSummary,
  ProcessingWorkspaceCounts,
} from "./processing-types";
import type { StockRow } from "./types";

function revalidateProcessing() {
  revalidatePath("/inventory/processing");
  revalidatePath("/inventory/processing/history");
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
    targetBranchId: raw.targetBranchId ? String(raw.targetBranchId) : null,
    pendingInboundAt: raw.pendingInboundAt ? String(raw.pendingInboundAt) : null,
  };
}

function mapDraftLine(raw: Record<string, unknown>): ProcessingDraftLine {
  return {
    id: String(raw.id),
    lineKind: String(raw.lineKind) as ProcessingDraftLineKind,
    targetBranchId: raw.targetBranchId ? String(raw.targetBranchId) : null,
    targetSkuId: raw.targetSkuId ? String(raw.targetSkuId) : null,
    sourceOutLineId: raw.sourceOutLineId ? String(raw.sourceOutLineId) : null,
    newProductJson:
      raw.newProductJson && typeof raw.newProductJson === "object"
        ? (raw.newProductJson as Record<string, unknown>)
        : null,
    quantity: Number(raw.quantity ?? 0),
    weightChi: Number(raw.weightChi ?? 0),
    totalChi: Number(raw.totalChi ?? 0),
    costPriceDong: Number(raw.costPriceDong ?? 0),
    laborDong: Number(raw.laborDong ?? 0),
    productName: raw.productName ? String(raw.productName) : null,
    brandName: raw.brandName ? String(raw.brandName) : null,
    sortOrder: Number(raw.sortOrder ?? 0),
  };
}

function mapDetail(raw: Record<string, unknown>): ProcessingOrderDetail {
  return {
    ...mapSummary(raw),
    closedBy: raw.closedBy ? String(raw.closedBy) : null,
    voidedBy: raw.voidedBy ? String(raw.voidedBy) : null,
    voidReason: raw.voidReason ? String(raw.voidReason) : null,
    sourceBranchId: raw.sourceBranchId ? String(raw.sourceBranchId) : null,
    facilityBranchId: raw.facilityBranchId ? String(raw.facilityBranchId) : null,
    facilityReceiverStaffId: raw.facilityReceiverStaffId
      ? String(raw.facilityReceiverStaffId)
      : null,
    facilityReceiverEmail: raw.facilityReceiverEmail ? String(raw.facilityReceiverEmail) : null,
    facilityReceiverFullName: raw.facilityReceiverFullName
      ? String(raw.facilityReceiverFullName)
      : null,
    shippedBy: raw.shippedBy ? String(raw.shippedBy) : null,
    confirmedBy: raw.confirmedBy ? String(raw.confirmedBy) : null,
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
    draftLines: ((raw.draftLines ?? []) as Array<Record<string, unknown>>).map(mapDraftLine),
  };
}

export async function listProcessingOrders(
  status?: ProcessingOrderStatus | "",
  limit = 50,
  offset = 0,
  scope: ProcessingListScope = "SOURCE",
): Promise<ActionResult<{ items: ProcessingOrderSummary[]; total: number }>> {
  try {
    await assertProcessingReader();
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_list_processing_orders", {
      p_status: status || null,
      p_limit: limit,
      p_offset: offset,
      p_scope: scope,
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
    await assertProcessingReader();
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

export async function getProcessingWorkspaceCounts(): Promise<
  ActionResult<ProcessingWorkspaceCounts>
> {
  try {
    await assertProcessingReader();
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_processing_workspace_counts");
    if (error) return actionFail(error.message || "Không đọc được số phiếu gia công.");
    const row = (data ?? {}) as Record<string, unknown>;
    return actionOk({
      atFacility: Number(row.atFacility ?? 0),
      pendingInbound: Number(row.pendingInbound ?? 0),
    });
  } catch (err) {
    return actionFail(formatActionError(err, "Không đọc được số phiếu gia công."));
  }
}

function mapProcessingBranchStockRow(r: Record<string, unknown>): StockRow {
  const measuredRaw = r.measuredWeightChi;
  const measuredWeightChi =
    measuredRaw != null && Number.isFinite(Number(measuredRaw)) && Number(measuredRaw) > 0
      ? Number(measuredRaw)
      : null;
  return {
    skuId: String(r.skuId),
    sku: String(r.sku),
    name: String(r.name),
    quantity: Number(r.quantity ?? 0),
    weightChi: Number(r.weightChi ?? 0),
    measuredWeightChi,
    unitPriceDong: null,
    lastCostDong: null,
    imageUrl: r.imageUrl ? String(r.imageUrl) : null,
    category: r.category ? String(r.category) : "Khác",
    brandId: r.brandId ? String(r.brandId) : null,
    brandName: r.brandName ? String(r.brandName) : null,
    productTypeId: r.productTypeId ? String(r.productTypeId) : null,
    metalClass: r.metalClass ? String(r.metalClass) : null,
    isMarketGold: Boolean(r.isMarketGold),
    marketPurityClass: r.marketPurityClass ? String(r.marketPurityClass) : null,
  };
}

export async function listProcessingStockAtBranch(
  branchId: string,
): Promise<ActionResult<StockRow[]>> {
  try {
    await assertProcessingFacility();
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_list_processing_target_stock", {
      p_branch_id: branchId,
    });
    if (error) return actionFail(error.message || "Không tải được tồn cơ sở đích.");
    const rows = (Array.isArray(data) ? data : []) as Array<Record<string, unknown>>;
    return actionOk(rows.map(mapProcessingBranchStockRow));
  } catch (err) {
    return actionFail(formatActionError(err, "Không tải được tồn cơ sở đích."));
  }
}

export async function listProcessingFacilityReceivers(): Promise<
  ActionResult<ProcessingFacilityReceiver[]>
> {
  try {
    await assertAdminWrite();
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_list_processing_facility_receivers");
    if (error) return actionFail(error.message || "Không tải được danh sách tiếp nhận xưởng.");
    const rows = (Array.isArray(data) ? data : []) as Array<Record<string, unknown>>;
    return actionOk(
      rows.map((r) => ({
        id: String(r.id),
        email: String(r.email),
        fullName: String(r.fullName ?? r.email),
      })),
    );
  } catch (err) {
    return actionFail(formatActionError(err, "Không tải được danh sách tiếp nhận xưởng."));
  }
}

export async function listProcessingHistory(input?: {
  status?: ProcessingOrderStatus | "";
  limit?: number;
  offset?: number;
  scope?: "ADMIN" | "FACILITY";
}): Promise<ActionResult<ProcessingHistoryList>> {
  try {
    await assertProcessingReader();
    const supabase = await createServerSupabase();
    const scope = input?.scope ?? "ADMIN";
    const { data, error } = await supabase.rpc("pos_list_processing_history", {
      p_status: input?.status || null,
      p_limit: input?.limit ?? 200,
      p_offset: input?.offset ?? 0,
      p_scope: scope,
    });
    if (error) return actionFail(error.message || "Không tải được lịch sử gia công.");
    const payload = (data ?? {}) as { items?: Array<Record<string, unknown>>; total?: number };
    const items = (payload.items ?? []).map((raw) => ({
      ...mapDetail(raw),
      sourceBranchName: raw.sourceBranchName ? String(raw.sourceBranchName) : null,
      targetBranchName: raw.targetBranchName ? String(raw.targetBranchName) : null,
    }));
    return actionOk({
      total: Number(payload.total ?? 0),
      items,
    });
  } catch (err) {
    return actionFail(formatActionError(err, "Không tải được lịch sử gia công."));
  }
}

export async function createProcessingOut(input: {
  lines: Array<{ skuId: string; quantity: number }>;
  note: string;
  facilityReceiverStaffId: string;
}): Promise<ActionResult<ProcessingOrderDetail>> {
  try {
    await assertAdminWrite();
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_create_processing_out", {
      p_lines: input.lines,
      p_note: input.note,
      p_facility_receiver_staff_id: input.facilityReceiverStaffId,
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

export async function saveProcessingDraft(input: {
  gcNo: string;
  lines: Array<{
    lineKind: ProcessingDraftLineKind;
    targetBranchId: string;
    targetSkuId?: string;
    sourceOutLineId?: string;
    newProductJson?: Record<string, unknown>;
    quantity: number;
    weightChi: number;
    costPriceDong: number;
    laborDong: number;
  }>;
}): Promise<ActionResult<ProcessingOrderDetail>> {
  try {
    await assertProcessingFacility();
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_processing_draft_upsert", {
      p_gc_no: input.gcNo.trim(),
      p_lines: input.lines,
    });
    if (error) return actionFail(error.message || "Không lưu được dòng trả gia công.");
    if (!data) return actionFail("Không lưu được dòng trả gia công.");
    revalidateProcessing();
    return actionOk(mapDetail(data as Record<string, unknown>));
  } catch (err) {
    return actionFail(formatActionError(err, "Không lưu được dòng trả gia công."));
  }
}

export async function shipProcessingInbound(input: {
  gcNo: string;
  targetBranchId: string;
}): Promise<ActionResult<ProcessingOrderDetail>> {
  try {
    await assertProcessingFacility();
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_processing_ship_inbound", {
      p_gc_no: input.gcNo.trim(),
      p_target_branch_id: input.targetBranchId,
    });
    if (error) return actionFail(error.message || "Không gửi được phiếu về cơ sở.");
    if (!data) return actionFail("Không gửi được phiếu về cơ sở.");
    revalidateProcessing();
    return actionOk(mapDetail(data as Record<string, unknown>));
  } catch (err) {
    return actionFail(formatActionError(err, "Không gửi được phiếu về cơ sở."));
  }
}

export async function confirmProcessingInbound(
  gcNo: string,
): Promise<ActionResult<ProcessingOrderDetail>> {
  try {
    await assertAdminWrite();
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_processing_confirm_inbound", {
      p_gc_no: gcNo.trim(),
    });
    if (error) return actionFail(error.message || "Không xác nhận được nhập kho.");
    if (!data) return actionFail("Không xác nhận được nhập kho.");
    revalidateProcessing();
    return actionOk(mapDetail(data as Record<string, unknown>));
  } catch (err) {
    return actionFail(formatActionError(err, "Không xác nhận được nhập kho."));
  }
}
// END - ECO0692_ANHNT - P21 processing - 24/12/2026