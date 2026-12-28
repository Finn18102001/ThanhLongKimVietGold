"use server";

import { revalidatePath } from "next/cache";
import { assertAdminWrite, assertStaffMutate } from "@/shared/auth/assert";
import {
  actionFail,
  actionOk,
  formatActionError,
  type ActionResult,
} from "@/shared/lib/action-result";
import { ROUTES } from "@/shared/navigation/routes";
import { createServerSupabase } from "@/shared/supabase/server";
import { isEmployeeFundEnabled } from "@/modules/settings/query";
import { mapGoldFundAdjError } from "./fundAdjErrors";
import {
  getEmployeeGoldTransfer,
  listEmployeeGoldAccounts,
  listEmployeeGoldCounts,
  listEmployeeGoldLedger,
  listEmployeeGoldStock,
  listEmployeeGoldTransfers,
  searchGoldSkus,
} from "./query";
import type {
  EmployeeGoldAccount,
  EmployeeGoldCountRow,
  EmployeeGoldLedgerPage,
  EmployeeGoldStockRow,
  GoldSkuOption,
  GoldTransferListPage,
  GoldTransferRow,
} from "./types";

function idemKey(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function requireFlagOn() {
  if (!(await isEmployeeFundEnabled())) {
    throw new Error("Feature Flag Quỹ nhân viên đang TẮT.");
  }
}


export async function refreshEmployeeGoldAccounts(): Promise<
  ActionResult<EmployeeGoldAccount[]>
> {
  try {
    await requireFlagOn();
    return actionOk(await listEmployeeGoldAccounts());
  } catch (err) {
    return actionFail(formatActionError(err, "Không tải được danh sách Quỹ vàng."));
  }
}

export async function refreshEmployeeGoldStock(
  accountId?: string | null,
): Promise<ActionResult<EmployeeGoldStockRow[]>> {
  try {
    await requireFlagOn();
    return actionOk(await listEmployeeGoldStock(accountId));
  } catch (err) {
    return actionFail(formatActionError(err, "Không tải được tồn Quỹ vàng."));
  }
}

export async function refreshEmployeeGoldLedger(input?: {
  accountId?: string | null;
}): Promise<ActionResult<EmployeeGoldLedgerPage>> {
  try {
    await requireFlagOn();
    return actionOk(await listEmployeeGoldLedger(input));
  } catch (err) {
    return actionFail(formatActionError(err, "Không tải được sổ Quỹ vàng."));
  }
}

export async function refreshEmployeeGoldCounts(input?: {
  accountId?: string | null;
}): Promise<ActionResult<EmployeeGoldCountRow[]>> {
  try {
    await requireFlagOn();
    return actionOk(await listEmployeeGoldCounts(input));
  } catch (err) {
    return actionFail(formatActionError(err, "Không tải được lịch sử kiểm kê."));
  }
}

export async function searchGoldSkuOptions(
  query: string,
): Promise<ActionResult<GoldSkuOption[]>> {
  try {
    await requireFlagOn();
    // Match POS Bán hàng catalog size for Quỹ vàng table pickers.
    return actionOk(await searchGoldSkus(query, 100)); // TLKV - QV search limit - 30/11/2026
  } catch (err) {
    return actionFail(formatActionError(err, "Không tìm được SKU."));
  }
}

export async function createStaffGoldAccount(input: {
  staffId: string;
  name?: string;
  /** Dùng tồn Kho CH khi bán (như Flag OFF) — không bắt buộc cấp custody. */
  useStoreInventory?: boolean;
}): Promise<ActionResult<{ id: string; code: string; useStoreInventory: boolean }>> {
  try {
    await assertAdminWrite();
    await requireFlagOn();
    if (!input.staffId) return actionFail("Chọn nhân viên.");

    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_employee_gold_create_staff_account", {
      p_staff_id: input.staffId,
      p_name: input.name?.trim() || null,
      p_use_store_inventory: input.useStoreInventory === true,
    });
    if (error) return actionFail(error.message || "Không tạo được tài khoản.");

    revalidatePath(ROUTES.fundGold);
    const row = (data ?? {}) as { id?: string; code?: string; useStoreInventory?: boolean };
    return actionOk({
      id: String(row.id),
      code: String(row.code ?? ""),
      useStoreInventory: Boolean(row.useStoreInventory),
    });
  } catch (err) {
    return actionFail(formatActionError(err, "Không tạo được tài khoản."));
  }
}

