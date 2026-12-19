"use server";

import { revalidatePath } from "next/cache";
import { assertStaffMutate } from "@/shared/auth/assert";
import { runAction, type ActionResult } from "@/shared/lib/action-result";
import { createServerSupabase } from "@/shared/supabase/server";
import { getLabelReprintByMsp, getLabelSku, listPrintHistoryPage, pieceHasLabelPrint } from "./query";
import type {
  LabelHistoryPage,
  LabelHistoryQuery,
  LabelPiece,
  LabelPrintAction,
  LabelSkuOption,
  LabelStockSize,
} from "./types";

export async function fetchPrintHistoryPage(
  query: Partial<LabelHistoryQuery> = {},
): Promise<LabelHistoryPage> {
  return listPrintHistoryPage(query);
}

export async function pieceHasLabelPrintAction(pieceId: string): Promise<boolean> {
  return pieceHasLabelPrint(pieceId);
}

/** History "In lại": load live piece/SKU by MSP to fill print form fields. */
export async function loadLabelReprintByMspAction(msp: string): Promise<{
  piece: LabelPiece | null;
  sku: LabelSkuOption | null;
} | null> {
  await assertStaffMutate();
  return getLabelReprintByMsp(msp);
}

// START - Cursor - label-combined-price-labor - 19/12/2026
/** Đọc lại SKU sau khi ghi công / giá / giá thủ công (tab In tem kiêm nhập kho). */
export async function getLabelSkuAction(skuId: string): Promise<LabelSkuOption | null> {
  await assertStaffMutate();
  return getLabelSku(skuId);
}
// END - Cursor - label-combined-price-labor - 19/12/2026

function revalidateLabelPrint() {
  revalidatePath("/label-print");
}

function mapPiece(row: {
  id: string;
  msp: string;
  barcode: string;
  type_code?: string | null;
  serial_no?: string | null;
  sku_id: string;
  created_at: string;
  created_by: string;
}): LabelPiece {
  return {
    id: row.id,
    msp: row.msp,
    barcode: row.barcode,
    typeCode: String(row.type_code ?? ""),
    serialNo: String(row.serial_no ?? row.msp),
    skuId: row.sku_id,
    createdAt: row.created_at,
    createdBy: row.created_by,
  };
}

export async function listPiecesForSkuAction(skuId: string): Promise<LabelPiece[]> {
  await assertStaffMutate();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("pos_label_pieces")
    .select("id, msp, barcode, type_code, serial_no, sku_id, created_at, created_by")
    .eq("sku_id", skuId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => mapPiece(row));
}

export async function mintLabelPiece(
  skuId: string,
  typeCode = "",
): Promise<{
  id: string;
  msp: string;
  barcode: string;
  typeCode: string;
  serialNo: string;
  skuId: string;
}> {
  await assertStaffMutate();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_mint_label_piece", {
    p_sku_id: skuId,
    p_type_code: typeCode.trim(),
  });
  if (error) throw new Error(error.message);
  const payload = data as {
    id: string;
    msp: string;
    barcode: string;
    sku_id: string;
    type_code?: string;
    serial_no?: string;
  };
  revalidateLabelPrint();
  return {
    id: payload.id,
    msp: payload.msp,
    barcode: payload.barcode,
    typeCode: String(payload.type_code ?? ""),
    serialNo: String(payload.serial_no ?? ""),
    skuId: payload.sku_id,
  };
}

/** Mode mã có sẵn: tạo hoặc tái dùng piece theo type + số SP (chữ+số), không mint sequence. */
export async function ensurePreassignedLabelPiece(
  skuId: string,
  typeCode: string,
  productNumber: string,
): Promise<{
  id: string;
  msp: string;
  barcode: string;
  typeCode: string;
  serialNo: string;
  skuId: string;
  created: boolean;
}> {
  await assertStaffMutate();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_ensure_preassigned_label_piece", {
    p_sku_id: skuId,
    p_type_code: typeCode,
    p_product_number: productNumber,
  });
  if (error) throw new Error(error.message);
  const payload = data as {
    id: string;
    msp: string;
    barcode: string;
    sku_id: string;
    type_code?: string;
    serial_no?: string;
    created?: boolean;
  };
  revalidateLabelPrint();
  return {
    id: payload.id,
    msp: payload.msp,
    barcode: payload.barcode,
    typeCode: String(payload.type_code ?? ""),
    serialNo: String(payload.serial_no ?? ""),
    skuId: payload.sku_id,
    created: Boolean(payload.created),
  };
}

