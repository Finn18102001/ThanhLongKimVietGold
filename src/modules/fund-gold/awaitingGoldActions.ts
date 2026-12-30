"use server";

import { revalidatePath } from "next/cache";
import {
  actionFail,
  actionOk,
  formatActionError,
  type ActionResult,
} from "@/shared/lib/action-result";
import { ROUTES } from "@/shared/navigation/routes";
import { createServerSupabase } from "@/shared/supabase/server";
import { isEmployeeFundEnabled } from "@/modules/settings/query";
import { assertStaffMutate } from "@/shared/auth/assert";
import { matchAwaitingGoldRow, normalizeAwaitingGoldScanCode } from "./awaiting-gold-match";
import type { SaleAwaitingGoldList, SaleAwaitingGoldRow } from "./types";

async function requireFlagOn() {
  if (!(await isEmployeeFundEnabled())) {
    throw new Error("Feature Flag Quỹ nhân viên đang TẮT.");
  }
}

function mapRow(raw: Record<string, unknown>): SaleAwaitingGoldRow {
  return {
    saleId: String(raw.saleId ?? ""),
    saleNo: String(raw.saleNo ?? ""),
    invoiceNo: raw.invoiceNo ? String(raw.invoiceNo) : null,
    totalDong: Number(raw.totalDong ?? 0),
    paidDong: Number(raw.paidDong ?? 0),
    paymentStatus: String(raw.paymentStatus ?? ""),
    fulfillmentStatus: String(raw.fulfillmentStatus ?? ""),
    createdAt: raw.createdAt ? String(raw.createdAt) : null,
    customerName: raw.customerName ? String(raw.customerName) : null,
    pendingYcCount: Number(raw.pendingYcCount ?? 0),
    confirmedYcCount: Number(raw.confirmedYcCount ?? 0),
    canConfirmGold: Boolean(raw.canConfirmGold),
    canActGold: Boolean(raw.canActGold), // ECO0692_ANHNT - P26 - 28/12/2026
    // START - ECO0692_ANHNT - P26 - 28/12/2026
    goldShortages: Array.isArray(raw.goldShortages)
      ? (raw.goldShortages as Record<string, unknown>[]).map((line) => ({
          skuCode: String(line.skuCode ?? ""),
          productName: String(line.productName ?? ""),
          need: Number(line.need ?? 0),
          fundCode: line.fundCode ? String(line.fundCode) : null,
          fundQty: line.fundQty == null ? null : Number(line.fundQty),
          storeQty: Number(line.storeQty ?? 0),
        }))
      : [],
    // END - ECO0692_ANHNT - P26 - 28/12/2026
  };
}

export async function listSalesAwaitingGold(
  limit = 50,
  offset = 0,
): Promise<SaleAwaitingGoldList> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_employee_sale_list_awaiting_gold", {
    p_limit: limit,
    p_offset: offset,
  });
  if (error) throw new Error(error.message);
  const row = (data ?? {}) as { items?: unknown[]; total?: number };
  return {
    items: ((row.items ?? []) as Record<string, unknown>[]).map(mapRow),
    total: Number(row.total ?? 0),
  };
}

/** Same visibility as «Đơn đã lưu». Pages the list RPC; does not widen ACL. */
export async function findSaleAwaitingGoldByDocumentCode(
  rawCode: string,
): Promise<ActionResult<SaleAwaitingGoldRow | null>> {
  try {
    await requireFlagOn();
    const code = normalizeAwaitingGoldScanCode(rawCode);
    if (!code) return actionOk(null);

    const pageSize = 100;
    let offset = 0;
    for (;;) {
      const page = await listSalesAwaitingGold(pageSize, offset);
      const hit = matchAwaitingGoldRow(page.items, code);
      if (hit) return actionOk(hit);
      offset += page.items.length;
      if (page.items.length === 0 || offset >= page.total) return actionOk(null);
    }
  } catch (err) {
    return actionFail(formatActionError(err, "Không tìm được đơn đã lưu."));
  }
}

export async function refreshSalesAwaitingGold(): Promise<
  ActionResult<SaleAwaitingGoldList>
> {
  try {
    await requireFlagOn();
    return actionOk(await listSalesAwaitingGold());
  } catch (err) {
    return actionFail(formatActionError(err, "Không tải được đơn chờ trả vàng."));
  }
}

export async function confirmSaleGoldDelivery(
  saleId: string,
): Promise<
  ActionResult<{ invoiceNo: string; alreadyConfirmed: boolean; saleNo: string; confirmedByEmail: string | null }>
> {
  try {
    await assertStaffMutate();
    await requireFlagOn();
    if (!saleId) return actionFail("Thiếu mã đơn bán.");

    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_employee_sale_confirm_gold", {
      p_sale_id: saleId,
    });
    // START - ECO0692_ANHNT - P26 - 28/12/2026
    if (error) {
      return actionFail(
        (error.message || "").replace(/^[A-Z_]+:\s*/, "") || "Không xác nhận trả vàng.",
      );
    }
    // END - ECO0692_ANHNT - P26 - 28/12/2026

    revalidatePath(ROUTES.pos);
    revalidatePath(ROUTES.inventory);
    revalidatePath(ROUTES.invoices);
    const row = (data ?? {}) as {
      invoiceNo?: string;
      saleNo?: string;
      alreadyConfirmed?: boolean;
      confirmedByEmail?: string | null;
    };
    if (row.alreadyConfirmed) {
      const who = row.confirmedByEmail ? row.confirmedByEmail : "máy khác";
      const code = String(row.invoiceNo || row.saleNo || "");
      return actionFail(
        `${code} đã được ${who} xác nhận trả vàng. Tải lại trang để lấy dữ liệu mới nhất.`,
      );
    }
    return actionOk({
      invoiceNo: String(row.invoiceNo ?? ""),
      saleNo: String(row.saleNo ?? ""),
      alreadyConfirmed: false,
      confirmedByEmail: null,
    });
  } catch (err) {
    return actionFail(formatActionError(err, "Không xác nhận trả vàng."));
  }
}
