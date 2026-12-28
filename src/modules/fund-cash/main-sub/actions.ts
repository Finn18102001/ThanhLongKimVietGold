"use server";

// START - Cursor - P23 - 25/12/2026
import { revalidatePath } from "next/cache";
import { assertAdminRead, assertAdminWrite, assertStaffMutate } from "@/shared/auth/assert"; // ECO0692_ANHNT - P26 - 28/12/2026
import {
  actionFail,
  actionOk,
  formatActionError,
  type ActionResult,
} from "@/shared/lib/action-result";
import { ROUTES } from "@/shared/navigation/routes";
import { createServerSupabase } from "@/shared/supabase/server";
import {
  cleanFundError,
  getCashFundState, // ECO0692_ANHNT - P26 - 28/12/2026
  getFundReport,
  getFundShift,
  listDiscrepancies,
  listFundAccounts,
  listFundSessions,
  listFundTransfers,
  listUncheckedFundSessions, // ECO0692_ANHNT - P26 - 28/12/2026
  mapFundSession,
  mapFundTransfer,
} from "./query";
import type {
  DiscrepancyPage,
  DiscrepancyResolutionBasis, // ECO0692_ANHNT - P26 - 28/12/2026
  DiscrepancyResolutionType,
  FundAccountSummary,
  FundReport,
  FundSession,
  FundShift,
  FundTransfer,
  MoneyKind,
  Paged,
} from "./types";

function fail(err: unknown, fallback: string) {
  return actionFail(cleanFundError(formatActionError(err, fallback)) || fallback);
}

function toDong(value: unknown): number | null {
  const n = Number(value);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0) return null;
  return n;
}

export async function openCashFundSession(input: {
  expectedCashDong: number;
  expectedBankDong: number;
  countedCashDong: number;
  countedBankDong: number;
  ownerStaffId: string;
}): Promise<ActionResult<{ session: FundSession | null; discrepancyCode: string | null }>> {
  try {
    await assertStaffMutate();
    const counted = [toDong(input.countedCashDong), toDong(input.countedBankDong)];
    if (counted.some((v) => v == null)) return actionFail("Nhập số tiền kiểm kê hợp lệ.");
    if (!input.ownerStaffId) return actionFail("Chọn người sở hữu phiên.");

    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_cash_fund_open_session", {
      p_expected_cash_dong: Math.trunc(input.expectedCashDong),
      p_expected_bank_dong: Math.trunc(input.expectedBankDong),
      p_counted_cash_dong: counted[0],
      p_counted_bank_dong: counted[1],
      p_owner_staff_id: input.ownerStaffId,
    });
    if (error) return actionFail(cleanFundError(error.message) || "Không mở được phiên.");
    const row = (data ?? {}) as { session?: unknown; discrepancyCode?: string | null };
    revalidatePath("/", "layout");
    return actionOk({
      session: mapFundSession(row.session),
      discrepancyCode: row.discrepancyCode ?? null,
    });
  } catch (err) {
    return fail(err, "Không mở được phiên.");
  }
}

export async function refreshFundShift(input?: {
  sessionId?: string | null;
  limit?: number;
  offset?: number;
}): Promise<ActionResult<FundShift>> {
  try {
    return actionOk(await getFundShift(input));
  } catch (err) {
    return fail(err, "Không tải được ca.");
  }
}

export async function refreshFundSessions(input?: {
  qtAccountId?: string | null;
  from?: string | null;
  to?: string | null;
  limit?: number;
  offset?: number;
}): Promise<ActionResult<Paged<FundSession>>> {
  try {
    return actionOk(await listFundSessions(input));
  } catch (err) {
    return fail(err, "Không tải được lịch sử phiên.");
  }
}

export async function refreshFundReport(input?: {
  qtAccountId?: string | null;
  from?: string | null;
  to?: string | null;
  limit?: number;
  offset?: number;
}): Promise<ActionResult<FundReport>> {
  try {
    return actionOk(await getFundReport(input));
  } catch (err) {
    return fail(err, "Không tải được báo cáo.");
  }
}

export async function refreshFundAccounts(): Promise<ActionResult<FundAccountSummary[]>> {
  try {
    return actionOk(await listFundAccounts());
  } catch (err) {
    return fail(err, "Không tải được danh sách quỹ.");
  }
}