/** Update editable product-type prefix; serial stays immutable. Checks MSP uniqueness. */
export async function setLabelPieceTypeCode(
  pieceId: string,
  typeCode: string,
): Promise<{
  id: string;
  msp: string;
  barcode: string;
  typeCode: string;
  serialNo: string;
}> {
  await assertStaffMutate();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_set_label_piece_type_code", {
    p_piece_id: pieceId,
    p_type_code: typeCode,
  });
  if (error) throw new Error(error.message);
  const payload = data as {
    id: string;
    msp: string;
    barcode: string;
    type_code: string;
    serial_no: string;
  };
  revalidateLabelPrint();
  return {
    id: payload.id,
    msp: payload.msp,
    barcode: payload.barcode,
    typeCode: payload.type_code,
    serialNo: payload.serial_no,
  };
}

export async function recordLabelPrint(input: {
  pieceId: string;
  printQty: number;
  stockSize: LabelStockSize;
  actionType: LabelPrintAction;
  companyName: string;
  addressLine: string;
  kltChi: number;
  klvChi: number;
  kldChi?: number;
  laborFeeDong: number;
  priceDong: number;
}): Promise<{ logId: string; msp: string; barcode: string; actorEmail: string }> {
  await assertStaffMutate();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_record_label_print", {
    p_piece_id: input.pieceId,
    p_print_qty: input.printQty,
    p_stock_size: input.stockSize,
    p_action_type: input.actionType,
    p_company_name: input.companyName,
    p_address_line: input.addressLine,
    p_klt_chi: input.kltChi,
    p_klv_chi: input.klvChi,
    p_kld_chi: input.kldChi ?? 0,
    p_labor_fee_dong: input.laborFeeDong,
    p_price_dong: input.priceDong,
  });
  if (error) throw new Error(error.message);
  const payload = data as {
    log_id: string;
    msp: string;
    barcode: string;
    actor_email?: string;
  };
  revalidateLabelPrint();
  return {
    logId: payload.log_id,
    msp: payload.msp,
    barcode: payload.barcode,
    actorEmail: payload.actor_email ?? "",
  };
}

/**
 * Saves tag labor / stone as the SKU defaults used by POS (no stock change).
 * Stone amount is computed on the server: đơn giá đá × số lượng đá.
 * `legacyStonePriceDong`: hand-typed stone amount of a SKU saved before stone quantity / unit price existed.
 * While quantity and unit price stay 0 that amount is kept as is (old RPC), never silently cleared.
 */
export async function saveLabelSkuComponents(input: {
  skuId: string;
  laborFeeDong: number;
  stoneWeightChi: number;
  stoneQuantity: number;
  stoneUnitPriceDong: number;
  legacyStonePriceDong?: number;
}): Promise<ActionResult<{ changed: boolean }>> {
  return runAction(async () => {
    await assertStaffMutate();
    const supabase = await createServerSupabase();
    const stoneQuantity = Math.max(0, Math.trunc(input.stoneQuantity));
    const stoneUnitPriceDong = Math.max(0, Math.round(input.stoneUnitPriceDong));
    const legacyAmount = Math.max(0, Math.round(input.legacyStonePriceDong ?? 0));
    const keepLegacy = stoneQuantity === 0 && stoneUnitPriceDong === 0 && legacyAmount > 0;
    const { data, error } = keepLegacy
      ? await supabase.rpc("pos_set_sku_sale_components", {
          p_sku_id: input.skuId,
          p_labor_fee_dong: Math.max(0, Math.round(input.laborFeeDong)),
          p_stone_weight_chi: Math.max(0, input.stoneWeightChi),
          p_stone_price_dong: legacyAmount,
        })
      : await supabase.rpc("pos_set_sku_sale_components_v2", {
          p_sku_id: input.skuId,
          p_labor_fee_dong: Math.max(0, Math.round(input.laborFeeDong)),
          p_stone_weight_chi: Math.max(0, input.stoneWeightChi),
          p_stone_quantity: stoneQuantity,
          p_stone_unit_price_dong: stoneUnitPriceDong,
        });
    if (error) throw new Error(error.message);
    const changed = Boolean((data as { changed?: boolean } | null)?.changed);
    if (changed) revalidateLabelPrint();
    return { changed };
  }, "Không lưu được tiền công / đá vào SKU.");
}
