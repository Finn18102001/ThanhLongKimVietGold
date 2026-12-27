"use server";

import { revalidatePath } from "next/cache";
import { runAction, type ActionResult } from "@/shared/lib/action-result";
import { createServerSupabase } from "@/shared/supabase/server";
import { mapTransfer } from "./map";
import type { BranchTransfer } from "./types";

function rpcError(message: string | undefined, fallback: string): Error {
  const msg = (message ?? "").trim();
  if (/^forbidden$/i.test(msg)) return new Error("Không đủ quyền thực hiện.");
  return new Error(msg || fallback);
}

function revalidateTransfers() {
  revalidatePath("/branch-transfers");
  revalidatePath("/gold-management");
  revalidatePath("/inventory");
}

export async function createBranchTransfer(input: {
  toBranchId: string;
  note: string;
  items: Array<{ skuId: string; quantity: number; msp?: string }>;
}): Promise<ActionResult<BranchTransfer>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_create_branch_transfer", {
      p_to_branch_id: input.toBranchId,
      p_note: input.note,
      p_items: input.items.map((item) => ({
        sku_id: item.skuId,
        quantity: item.quantity,
        msp: item.msp ?? null,
      })),
    });
    if (error) throw rpcError(error.message, "Không tạo được phiếu luân chuyển");
    revalidateTransfers();
    return mapTransfer((data ?? {}) as Record<string, unknown>);
  }, "Không tạo được phiếu luân chuyển");
}

export async function cancelBranchTransfer(id: string): Promise<ActionResult<BranchTransfer>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_cancel_branch_transfer", { p_id: id });
    if (error) throw rpcError(error.message, "Không hủy được phiếu luân chuyển");
    revalidateTransfers();
    return mapTransfer((data ?? {}) as Record<string, unknown>);
  }, "Không hủy được phiếu luân chuyển");
}

export async function scanBranchTransfer(id: string, msp: string): Promise<ActionResult<BranchTransfer>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_scan_branch_transfer", { p_id: id, p_msp: msp });
    if (error) throw rpcError(error.message, "Không quét được MSP");
    revalidateTransfers();
    return mapTransfer((data ?? {}) as Record<string, unknown>);
  }, "Không quét được MSP");
}

export async function receiveQtyBranchTransfer(itemId: string): Promise<ActionResult<BranchTransfer>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_receive_qty_branch_transfer", { p_item_id: itemId });
    if (error) throw rpcError(error.message, "Không xác nhận được dòng hàng");
    revalidateTransfers();
    return mapTransfer((data ?? {}) as Record<string, unknown>);
  }, "Không xác nhận được dòng hàng");
}

export async function confirmBranchTransfer(id: string): Promise<ActionResult<BranchTransfer>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_confirm_branch_transfer", { p_id: id });
    if (error) throw rpcError(error.message, "Không xác nhận được phiếu nhận");
    revalidateTransfers();
    return mapTransfer((data ?? {}) as Record<string, unknown>);
  }, "Không xác nhận được phiếu nhận");
}

export async function resolveTransferDiscrepancy(input: {
  id: string;
  resolution: "FOUND" | "RETURN_SENDER" | "WRITE_OFF";
  reason: string;
}): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_resolve_branch_transfer_discrepancy", {
      p_id: input.id,
      p_resolution: input.resolution,
      p_reason: input.reason,
    });
    if (error) throw rpcError(error.message, "Không giải quyết được phiếu lệch");
    revalidateTransfers();
    return { id: String((data as { id?: string } | null)?.id ?? input.id) };
  }, "Không giải quyết được phiếu lệch");
}