export async function adminCapitalGold(input: {
  skuId: string;
  direction: "IN" | "OUT";
  quantity: number;
  content: string;
  reason?: string;
}): Promise<ActionResult<{ ledgerId: string }>> {
  try {
    await assertAdminWrite();
    await requireFlagOn();
    const qty = Math.trunc(Number(input.quantity));
    if (!input.skuId) return actionFail("Chọn SKU.");
    if (!Number.isFinite(qty) || qty <= 0) return actionFail("Số lượng không hợp lệ.");

    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_employee_gold_admin_capital", {
      p_idempotency_key: idemKey("gcap"),
      p_sku_id: input.skuId,
      p_direction: input.direction,
      p_quantity: qty,
      p_content: input.content,
      p_reason: input.reason?.trim() || null,
    });
    if (error) return actionFail(error.message || "Không ghi nhận vốn Quỹ Admin.");

    revalidatePath(ROUTES.fundGold);
    return actionOk({ ledgerId: String((data as { ledgerId?: string })?.ledgerId ?? "") });
  } catch (err) {
    return actionFail(formatActionError(err, "Không ghi nhận vốn Quỹ Admin."));
  }
}

export async function adminAllocateGold(input: {
  staffAccountId: string;
  skuId: string;
  direction: "IN" | "OUT";
  quantity: number;
  content: string;
  reason?: string;
}): Promise<ActionResult<{ transferGroupId: string }>> {
  try {
    await assertAdminWrite();
    await requireFlagOn();
    const qty = Math.trunc(Number(input.quantity));
    if (!input.staffAccountId) return actionFail("Chọn tài khoản nhân viên.");
    if (!input.skuId) return actionFail("Chọn SKU.");
    if (!Number.isFinite(qty) || qty <= 0) return actionFail("Số lượng không hợp lệ.");

    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_employee_gold_admin_allocate", {
      p_idempotency_key: idemKey("galloc"),
      p_staff_account_id: input.staffAccountId,
      p_sku_id: input.skuId,
      p_direction: input.direction,
      p_quantity: qty,
      p_content: input.content,
      p_reason: input.reason?.trim() || null,
    });
    if (error) return actionFail(error.message || "Không phân bổ được.");

    revalidatePath(ROUTES.fundGold);
    return actionOk({
      transferGroupId: String((data as { transferGroupId?: string })?.transferGroupId ?? ""),
    });
  } catch (err) {
    return actionFail(formatActionError(err, "Không phân bổ được."));
  }
}

export async function refreshEmployeeGoldTransfers(): Promise<
  ActionResult<GoldTransferListPage>
> {
  try {
    await requireFlagOn();
    return actionOk(await listEmployeeGoldTransfers({ limit: 50 }));
  } catch (err) {
    return actionFail(formatActionError(err, "Không tải được danh sách CTCV."));
  }
}

export async function transferEmployeeGold(input: {
  fromAccountId: string;
  toAccountId: string;
  skuId: string;
  quantity: number;
  content: string;
}): Promise<ActionResult<{ id: string; code: string; transfer: GoldTransferRow | null }>> {
  try {
    await assertStaffMutate();
    await requireFlagOn();
    const qty = Math.trunc(Number(input.quantity));
    if (!input.fromAccountId || !input.toAccountId) {
      return actionFail("Chọn tài khoản gửi và nhận.");
    }
    if (!input.skuId) return actionFail("Chọn SKU.");
    if (!Number.isFinite(qty) || qty <= 0) return actionFail("Số lượng không hợp lệ.");
    if (!input.content.trim()) return actionFail("Nhập nội dung chuyển vàng.");

    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_employee_gold_transfer", {
      p_from_account_id: input.fromAccountId,
      p_to_account_id: input.toAccountId,
      p_sku_id: input.skuId,
      p_quantity: qty,
      p_content: input.content.trim(),
    });
    if (error) return actionFail(error.message || "Không chuyển được vàng.");

    revalidatePath(ROUTES.fundGold);
    const row = (data ?? {}) as { id?: string; code?: string };
    const id = String(row.id ?? "");
    let transfer: GoldTransferRow | null = null;
    if (id) {
      try {
        transfer = await getEmployeeGoldTransfer(id);
      } catch {
        transfer = null;
      }
    }
    return actionOk({ id, code: String(row.code ?? ""), transfer });
  } catch (err) {
    return actionFail(formatActionError(err, "Không chuyển được vàng."));
  }
}