export async function refreshFundTransfers(input?: {
  status?: string | null;
  limit?: number;
  offset?: number;
}): Promise<ActionResult<Paged<FundTransfer>>> {
  try {
    return actionOk(await listFundTransfers(input));
  } catch (err) {
    return fail(err, "Không tải được chứng từ chuyển tiền.");
  }
}

export async function createFundTransfer(input: {
  toAccountId: string;
  moneyKind: MoneyKind;
  amountDong: number;
  content?: string;
  idempotencyKey: string;
}): Promise<ActionResult<FundTransfer>> {
  try {
    await assertStaffMutate();
    const amount = toDong(input.amountDong);
    if (!input.toAccountId) return actionFail("Chọn quỹ nhận.");
    if (amount == null || amount <= 0) return actionFail("Số tiền phải lớn hơn 0.");
    if (input.moneyKind !== "CASH" && input.moneyKind !== "BANK") {
      return actionFail("Chọn Tiền mặt hoặc Ngân hàng.");
    }

    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_cash_fund_transfer_create", {
      p_to_account_id: input.toAccountId,
      p_money_kind: input.moneyKind,
      p_amount_dong: amount,
      p_content: input.content?.trim() || null,
      p_idempotency_key: input.idempotencyKey || null,
    });
    if (error) return actionFail(cleanFundError(error.message) || "Không tạo được chứng từ.");
    revalidatePath(ROUTES.fundCash);
    return actionOk(mapFundTransfer(((data ?? {}) as { transfer?: Record<string, unknown> }).transfer ?? {}));
  } catch (err) {
    return fail(err, "Không tạo được chứng từ.");
  }
}

export async function confirmFundTransfer(
  transferId: string,
): Promise<ActionResult<FundTransfer>> {
  try {
    await assertStaffMutate();
    if (!transferId) return actionFail("Thiếu chứng từ.");
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_cash_fund_transfer_confirm", {
      p_transfer_id: transferId,
    });
    if (error) return actionFail(cleanFundError(error.message) || "Không xác nhận được.");
    revalidatePath(ROUTES.fundCash);
    return actionOk(mapFundTransfer(((data ?? {}) as { transfer?: Record<string, unknown> }).transfer ?? {}));
  } catch (err) {
    return fail(err, "Không xác nhận được.");
  }
}

export async function cancelFundTransfer(input: {
  transferId: string;
  reason?: string;
}): Promise<ActionResult<FundTransfer>> {
  try {
    await assertStaffMutate();
    if (!input.transferId) return actionFail("Thiếu chứng từ.");
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_cash_fund_transfer_cancel", {
      p_transfer_id: input.transferId,
      p_reason: input.reason?.trim() || null,
    });
    if (error) return actionFail(cleanFundError(error.message) || "Không hủy được.");
    revalidatePath(ROUTES.fundCash);
    return actionOk(mapFundTransfer(((data ?? {}) as { transfer?: Record<string, unknown> }).transfer ?? {}));
  } catch (err) {
    return fail(err, "Không hủy được.");
  }
}

export async function refreshDiscrepancies(input?: {
  status?: "OPEN" | "RESOLVED";
  from?: string | null;
  to?: string | null;
  ownerEmail?: string | null;
  limit?: number;
  offset?: number;
}): Promise<ActionResult<DiscrepancyPage>> {
  try {
    return actionOk(await listDiscrepancies(input));
  } catch (err) {
    return fail(err, "Không tải được danh sách lệch.");
  }
}

export async function markDiscrepanciesSeen(): Promise<ActionResult<{ marked: number }>> {
  try {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_cash_fund_discrepancy_mark_seen");
    if (error) return actionFail(cleanFundError(error.message) || "Không cập nhật được.");
    const marked = Number((data as { marked?: number } | null)?.marked ?? 0);
    if (marked > 0) revalidatePath("/", "layout");
    return actionOk({ marked });
  } catch (err) {
    return fail(err, "Không cập nhật được.");
  }
}

