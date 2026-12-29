import { cache } from "react";
import { formatGoldAgeSellDisplay } from "@/shared/lib/gold-age";
import { createServerSupabase } from "@/shared/supabase/server";
import { loadMspBySkuIds } from "@/shared/lib/msp-by-sku";
import { isEmployeeFundEnabled } from "@/modules/settings/query";
import { withPerfSpan } from "@/shared/lib/perf-span";
import type {
  CashRequestKind,
  CashRequestListPage,
  CashRequestRow,
  CashRequestStatus,
  CashTransferListPage,
  CashTransferRow,
  CashTransferStatus,
  EmployeeCashAccess,
  EmployeeCashAccount,
  EmployeeCashLedgerPage,
} from "./types";

function mapAccount(raw: Record<string, unknown>): EmployeeCashAccount {
  const balanceDong = Number(raw.balanceDong ?? 0);
  const cashBalanceDong = Number(raw.cashBalanceDong ?? balanceDong);
  const bankBalanceDong = Number(raw.bankBalanceDong ?? 0);
  return {
    id: String(raw.id),
    code: String(raw.code ?? ""),
    name: String(raw.name ?? ""),
    kind: raw.kind === "ADMIN_POOL" ? "ADMIN_POOL" : "STAFF",
    staffId: raw.staffId ? String(raw.staffId) : null,
    staffName: raw.staffName ? String(raw.staffName) : null,
    staffEmail: raw.staffEmail ? String(raw.staffEmail) : null,
    balanceDong,
    cashBalanceDong,
    bankBalanceDong,
    isActive: Boolean(raw.isActive),
    updatedAt: raw.updatedAt ? String(raw.updatedAt) : null,
  };
}

/** Request-deduped (PERF-002): same access for layout menu + cash-clerk shell. */
export const getEmployeeCashAccess = cache(async (): Promise<EmployeeCashAccess> => {
  return withPerfSpan("fundCash.access", async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_employee_cash_my_access");
    if (error) throw new Error(error.message);
    const row = (data ?? {}) as Record<string, unknown>;
    return {
      canAccess: Boolean(row.canAccess),
      isAdmin: Boolean(row.isAdmin),
      staffAccountId: row.staffAccountId ? String(row.staffAccountId) : null,
    };
  });
});

export async function listEmployeeCashAccounts(): Promise<EmployeeCashAccount[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_employee_cash_list_accounts");
  if (error) throw new Error(error.message);
  const items = ((data as { items?: unknown[] } | null)?.items ?? []) as Record<
    string,
    unknown
  >[];
  return items.map(mapAccount);
}

export async function listEmployeeCashLedger(input?: {
  accountId?: string | null;
  limit?: number;
  offset?: number;
}): Promise<EmployeeCashLedgerPage> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_employee_cash_list_ledger", {
    p_account_id: input?.accountId || null,
    p_limit: input?.limit ?? 50,
    p_offset: input?.offset ?? 0,
  });
  if (error) throw new Error(error.message);
  const row = (data ?? {}) as Record<string, unknown>;
  const items = ((row.items as Record<string, unknown>[]) ?? []).map((r) => ({
    id: String(r.id),
    accountId: String(r.accountId),
    accountCode: String(r.accountCode ?? ""),
    accountName: String(r.accountName ?? ""),
    txnType: String(r.txnType ?? ""),
    direction: r.direction === "OUT" ? ("OUT" as const) : ("IN" as const),
    amountDong: Number(r.amountDong ?? 0),
    moneyKind: String(r.moneyKind ?? "CASH").toUpperCase() === "BANK" ? ("BANK" as const) : ("CASH" as const),
    balanceBeforeDong: Number(r.balanceBeforeDong ?? 0),
    balanceAfterDong: Number(r.balanceAfterDong ?? 0),
    content: String(r.content ?? ""),
    reason: r.reason ? String(r.reason) : null,
    referenceCode: r.referenceCode ? String(r.referenceCode) : null,
    transferGroupId: r.transferGroupId ? String(r.transferGroupId) : null,
    actorEmail: String(r.actorEmail ?? ""),
    occurredAt: String(r.occurredAt ?? ""),
  }));
  return {
    items,
    total: Number(row.total ?? 0),
    limit: Number(row.limit ?? 50),
    offset: Number(row.offset ?? 0),
  };
}

