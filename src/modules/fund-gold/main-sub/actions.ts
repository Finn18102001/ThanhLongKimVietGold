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
  getGoldFundState, // ECO0692_ANHNT - P26 - 28/12/2026
  listGoldDiscrepancySkuOptions, // ECO0692_ANHNT - P26 - 28/12/2026
  listGoldFundDiscrepancies,
  listGoldFundSessions, // ECO0692_ANHNT - P26 - 28/12/2026
  listGoldFundTransfers,
} from "./query";
import type {
  GoldDiscrepancyBasis, // ECO0692_ANHNT - P26 - 28/12/2026
  GoldDiscrepancyPage,
  GoldDiscrepancyResolution,
  GoldDiscrepancySkuOption, // ECO0692_ANHNT - P26 - 28/12/2026
  GoldFundSessionPage, // ECO0692_ANHNT - P26 - 28/12/2026
  GoldFundTransfer,
  GoldGroupTotals, // ECO0692_ANHNT - P26 - 28/12/2026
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

// START - ECO0692_ANHNT - P26 - 28/12/2026
export async function resolveGoldFundDiscrepancy(input: {
  id: string;
  resolutionType: GoldDiscrepancyResolution;
  reason: string;
  basis: GoldDiscrepancyBasis | null;
  lines: { skuId: string; quantity: number }[];
}): Promise<ActionResult<{ ok: true }>> {
  try {
    await assertAdminWrite();
    if (!input.id) return actionFail("Chọn phiếu lệch.");
    const reason = input.reason?.trim() || "";
    if (!reason) return actionFail("Nhập lý do để hoàn tất.");
    if (input.resolutionType === "COUNTED_OK" && input.basis !== "SYSTEM" && input.basis !== "COUNTED") {
      return actionFail("Chọn số đúng: tồn hệ thống hay nhân viên đếm.");
    }
    const lines = (input.lines ?? []).filter((l) => l.skuId);
    if (lines.length === 0) return actionFail("Nhập chi tiết lệch theo sản phẩm.");
    if (lines.some((l) => !Number.isInteger(l.quantity) || l.quantity === 0)) {
      return actionFail("Số lượng lệch từng dòng phải khác 0.");
    }
    const supabase = await createServerSupabase();
    const { error } = await supabase.rpc("pos_gold_fund_resolve_discrepancy", {
      p_id: input.id,
      p_resolution_type: input.resolutionType,
      p_reason: reason,
      p_basis: input.resolutionType === "COUNTED_OK" ? input.basis : null,
      p_lines: lines.map((l) => ({ skuId: l.skuId, quantity: l.quantity })),
    });
    if (error) return actionFail(cleanGoldFundError(error.message) || "Không giải quyết được.");
    revalidatePath("/", "layout");
    revalidatePath("/fund-gold");
    return actionOk({ ok: true });
  } catch (err) {
    return fail(err, "Không giải quyết được.");
  }
}

export async function loadGoldDiscrepancySkuOptions(input: {
  id: string;
  query?: string;
}): Promise<ActionResult<GoldDiscrepancySkuOption[]>> {
  try {
    await assertAdminWrite();
    if (!input.id) return actionFail("Chọn phiếu lệch.");
    return actionOk(await listGoldDiscrepancySkuOptions(input.id, input.query?.trim() || null));
  } catch (err) {
    return fail(err, "Không tải được sản phẩm.");
  }
}

export async function refreshGoldFundSessions(input?: {
  uncheckedOnly?: boolean;
  limit?: number;
  offset?: number;
}): Promise<ActionResult<GoldFundSessionPage>> {
  try {
    await assertAdminRead();
    return actionOk(await listGoldFundSessions(input));
  } catch (err) {
    return fail(err, "Không tải được phiên.");
  }
}

export async function loadGoldFundClosingState(): Promise<
  ActionResult<{ accountName: string; system: GoldGroupTotals; detail: GoldOpeningDetailItem[] }>
> {
  try {
    await assertStaffMutate();
    const state = await getGoldFundState();
    if (!state?.flagOn || state.role !== "MAIN" || !state.mySession || !state.system) {
      return actionFail("Phiên quỹ vàng đã đóng. Tải lại trang.");
    }
    return actionOk({
      accountName: state.account?.name ?? "Quỹ vàng chính",
      system: state.system,
      detail: await getGoldFundOpeningDetail(),
    });
  } catch (err) {
    return fail(err, "Không tải được tồn quỹ vàng.");
  }
}

export async function closeGoldFundShift(input: {
  expected: { jewelry: number; investment: number; other: number };
  counted: { jewelry: number; investment: number; other: number };
}): Promise<ActionResult<{ discrepancyCode: string | null }>> {
  try {
    await assertStaffMutate();
    const values = [
      input.expected.jewelry,
      input.expected.investment,
      input.expected.other,
      toQty(input.counted.jewelry),
      toQty(input.counted.investment),
      toQty(input.counted.other),
    ];
    if (values.some((v) => v == null || !Number.isInteger(v))) return actionFail("Nhập số lượng kiểm kê hợp lệ.");
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_gold_fund_shift_close", {
      p_expected_jewelry: values[0],
      p_expected_investment: values[1],
      p_expected_other: values[2],
      p_counted_jewelry: values[3],
      p_counted_investment: values[4],
      p_counted_other: values[5],
    });
    if (error) return actionFail(cleanGoldFundError(error.message) || "Không đóng ca được.");
    const row = (data ?? {}) as { discrepancyCode?: string | null };
    return actionOk({ discrepancyCode: row.discrepancyCode ?? null });
  } catch (err) {
    return fail(err, "Không đóng ca được.");
  }
}
// END - ECO0692_ANHNT - P26 - 28/12/2026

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