export async function submitGoldCount(input: {
  accountId: string;
  note?: string;
  lines: { skuId: string; countedQty: number; note?: string }[];
}): Promise<ActionResult<{ id: string; code: string }>> {
  try {
    await assertStaffMutate();
    await requireFlagOn();
    if (!input.accountId) return actionFail("Chọn tài khoản kiểm kê.");
    if (!input.lines.length) return actionFail("Nhập ít nhất một dòng kiểm kê.");

    const lines = input.lines.map((l) => ({
      skuId: l.skuId,
      countedQty: Math.trunc(Number(l.countedQty)),
      note: l.note?.trim() || null,
    }));
    if (lines.some((l) => !l.skuId || !Number.isFinite(l.countedQty) || l.countedQty < 0)) {
      return actionFail("Dòng kiểm kê không hợp lệ.");
    }

    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_employee_gold_submit_count", {
      p_account_id: input.accountId,
      p_note: input.note?.trim() || null,
      p_lines: lines,
    });
    if (error) return actionFail(error.message || "Không ghi được kiểm kê.");

    revalidatePath(ROUTES.fundGold);
    const row = (data ?? {}) as { id?: string; code?: string };
    return actionOk({ id: String(row.id), code: String(row.code ?? "") });
  } catch (err) {
    return actionFail(formatActionError(err, "Không ghi được kiểm kê."));
  }
}

export async function createGoldFundAdjRequest(input: {
  // START - Cursor - P10-04 - 04/12/2026
  // Q2-B: chỉ còn cấp/thu hồi NV. CAPITAL_* chỉ auto khi confirm ALLOCATE_IN (RPC).
  opType: "ALLOCATE_IN" | "ALLOCATE_OUT";
  // END - Cursor - P10-04 - 04/12/2026
  staffAccountId?: string;
  // START - Cursor - fund-gold-batch-yc - 26/12/2026
  lines: { skuId: string; quantity: number }[];
  // END - Cursor - fund-gold-batch-yc - 26/12/2026
  content: string;
  reason?: string;
}): Promise<ActionResult<{ id: string; code: string }>> {
  try {
    await assertAdminWrite();
    await requireFlagOn();
    if (!input.staffAccountId) {
      return actionFail("Chọn tài khoản nhân viên.");
    }
    // START - Cursor - fund-gold-batch-yc - 26/12/2026
    const lines = (input.lines ?? [])
      .map((l) => ({ skuId: String(l.skuId ?? ""), quantity: Math.trunc(Number(l.quantity)) }))
      .filter((l) => l.skuId && Number.isFinite(l.quantity) && l.quantity > 0);
    if (lines.length === 0) return actionFail("Tick ít nhất một SKU và nhập SL > 0.");
    const seen = new Set<string>();
    for (const line of lines) {
      if (seen.has(line.skuId)) return actionFail("Một SKU chỉ được chọn một lần trên cùng phiếu.");
      seen.add(line.skuId);
    }

    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_employee_fund_adj_create_gold_batch", {
      p_op_type: input.opType,
      p_staff_account_id: input.staffAccountId,
      p_lines: lines,
      p_content: input.content,
      p_reason: input.reason?.trim() || null,
    });
    if (error) return actionFail(mapGoldFundAdjError(error.message || "Không tạo được yêu cầu."));
    // END - Cursor - fund-gold-batch-yc - 26/12/2026

    revalidatePath(ROUTES.fundGold);
    const row = (data ?? {}) as { id?: string; code?: string };
    return actionOk({ id: String(row.id ?? ""), code: String(row.code ?? "") });
  } catch (err) {
    return actionFail(formatActionError(err, "Không tạo được yêu cầu."));
  }
}