/** Gate: Flag ON + (Admin hoặc NV được gán Quỹ tiền). Request-deduped. */
export const canOpenEmployeeCashModule = cache(async (): Promise<{
  flagOn: boolean;
  access: EmployeeCashAccess;
  allowed: boolean;
}> => {
  const flagOn = await isEmployeeFundEnabled();
  if (!flagOn) {
    return {
      flagOn: false,
      access: { canAccess: false, isAdmin: false, staffAccountId: null },
      allowed: false,
    };
  }
  const access = await getEmployeeCashAccess();
  return { flagOn: true, access, allowed: access.canAccess };
});

function mapTransfer(raw: Record<string, unknown>): CashTransferRow {
  const statusRaw = String(raw.status ?? "PENDING");
  const status: CashTransferStatus =
    statusRaw === "CONFIRMED" || statusRaw === "CANCELLED" ? statusRaw : "PENDING";
  return {
    id: String(raw.id),
    code: String(raw.code ?? ""),
    status,
    amountDong: Number(raw.amountDong ?? 0),
    moneyKind: String(raw.moneyKind ?? "CASH").toUpperCase() === "BANK" ? "BANK" : "CASH",
    content: String(raw.content ?? ""),
    fromAccountId: String(raw.fromAccountId ?? ""),
    fromAccountCode: String(raw.fromAccountCode ?? ""),
    fromAccountName: String(raw.fromAccountName ?? ""),
    fromStaffName: raw.fromStaffName ? String(raw.fromStaffName) : null,
    fromStaffEmail: raw.fromStaffEmail ? String(raw.fromStaffEmail) : null,
    toAccountId: String(raw.toAccountId ?? ""),
    toAccountCode: String(raw.toAccountCode ?? ""),
    toAccountName: String(raw.toAccountName ?? ""),
    toStaffName: raw.toStaffName ? String(raw.toStaffName) : null,
    toStaffEmail: raw.toStaffEmail ? String(raw.toStaffEmail) : null,
    createdByEmail: String(raw.createdByEmail ?? ""),
    createdAt: String(raw.createdAt ?? ""),
    confirmedByEmail: raw.confirmedByEmail ? String(raw.confirmedByEmail) : null,
    confirmedAt: raw.confirmedAt ? String(raw.confirmedAt) : null,
    cancelledByEmail: raw.cancelledByEmail ? String(raw.cancelledByEmail) : null,
    cancelledAt: raw.cancelledAt ? String(raw.cancelledAt) : null,
    cancelReason: raw.cancelReason ? String(raw.cancelReason) : null,
    transferGroupId: raw.transferGroupId ? String(raw.transferGroupId) : null,
    canConfirm: Boolean(raw.canConfirm),
    canCancel: Boolean(raw.canCancel),
  };
}

export async function listCashTransfers(input?: {
  status?: string | null;
  limit?: number;
  offset?: number;
}): Promise<CashTransferListPage> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_employee_cash_transfer_list", {
    p_status: input?.status || null,
    p_limit: input?.limit ?? 50,
    p_offset: input?.offset ?? 0,
  });
  if (error) throw new Error(error.message);
  const row = (data ?? {}) as Record<string, unknown>;
  const items = ((row.items as Record<string, unknown>[]) ?? []).map(mapTransfer);
  return {
    items,
    total: Number(row.total ?? 0),
    limit: Number(row.limit ?? 50),
    offset: Number(row.offset ?? 0),
  };
}

export async function getCashTransfer(id: string): Promise<CashTransferRow> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_employee_cash_transfer_get", {
    p_transfer_id: id,
  });
  if (error) throw new Error(error.message);
  return mapTransfer((data ?? {}) as Record<string, unknown>);
}