export async function resolveDiscrepancy(input: {
  id: string;
  resolutionType: DiscrepancyResolutionType;
  basis?: DiscrepancyResolutionBasis | null; // ECO0692_ANHNT - P26 - 28/12/2026
  reason?: string;
}): Promise<ActionResult<{ code: string }>> {
  try {
    await assertAdminWrite();
    if (!input.id) return actionFail("Chọn phiếu lệch.");
    const reason = input.reason?.trim() || "";
    if (input.resolutionType !== "COUNTED_OK" && !reason) {
      return actionFail("Nhập lý do để hoàn tất.");
    }
    // START - ECO0692_ANHNT - P26 - 28/12/2026
    const basis = input.resolutionType === "COUNTED_OK" ? input.basis ?? null : null;
    if (input.resolutionType === "COUNTED_OK" && basis !== "SYSTEM" && basis !== "COUNTED") {
      return actionFail("Chọn số tiền đúng: tồn hệ thống hay nhân viên nhập.");
    }
    // END - ECO0692_ANHNT - P26 - 28/12/2026
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_cash_fund_discrepancy_resolve", {
      p_id: input.id,
      p_resolution_type: input.resolutionType,
      p_reason: reason || null,
      p_basis: basis, // ECO0692_ANHNT - P26 - 28/12/2026
    });
    if (error) return actionFail(cleanFundError(error.message) || "Không giải quyết được.");
    revalidatePath("/", "layout");
    return actionOk({ code: String((data as { code?: string } | null)?.code ?? "") });
  } catch (err) {
    return fail(err, "Không giải quyết được.");
  }
}

// START - ECO0692_ANHNT - P26 - 28/12/2026
export async function refreshUncheckedFundSessions(input?: {
  limit?: number;
  offset?: number;
}): Promise<ActionResult<Paged<FundSession>>> {
  try {
    await assertAdminRead();
    return actionOk(await listUncheckedFundSessions(input));
  } catch (err) {
    return fail(err, "Không tải được phiên chưa kiểm tồn.");
  }
}

export async function loadCashFundClosingState(): Promise<
  ActionResult<{ accountName: string; cashDong: number; bankDong: number }>
> {
  try {
    await assertStaffMutate();
    const state = await getCashFundState();
    if (!state?.flagOn || state.role !== "MAIN" || !state.mySession || !state.storeCash || !state.storeBank) {
      return actionFail("Phiên quỹ tiền đã đóng. Tải lại trang.");
    }
    return actionOk({
      accountName: state.qtAccount?.name ?? "Quỹ tiền chính",
      cashDong: state.storeCash.balanceDong,
      bankDong: state.storeBank.balanceDong,
    });
  } catch (err) {
    return fail(err, "Không tải được số dư quỹ tiền.");
  }
}

export async function closeCashFundShift(input: {
  expectedCashDong: number;
  expectedBankDong: number;
  countedCashDong: number;
  countedBankDong: number;
}): Promise<ActionResult<{ discrepancyCode: string | null }>> {
  try {
    await assertStaffMutate();
    const counted = [toDong(input.countedCashDong), toDong(input.countedBankDong)];
    if (counted.some((v) => v == null)) return actionFail("Nhập số tiền kiểm kê hợp lệ.");
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_cash_fund_shift_close", {
      p_expected_cash_dong: Math.trunc(input.expectedCashDong),
      p_expected_bank_dong: Math.trunc(input.expectedBankDong),
      p_counted_cash_dong: counted[0],
      p_counted_bank_dong: counted[1],
    });
    if (error) return actionFail(cleanFundError(error.message) || "Không đóng ca được.");
    const row = (data ?? {}) as { discrepancyCode?: string | null };
    return actionOk({ discrepancyCode: row.discrepancyCode ?? null });
  } catch (err) {
    return fail(err, "Không đóng ca được.");
  }
}
// END - ECO0692_ANHNT - P26 - 28/12/2026

/** Best-effort: đóng phiên quỹ trước khi sign-out (không chặn logout). */
export async function closeCashFundSessionBestEffort(
  reason: "logout" | "auto_end_of_day",
): Promise<void> {
  try {
    const supabase = await createServerSupabase();
    await supabase.rpc("pos_cash_fund_close_session", { p_reason: reason });
  } catch {
    // Sign-out must still proceed.
  }
}
// END - Cursor - P23 - 25/12/2026