export async function listGoldFundAdjRequests(input?: {
  status?: string | null;
}): Promise<ActionResult<import("./types").FundAdjRequestListPage>> {
  try {
    await requireFlagOn();
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_employee_fund_adj_list", {
      p_fund_kind: "GOLD",
      p_status: input?.status ?? "PENDING",
      p_limit: 50,
      p_offset: 0,
    });
    if (error) return actionFail(error.message || "Không tải yêu cầu +/-.");

    const raw = (data ?? {}) as {
      items?: import("./types").FundAdjRequestRow[];
      total?: number;
      limit?: number;
      offset?: number;
    };
    // START - Cursor - fund-gold-batch-yc - 26/12/2026
    const items = (Array.isArray(raw.items) ? raw.items : []).map((row) => ({
      ...row,
      quantity: row.quantity == null ? null : Number(row.quantity),
      lines: Array.isArray(row.lines)
        ? row.lines.map((line) => ({
            skuId: String(line.skuId ?? ""),
            skuCode: line.skuCode == null ? null : String(line.skuCode),
            skuName: line.skuName == null ? null : String(line.skuName),
            quantity: Number(line.quantity ?? 0),
          }))
        : [],
    }));
    return actionOk({
      items,
      total: Number(raw.total ?? 0),
      limit: Number(raw.limit ?? 50),
      offset: Number(raw.offset ?? 0),
    });
    // END - Cursor - fund-gold-batch-yc - 26/12/2026
  } catch (err) {
    return actionFail(formatActionError(err, "Không tải yêu cầu +/-."));
  }
}

export async function confirmGoldFundAdjRequest(input: {
  requestId: string;
}): Promise<ActionResult<{ code: string }>> {
  try {
    await assertStaffMutate();
    await requireFlagOn();
    if (!input.requestId) return actionFail("Thiếu mã yêu cầu.");

    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_employee_fund_adj_confirm", {
      p_request_id: input.requestId,
      p_idempotency_key: idemKey("gfadj"),
    });
    // START - Cursor - P10-04 - 04/12/2026
    if (error) {
      const detail = [error.message, (error as { details?: string }).details, (error as { hint?: string }).hint]
        .filter(Boolean)
        .join(" — ");
      return actionFail(mapGoldFundAdjError(detail || "Không xác nhận được."));
    }
    // END - Cursor - P10-04 - 04/12/2026

    revalidatePath(ROUTES.fundGold);
    return actionOk({ code: String((data as { code?: string })?.code ?? "") });
  } catch (err) {
    return actionFail(mapGoldFundAdjError(formatActionError(err, "Không xác nhận được.")));
  }
}

export async function rejectGoldFundCashRequest(input: {
  requestId: string;
  reason: string;
}): Promise<ActionResult<{ code: string }>> {
  try {
    await assertStaffMutate();
    await requireFlagOn();
    if (!input.requestId) return actionFail("Thiếu mã yêu cầu.");
    const reason = input.reason.trim();
    if (!reason) return actionFail("Hủy yêu cầu bắt buộc nhập lý do.");

    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_employee_cash_request_reject", {
      p_request_id: input.requestId,
      p_reason: reason,
    });
    if (error) return actionFail(error.message || "Không hủy được yêu cầu.");

    revalidatePath(ROUTES.fundGold);
    revalidatePath(ROUTES.fundCash);
    revalidatePath(ROUTES.cashVouchers);
    revalidatePath(ROUTES.invoices);
    revalidatePath(ROUTES.purchase);
    return actionOk({ code: String((data as { code?: string })?.code ?? "") });
  } catch (err) {
    return actionFail(formatActionError(err, "Không hủy được yêu cầu."));
  }
}

export async function rejectGoldFundAdjRequest(input: {
  requestId: string;
  reason?: string;
}): Promise<ActionResult<{ code: string }>> {
  try {
    await assertStaffMutate();
    await requireFlagOn();
    if (!input.requestId) return actionFail("Thiếu mã yêu cầu.");

    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_employee_fund_adj_reject", {
      p_request_id: input.requestId,
      p_reason: input.reason?.trim() || null,
    });
    if (error) return actionFail(error.message || "Không từ chối được.");

    revalidatePath(ROUTES.fundGold);
    return actionOk({ code: String((data as { code?: string })?.code ?? "") });
  } catch (err) {
    return actionFail(formatActionError(err, "Không từ chối được."));
  }
}