function mapCashRequest(raw: Record<string, unknown>): CashRequestRow {
  const statusRaw = String(raw.status ?? "PENDING");
  const status: CashRequestStatus =
    statusRaw === "CONFIRMED" || statusRaw === "REJECTED" || statusRaw === "REVERSED"
      ? statusRaw
      : "PENDING";
  const kind: CashRequestKind = raw.kind === "CHI" ? "CHI" : "THU";
  const linesRaw = Array.isArray(raw.lines) ? (raw.lines as Record<string, unknown>[]) : [];
  return {
    id: String(raw.id),
    code: String(raw.code ?? ""),
    kind,
    status,
    amountDong: Number(raw.amountDong ?? 0),
    paymentMethod: String(raw.paymentMethod ?? "CASH"),
    content: String(raw.content ?? ""),
    note: raw.note ? String(raw.note) : null,
    sourceType: raw.sourceType === "buy" ? "buy" : "sale",
    sourceId: String(raw.sourceId ?? ""),
    sourceCode: raw.sourceCode ? String(raw.sourceCode) : null,
    customerId: raw.customerId ? String(raw.customerId) : null,
    customerName: raw.customerName ? String(raw.customerName) : null,
    customerCccd: raw.customerCccd ? String(raw.customerCccd) : null,
    customerPhone: raw.customerPhone ? String(raw.customerPhone) : null,
    customerAddress: raw.customerAddress ? String(raw.customerAddress) : null,
    relatedStaffName: raw.relatedStaffName ? String(raw.relatedStaffName) : null,
    relatedGoldAccountCode: raw.relatedGoldAccountCode
      ? String(raw.relatedGoldAccountCode)
      : null,
    requestedByEmail: String(raw.requestedByEmail ?? ""),
    createdAt: String(raw.createdAt ?? ""),
    cashAccountCode: raw.cashAccountCode ? String(raw.cashAccountCode) : null,
    confirmedByEmail: raw.confirmedByEmail ? String(raw.confirmedByEmail) : null,
    confirmedAt: raw.confirmedAt ? String(raw.confirmedAt) : null,
    rejectedByEmail: raw.rejectedByEmail ? String(raw.rejectedByEmail) : null,
    rejectedAt: raw.rejectedAt ? String(raw.rejectedAt) : null,
    rejectReason: raw.rejectReason ? String(raw.rejectReason) : null,
    lines: linesRaw.map((l) => ({
      name: String(l.name ?? ""),
      purity: l.purity != null ? formatGoldAgeSellDisplay(String(l.purity)) : null,
      unit: l.unit != null ? String(l.unit) : null,
      quantity: l.quantity != null ? Number(l.quantity) : null,
      weight: l.weight != null ? Number(l.weight) : null,
      unitPriceDong: l.unitPriceDong != null ? Number(l.unitPriceDong) : null,
      amountDong: l.amountDong != null ? Number(l.amountDong) : null,
      skuId: l.skuId ? String(l.skuId) : null,
      msp: l.msp ? String(l.msp).trim() || null : null,
    })),
    canConfirm: Boolean(raw.canConfirm),
    canReject: Boolean(raw.canReject),
    voucherDiscountDong:
      raw.voucherDiscountDong != null ? Number(raw.voucherDiscountDong) : undefined,
    voucherCodes: raw.voucherCodes != null ? String(raw.voucherCodes) : null,
  };
}

function splitIntegerDong(totalDong: number, parts: number): number[] {
  if (parts <= 0) return [];
  if (!Number.isFinite(totalDong) || totalDong <= 0) {
    return Array.from({ length: parts }, () => 0);
  }
  const base = Math.floor(totalDong / parts);
  const out = Array.from({ length: parts }, () => base);
  out[parts - 1] += totalDong - base * parts;
  return out;
}

