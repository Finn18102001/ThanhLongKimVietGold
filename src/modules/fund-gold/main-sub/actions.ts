"use server";

// START - Cursor - P24 - 26/12/2026
import { revalidatePath } from "next/cache";
import { assertAdminRead, assertAdminWrite, assertStaffMutate } from "@/shared/auth/assert";
import {
  actionFail,
  actionOk,
  formatActionError,
  type ActionResult,
} from "@/shared/lib/action-result";
import { createServerSupabase } from "@/shared/supabase/server";
import {
  cleanGoldFundError,
  getGoldFundOpeningDetail,
  listGoldFundDiscrepancies,
  listGoldFundTransfers,
} from "./query";
import type {
  GoldDiscrepancyPage,
  GoldDiscrepancyResolution,
  GoldFundTransfer,
  GoldOpeningDetailItem,
} from "./types";

function fail(err: unknown, fallback: string) {
  return actionFail(cleanGoldFundError(formatActionError(err, fallback)) || fallback);
}

function toQty(value: unknown): number | null {
  const n = Number(value);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0) return null;
  return n;
}

export async function openGoldFundSession(input: {
  countedJewelry: number;
  countedInvestment: number;
  countedOther: number;
  ownerStaffId: string;
}): Promise<ActionResult<{ discrepancyCode: string | null }>> {
  try {
    await assertStaffMutate();
    const counted = [toQty(input.countedJewelry), toQty(input.countedInvestment), toQty(input.countedOther)];
    if (counted.some((v) => v == null)) return actionFail("Nhập số lượng kiểm kê hợp lệ.");
    if (!input.ownerStaffId) return actionFail("Chọn người sở hữu phiên.");

    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_gold_fund_open_session", {
      p_counted_jewelry: counted[0],
      p_counted_investment: counted[1],
      p_counted_other: counted[2],
      p_owner_staff_id: input.ownerStaffId,
    });
    if (error) return actionFail(cleanGoldFundError(error.message) || "Không mở được phiên.");
    const row = (data ?? {}) as { discrepancyCode?: string | null };
    revalidatePath("/", "layout");
    return actionOk({ discrepancyCode: row.discrepancyCode ?? null });
  } catch (err) {
    return fail(err, "Không mở được phiên.");
  }
}

export async function loadGoldFundOpeningDetail(): Promise<ActionResult<GoldOpeningDetailItem[]>> {
  try {
    await assertStaffMutate();
    return actionOk(await getGoldFundOpeningDetail());
  } catch (err) {
    return fail(err, "Không tải được chi tiết tồn.");
  }
}

export async function createGoldFundTransfer(input: {
  toAccountId: string;
  skuId: string;
  quantity: number;
  content: string;
}): Promise<ActionResult<{ code: string }>> {
  try {
    await assertStaffMutate();
    const qty = toQty(input.quantity);
    if (!input.toAccountId || !input.skuId) return actionFail("Chọn quỹ nhận và SKU.");
    if (qty == null || qty <= 0) return actionFail("Nhập số lượng hợp lệ.");
    if (!input.content.trim()) return actionFail("Nhập nội dung chuyển.");
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_gold_fund_transfer_create", {
      p_to_account_id: input.toAccountId,
      p_sku_id: input.skuId,
      p_quantity: qty,
      p_content: input.content.trim(),
    });
    if (error) return actionFail(cleanGoldFundError(error.message) || "Không tạo được phiếu chuyển.");
    revalidatePath("/fund-gold");
    return actionOk({ code: String((data as { code?: string } | null)?.code ?? "") });
  } catch (err) {
    return fail(err, "Không tạo được phiếu chuyển.");
  }
}

export async function confirmGoldFundTransfer(id: string): Promise<ActionResult<{ code: string }>> {
  try {
    await assertStaffMutate();
    if (!id) return actionFail("Chọn phiếu chuyển.");
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_gold_fund_transfer_confirm", { p_id: id });
    if (error) return actionFail(cleanGoldFundError(error.message) || "Không xác nhận được.");
    revalidatePath("/fund-gold");
    revalidatePath("/", "layout");
    return actionOk({ code: String((data as { code?: string } | null)?.code ?? "") });
  } catch (err) {
    return fail(err, "Không xác nhận được.");
  }
}

export async function cancelGoldFundTransfer(id: string): Promise<ActionResult<{ ok: true }>> {
  try {
    await assertStaffMutate();
    if (!id) return actionFail("Chọn phiếu chuyển.");
    const supabase = await createServerSupabase();
    const { error } = await supabase.rpc("pos_gold_fund_transfer_cancel", { p_id: id });
    if (error) return actionFail(cleanGoldFundError(error.message) || "Không hủy được.");
    revalidatePath("/fund-gold");
    return actionOk({ ok: true });
  } catch (err) {
    return fail(err, "Không hủy được.");
  }
}

export async function refreshGoldFundTransfers(): Promise<ActionResult<GoldFundTransfer[]>> {
  try {
    return actionOk(await listGoldFundTransfers());
  } catch (err) {
    return fail(err, "Không tải được phiếu chuyển.");
  }
}

export async function refreshGoldFundDiscrepancies(input?: {
  status?: "OPEN" | "RESOLVED";
  limit?: number;
  offset?: number;
}): Promise<ActionResult<GoldDiscrepancyPage>> {
  try {
    await assertAdminRead();
    return actionOk(await listGoldFundDiscrepancies(input));
  } catch (err) {
    return fail(err, "Không tải được danh sách lệch.");
  }
}

export async function markGoldFundDiscrepanciesSeen(): Promise<ActionResult<{ ok: true }>> {
  try {
    const supabase = await createServerSupabase();
    const { error } = await supabase.rpc("pos_gold_fund_mark_discrepancies_seen");
    if (error) return actionFail(cleanGoldFundError(error.message) || "Không cập nhật được.");
    revalidatePath("/", "layout");
    return actionOk({ ok: true });
  } catch (err) {
    return fail(err, "Không cập nhật được.");
  }
}

export async function resolveGoldFundDiscrepancy(input: {
  id: string;
  resolutionType: GoldDiscrepancyResolution;
  reason?: string;
}): Promise<ActionResult<{ ok: true }>> {
  try {
    await assertAdminWrite();
    if (!input.id) return actionFail("Chọn phiếu lệch.");
    const reason = input.reason?.trim() || "";
    if (input.resolutionType !== "COUNTED_OK" && !reason) {
      return actionFail("Nhập lý do để hoàn tất.");
    }
    const supabase = await createServerSupabase();
    const { error } = await supabase.rpc("pos_gold_fund_resolve_discrepancy", {
      p_id: input.id,
      p_resolution_type: input.resolutionType,
      p_reason: reason || null,
    });
    if (error) return actionFail(cleanGoldFundError(error.message) || "Không giải quyết được.");
    revalidatePath("/", "layout");
    revalidatePath("/fund-gold");
    return actionOk({ ok: true });
  } catch (err) {
    return fail(err, "Không giải quyết được.");
  }
}

export async function closeGoldFundSessionBestEffort(
  reason: "logout" | "auto_end_of_day",
): Promise<void> {
  try {
    const supabase = await createServerSupabase();
    await supabase.rpc("pos_gold_fund_close_session", { p_reason: reason });
  } catch {
    // Sign-out must still proceed.
  }
}
// END - Cursor - P24 - 26/12/2026