async function enrichCashRequestBuybackVouchers(
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  request: CashRequestRow,
): Promise<CashRequestRow> {
  if (request.kind !== "CHI" || request.sourceType !== "buy" || !request.sourceId) {
    return request;
  }
  const { data: buy } = await supabase
    .from("pos_buys")
    .select("buyback_invoice_id, buyback_base_dong, buyback_amount_dong, buyback_voucher_id")
    .eq("id", request.sourceId)
    .maybeSingle();
  const baseDong = Number(buy?.buyback_base_dong ?? 0);
  const payDong = Number(buy?.buyback_amount_dong ?? 0);
  const voucherId = buy?.buyback_voucher_id ? String(buy.buyback_voucher_id) : "";
  const invoiceId = buy?.buyback_invoice_id ? String(buy.buyback_invoice_id) : "";
  if (!voucherId || !invoiceId || baseDong <= 0 || payDong <= 0 || baseDong <= payDong) {
    return request;
  }
  const { data: voucher } = await supabase
    .from("pos_vouchers")
    .select("code")
    .eq("id", voucherId)
    .maybeSingle();
  const { data: invoice } = await supabase
    .from("pos_invoices")
    .select("sale_id")
    .eq("id", invoiceId)
    .maybeSingle();
  const saleId = invoice?.sale_id ? String(invoice.sale_id) : "";
  let lines = request.lines;
  if (lines.some((line) => !line.skuId)) {
    const { data: buyItems } = await supabase
      .from("pos_buy_items")
      .select("sku_id")
      .eq("buy_id", request.sourceId)
      .order("id");
    if ((buyItems ?? []).length === lines.length) {
      lines = lines.map((line, index) => ({
        ...line,
        skuId: line.skuId || (buyItems?.[index]?.sku_id ? String(buyItems[index].sku_id) : null),
      }));
    }
  }
  if (saleId) {
    const { data: saleLines } = await supabase
      .from("pos_sale_items")
      .select("sku_id, total_price_dong")
      .eq("sale_id", saleId)
      .order("id");
    const saleBySku = new Map<string, number[]>();
    for (const row of saleLines ?? []) {
      const skuId = row.sku_id ? String(row.sku_id) : "";
      if (!skuId) continue;
      const list = saleBySku.get(skuId) ?? [];
      list.push(Number(row.total_price_dong ?? 0));
      saleBySku.set(skuId, list);
    }
    const ycIdxBySku = new Map<string, number[]>();
    lines.forEach((line, index) => {
      const skuId = line.skuId ? String(line.skuId) : "";
      if (!skuId) return;
      const list = ycIdxBySku.get(skuId) ?? [];
      list.push(index);
      ycIdxBySku.set(skuId, list);
    });
    const next = lines.map((line) => ({ ...line }));
    for (const [skuId, indexes] of ycIdxBySku) {
      const saleAmounts = saleBySku.get(skuId) ?? [];
      if (saleAmounts.length === 0 || indexes.length === 0) continue;
      if (saleAmounts.length === indexes.length) {
        indexes.forEach((lineIndex, i) => {
          if (saleAmounts[i] > 0) next[lineIndex] = { ...next[lineIndex], amountDong: saleAmounts[i] };
        });
        continue;
      }
      const shares = splitIntegerDong(
        saleAmounts.reduce((sum, amount) => sum + amount, 0),
        indexes.length,
      );
      indexes.forEach((lineIndex, i) => {
        if (shares[i] > 0) next[lineIndex] = { ...next[lineIndex], amountDong: shares[i] };
      });
    }
    lines = next;
  }
  return {
    ...request,
    lines,
    voucherDiscountDong: baseDong - payDong,
    voucherCodes: voucher?.code ? String(voucher.code) : request.voucherCodes ?? null,
  };
}

async function enrichCashRequestSaleVouchers(
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  request: CashRequestRow,
): Promise<CashRequestRow> {
  if (request.kind !== "THU" || request.sourceType !== "sale" || !request.sourceId) {
    return request;
  }
  if (request.voucherDiscountDong != null && request.voucherCodes) return request;

  const [saleRes, snapRes] = await Promise.all([
    supabase
      .from("pos_sales")
      .select("voucher_discount_dong")
      .eq("id", request.sourceId)
      .maybeSingle(),
    supabase
      .from("pos_sale_voucher_snapshots")
      .select("voucher_code")
      .eq("sale_id", request.sourceId),
  ]);
  const discount = Number(saleRes.data?.voucher_discount_dong ?? 0);
  const codes = Array.from(
    new Set((snapRes.data ?? []).map((r) => String(r.voucher_code ?? "").trim()).filter(Boolean)),
  );
  return {
    ...request,
    voucherDiscountDong: discount > 0 ? discount : request.voucherDiscountDong,
    voucherCodes: codes.length > 0 ? codes.join(", ") : request.voucherCodes ?? null,
  };
}

async function enrichCashRequestMsp(
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  request: CashRequestRow,
): Promise<CashRequestRow> {
  if (request.lines.length === 0) return request;
  if (request.lines.every((line) => line.msp)) return request;

  let skuIds = request.lines
    .map((line) => line.skuId)
    .filter((id): id is string => Boolean(id));

  if (skuIds.length === 0 && request.sourceId) {
    const table = request.sourceType === "buy" ? "pos_buy_items" : "pos_sale_items";
    const fk = request.sourceType === "buy" ? "buy_id" : "sale_id";
    const { data } = await supabase.from(table).select("sku_id").eq(fk, request.sourceId);
    skuIds = (data ?? [])
      .map((row) => (row.sku_id ? String(row.sku_id) : ""))
      .filter(Boolean);
    if (skuIds.length === request.lines.length) {
      request = {
        ...request,
        lines: request.lines.map((line, index) => ({
          ...line,
          skuId: line.skuId || skuIds[index] || null,
        })),
      };
    }
  }

  const mspBySku = await loadMspBySkuIds(
    request.lines.map((line) => line.skuId).filter((id): id is string => Boolean(id)),
  );
  return {
    ...request,
    lines: request.lines.map((line) => ({
      ...line,
      msp: line.msp || (line.skuId ? mspBySku.get(line.skuId) ?? null : null),
    })),
  };
}

async function attachCustomerContacts(
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  items: CashRequestRow[],
): Promise<CashRequestRow[]> {
  const ids = Array.from(
    new Set(items.map((i) => i.customerId).filter((id): id is string => Boolean(id))),
  );
  if (ids.length === 0) return items;
  const { data, error } = await supabase
    .from("pos_customers")
    .select("id, phone, address")
    .in("id", ids);
  if (error || !data) return items;
  const byId = new Map(
    data.map((c) => [
      String(c.id),
      {
        phone: c.phone ? String(c.phone) : null,
        address: c.address ? String(c.address) : null,
      },
    ]),
  );
  return items.map((item) => {
    if (!item.customerId) return item;
    const hit = byId.get(item.customerId);
    if (!hit) return item;
    return {
      ...item,
      customerPhone: item.customerPhone || hit.phone,
      customerAddress: item.customerAddress || hit.address,
    };
  });
}

export async function listCashRequests(input?: {
  status?: string | null;
  paymentMethod?: string | null;
  limit?: number;
  offset?: number;
}): Promise<CashRequestListPage> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_employee_cash_request_list", {
    p_status: input?.status || null,
    p_limit: input?.limit ?? 50,
    p_offset: input?.offset ?? 0,
  });
  if (error) throw new Error(error.message);
  const row = (data ?? {}) as Record<string, unknown>;
  let items = ((row.items as Record<string, unknown>[]) ?? []).map(mapCashRequest);
  const methodFilter = input?.paymentMethod?.trim().toUpperCase() || null;
  if (methodFilter) {
    items = items.filter((i) => i.paymentMethod.toUpperCase() === methodFilter);
  }
  items = await attachCustomerContacts(supabase, items);
  items = await Promise.all(
    items.map(async (r) =>
      enrichCashRequestBuybackVouchers(supabase, await enrichCashRequestSaleVouchers(supabase, r)),
    ),
  );
  return {
    items,
    total: methodFilter ? items.length : Number(row.total ?? 0),
    limit: Number(row.limit ?? 50),
    offset: Number(row.offset ?? 0),
  };
}

/** Load one YC for print / status (QV In phiếu after issue). */
export async function getCashRequest(id: string): Promise<CashRequestRow> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_employee_cash_request_get", {
    p_request_id: id,
  });
  if (error) throw new Error(error.message);
  const [enriched] = await attachCustomerContacts(supabase, [
    mapCashRequest((data ?? {}) as Record<string, unknown>),
  ]);
  const withVoucher = await enrichCashRequestBuybackVouchers(
    supabase,
    await enrichCashRequestSaleVouchers(supabase, enriched),
  );
  return enrichCashRequestMsp(supabase, withVoucher);
}

/** QV: load YC theo HĐ/phiếu mua (không cần list QT). */
export async function getCashRequestBySource(input: {
  sourceType: "sale" | "buy";
  sourceId: string;
  kind?: "THU" | "CHI" | null;
}): Promise<CashRequestRow> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_employee_cash_request_get_by_source", {
    p_source_type: input.sourceType,
    p_source_id: input.sourceId,
    p_kind: input.kind ?? null,
  });
  if (error) throw new Error(error.message);
  const [enriched] = await attachCustomerContacts(supabase, [
    mapCashRequest((data ?? {}) as Record<string, unknown>),
  ]);
  const withVoucher = await enrichCashRequestBuybackVouchers(
    supabase,
    await enrichCashRequestSaleVouchers(supabase, enriched),
  );
  return enrichCashRequestMsp(supabase, withVoucher);
}
