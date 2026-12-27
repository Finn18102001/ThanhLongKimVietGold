import { cache } from "react";
import { addVnCalendarDays, formatVnIsoDate } from "@/shared/lib/datetime"; // Cursor - cashflow-full-load - 22/12/2026
import { createServerSupabase } from "@/shared/supabase/server";
import type {
  CapitalSnapshot,
  CashAccountCard,
  CashflowOverview,
  CashLedgerFilters,
  CashLedgerPage,
  CashLedgerRow,
  CashObligationRow,
  CashPeriodAccountKpi,
  CashPeriodSummary,
  CashTxnType,
} from "./types";

function mapAccount(raw: Record<string, unknown> | null): CashAccountCard | null {
  if (!raw) return null;
  return {
    id: String(raw.id),
    code: String(raw.code),
    name: String(raw.name),
    accountType: String(raw.accountType) === "BANK" ? "BANK" : "CASH",
    balanceDong: Number(raw.balanceDong ?? 0),
    inTodayDong: Number(raw.inTodayDong ?? 0),
    outTodayDong: Number(raw.outTodayDong ?? 0),
    txnToday: Number(raw.txnToday ?? 0),
  };
}

export function defaultCashflowRange(businessDate?: string): { from: string; to: string } {
  const to = businessDate ?? new Date().toISOString().slice(0, 10);
  return { from: addVnCalendarDays(to, -6), to };
}

// START - Cursor - cashflow-full-load - 22/12/2026
/** First business date (VN) in the cash ledger — default «Từ ngày» = full history. */
export async function getCashLedgerStartDate(allBranches = false): Promise<string | null> {
  const supabase = await createServerSupabase();
  const { getPosSession } = await import("@/shared/auth/session");
  const { wantsAllBranches } = await import("@/modules/branch/scope");
  const { readCurrentBranchId } = await import("@/shared/lib/branch-stock");
  const session = await getPosSession();
  const scopedAll = wantsAllBranches(allBranches, session?.role);
  let builder = supabase
    .from("pos_cash_ledger")
    .select("occurred_at")
    .order("occurred_at", { ascending: true })
    .limit(1);
  if (!scopedAll) {
    builder = builder.eq("branch_id", await readCurrentBranchId(supabase));
  }
  const { data, error } = await builder.maybeSingle();
  if (error || !data?.occurred_at) return null;
  return formatVnIsoDate(new Date(String(data.occurred_at)));
}
// END - Cursor - cashflow-full-load - 22/12/2026

/** Request-scoped cache: period summary reuses the same overview as the page. */
export const getCashflowOverview = cache(async (allBranches = false): Promise<CashflowOverview> => {
  const supabase = await createServerSupabase();
  const { getPosSession } = await import("@/shared/auth/session");
  const { wantsAllBranches } = await import("@/modules/branch/scope");
  const session = await getPosSession();
  const { data, error } = await supabase.rpc("pos_cashflow_overview", {
    p_all_branches: wantsAllBranches(allBranches, session?.role),
  });
  if (error) throw new Error(error.message);
  const raw = data as Record<string, unknown>;
  const seven = (raw.sevenDay ?? {}) as Record<string, unknown>;
  return {
    businessDate: String(raw.businessDate),
    cash: mapAccount((raw.cash ?? null) as Record<string, unknown> | null),
    bank: mapAccount((raw.bank ?? null) as Record<string, unknown> | null),
    // START - Cursor - P23 - 25/12/2026
    accounts: ((raw.accounts ?? []) as Array<Record<string, unknown>>)
      .map((a) => mapAccount(a))
      .filter((a): a is CashAccountCard => a != null),
    // END - Cursor - P23 - 25/12/2026
    availableDong: Number(raw.availableDong ?? 0),
    sevenDay: {
      inDong: Number(seven.inDong ?? 0),
      outDong: Number(seven.outDong ?? 0),
      netDong: Number(seven.netDong ?? 0),
    },
    receivableDong: Number(raw.receivableDong ?? 0),
    payableDong: Number(raw.payableDong ?? 0),
    stockCapitalDong: Number(raw.stockCapitalDong ?? 0),
  };
});

export async function getCashLedger(filters: CashLedgerFilters): Promise<CashLedgerPage> {
  const supabase = await createServerSupabase();
  const limit = Math.min(Math.max(filters.limit ?? 50, 1), 5000);
  const offset = Math.max(filters.offset ?? 0, 0);
  const { getPosSession } = await import("@/shared/auth/session");
  const { wantsAllBranches } = await import("@/modules/branch/scope");
  const session = await getPosSession();
  const { data, error } = await supabase.rpc("pos_cashflow_list", {
    p_from: filters.from,
    p_to: filters.to,
    p_account_id: filters.accountId || null,
    p_txn_type: filters.txnType || null,
    p_direction: filters.direction || null,
    p_q: filters.q || null,
    p_limit: limit,
    p_offset: offset,
    p_all_branches: wantsAllBranches(filters.allBranches, session?.role),
  });
  if (error) throw new Error(error.message);
  const raw = data as Record<string, unknown>;
  const items = ((raw.items ?? []) as Array<Record<string, unknown>>).map(
    (row): CashLedgerRow => ({
      id: String(row.id),
      occurredAt: String(row.occurredAt),
      txnType: String(row.txnType) as CashTxnType,
      direction: String(row.direction) === "OUT" ? "OUT" : "IN",
      amountDong: Number(row.amountDong ?? 0),
      balanceAfterDong: Number(row.balanceAfterDong ?? 0),
      content: String(row.content ?? ""),
      accountCode: String(row.accountCode ?? ""),
      accountName: String(row.accountName ?? ""),
      referenceCode: row.referenceCode == null ? null : String(row.referenceCode),
      actorEmail: String(row.actorEmail ?? ""),
      customerName:
        row.customerName == null || String(row.customerName).trim() === ""
          ? null
          : String(row.customerName),
      customerCitizenId:
        row.customerCitizenId == null || String(row.customerCitizenId).trim() === ""
          ? null
          : String(row.customerCitizenId),
      branchName: String(row.branchName ?? ""),
    }),
  );
  return {
    items,
    total: Number(raw.total ?? 0),
    limit,
    offset,
    sumInDong: Number(raw.sumInDong ?? 0),
    sumOutDong: Number(raw.sumOutDong ?? 0),
    netDong: Number(raw.netDong ?? 0),
  };
}

/**
 * Tồn đầu / thu / chi / tồn cuối theo khoảng ngày.
 * PERF: one slim RPC (no customer joins) instead of 4× pos_cashflow_list.
 */
// START - ECO0692_ANHNT - perf-cashflow-invoice - 16/12/2026
export async function getCashPeriodSummary(
  from: string,
  to: string,
  allBranches = false,
): Promise<CashPeriodSummary> {
  const supabase = await createServerSupabase();
  const { getPosSession } = await import("@/shared/auth/session");
  const { wantsAllBranches } = await import("@/modules/branch/scope");
  const session = await getPosSession();
  const { data, error } = await supabase.rpc("pos_cashflow_period_summary", {
    p_from: from,
    p_to: to,
    p_all_branches: wantsAllBranches(allBranches, session?.role),
  });
  if (error) throw new Error(error.message);
  const raw = data as Record<string, unknown>;
  const mapKpi = (row: Record<string, unknown> | null): CashPeriodAccountKpi | null => {
    if (!row) return null;
    return {
      accountId: String(row.accountId),
      accountCode: String(row.accountCode ?? ""),
      accountName: String(row.accountName ?? ""),
      accountType: String(row.accountType) === "BANK" ? "BANK" : "CASH",
      openingDong: Number(row.openingDong ?? 0),
      inDong: Number(row.inDong ?? 0),
      outDong: Number(row.outDong ?? 0),
      closingDong: Number(row.closingDong ?? 0),
    };
  };
  const cash = mapKpi((raw.cash ?? null) as Record<string, unknown> | null);
  const bank = mapKpi((raw.bank ?? null) as Record<string, unknown> | null);
  const total = (raw.total ?? {}) as Record<string, unknown>;
  return {
    from: String(raw.from ?? from),
    to: String(raw.to ?? to),
    cash,
    bank,
    // START - Cursor - P23 - 25/12/2026
    accounts: ((raw.accounts ?? []) as Array<Record<string, unknown>>)
      .map((a) => mapKpi(a))
      .filter((a): a is CashPeriodAccountKpi => a != null),
    // END - Cursor - P23 - 25/12/2026
    total: {
      openingDong: Number(total.openingDong ?? 0),
      inDong: Number(total.inDong ?? 0),
      outDong: Number(total.outDong ?? 0),
      closingDong: Number(total.closingDong ?? 0),
    },
  };
}
// END - ECO0692_ANHNT - perf-cashflow-invoice - 16/12/2026

export async function getCapitalSnapshot(allBranches = false): Promise<CapitalSnapshot> {
  const supabase = await createServerSupabase();
  const { getPosSession } = await import("@/shared/auth/session");
  const { wantsAllBranches } = await import("@/modules/branch/scope");
  const session = await getPosSession();
  const { data, error } = await supabase.rpc("pos_cashflow_capital_by_group", {
    p_all_branches: wantsAllBranches(allBranches, session?.role),
  });
  if (error) throw new Error(error.message);
  const raw = data as Record<string, unknown>;
  return {
    totalDong: Number(raw.totalDong ?? 0),
    groups: ((raw.groups ?? []) as Array<Record<string, unknown>>).map((row) => ({
      groupName: String(row.groupName),
      capitalDong: Number(row.capitalDong ?? 0),
      sharePercent: Number(row.sharePercent ?? 0),
    })),
  };
}

/**
 * Orders that generated a cash debt:
 * - RECEIVABLE: customer order invoices (PREORDER/DEPOSIT) still owed by the customer
 * - PAYABLE: buys the shop owes the customer + stock receipts (Nhập hàng) still owed to supplier
 *   including NOT_RECEIVED slips that already took partial payment.
 * Reads order headers only — never posts into the cash ledger.
 */
export async function getCashObligations(allBranches = false): Promise<CashObligationRow[]> {
  const supabase = await createServerSupabase();
  const { getPosSession } = await import("@/shared/auth/session");
  const { wantsAllBranches } = await import("@/modules/branch/scope");
  const { readCurrentBranchId } = await import("@/shared/lib/branch-stock");
  const session = await getPosSession();
  const scopedAll = wantsAllBranches(allBranches, session?.role);
  const branchId = scopedAll ? null : await readCurrentBranchId(supabase);

  let salesQ = supabase
    .from("pos_sales")
    .select(
      "id, sale_no, completed_at, total_dong, paid_dong, remaining_dong, payment_status, due_date, actor_email, transaction_type, fulfillment_status, pos_customers(name), pos_invoices(invoice_no)",
    )
    .eq("status", "COMPLETED")
    .is("voided_at", null)
    .in("transaction_type", ["PREORDER", "DEPOSIT"])
    .gt("remaining_dong", 0)
    // Match RPC: fulfillment_status is distinct from 'CANCELLED' (NULL kept).
    .or("fulfillment_status.is.null,fulfillment_status.neq.CANCELLED")
    .order("completed_at", { ascending: false })
    .limit(2000);
  let buysQ = supabase
    .from("pos_buys")
    .select(
      "id, buy_no, completed_at, total_dong, paid_dong, remaining_dong, payment_status, due_date, actor_email, pos_customers(name), pos_payables(total_dong, paid_dong, remaining_dong, status)",
    )
    .eq("status", "COMPLETED")
    .gt("remaining_dong", 0)
    .order("completed_at", { ascending: false })
    .limit(2000);
  let receiptsQ = supabase
    .from("pos_purchase_receipts")
    .select(
      "id, receipt_no, created_at, total_dong, paid_dong, remaining_dong, payment_status, actor_email, supplier_name, goods_status, voided_at",
    )
    .is("voided_at", null)
    .gt("remaining_dong", 0)
    // Match RPC: include NOT_RECEIVED / NULL; exclude CANCELLED only.
    .or("goods_status.is.null,goods_status.neq.CANCELLED")
    .order("created_at", { ascending: false })
    .limit(2000);
  if (branchId) {
    salesQ = salesQ.eq("branch_id", branchId);
    buysQ = buysQ.eq("branch_id", branchId);
    receiptsQ = receiptsQ.eq("branch_id", branchId);
  }
  const [salesRes, buysRes, receiptsRes] = await Promise.all([salesQ, buysQ, receiptsQ]);

  if (salesRes.error) throw new Error(salesRes.error.message);
  if (buysRes.error) throw new Error(buysRes.error.message);
  if (receiptsRes.error) throw new Error(receiptsRes.error.message);

  const first = <T,>(value: T | T[] | null): T | null =>
    Array.isArray(value) ? (value[0] ?? null) : value;

  const sales: CashObligationRow[] = (salesRes.data ?? []).map((row) => {
    const customer = first(row.pos_customers as { name: string } | { name: string }[] | null);
    const invoice = first(
      row.pos_invoices as { invoice_no: string } | { invoice_no: string }[] | null,
    );
    return {
      id: `sale-${row.id}`,
      side: "RECEIVABLE",
      code: String(row.sale_no ?? ""),
      invoiceNo: invoice?.invoice_no ? String(invoice.invoice_no) : null,
      occurredAt: String(row.completed_at ?? ""),
      partyName: customer?.name ? String(customer.name) : "Khách lẻ",
      transactionType: String(row.transaction_type ?? "SALE"),
      totalDong: Number(row.total_dong ?? 0),
      settledDong: Number(row.paid_dong ?? 0),
      remainingDong: Number(row.remaining_dong ?? 0),
      paymentStatus: String(row.payment_status ?? ""),
      actorEmail: String(row.actor_email ?? ""),
      dueDate: row.due_date ? String(row.due_date) : null,
    };
  });

  const buys: CashObligationRow[] = (buysRes.data ?? []).map((row) => {
    const customer = first(row.pos_customers as { name: string } | { name: string }[] | null);
    const payable = first(
      row.pos_payables as
        | { total_dong: number; paid_dong: number; remaining_dong: number; status: string }
        | { total_dong: number; paid_dong: number; remaining_dong: number; status: string }[]
        | null,
    );
    const payableOpen = payable != null && payable.status !== "CLOSED" && Number(payable.remaining_dong) > 0;
    return {
      id: `buy-${row.id}`,
      side: "PAYABLE",
      code: String(row.buy_no ?? ""),
      invoiceNo: null,
      occurredAt: String(row.completed_at ?? ""),
      partyName: customer?.name ? String(customer.name) : "Khách lẻ",
      transactionType: "BUY",
      totalDong: Number(payableOpen ? payable.total_dong : (row.total_dong ?? 0)),
      settledDong: Number(payableOpen ? payable.paid_dong : (row.paid_dong ?? 0)),
      remainingDong: Number(payableOpen ? payable.remaining_dong : (row.remaining_dong ?? 0)),
      paymentStatus: String(row.payment_status ?? ""),
      actorEmail: String(row.actor_email ?? ""),
      dueDate: row.due_date ? String(row.due_date) : null,
    };
  });

  const receipts: CashObligationRow[] = (receiptsRes.data ?? []).map((row) => ({
    id: `receipt-${row.id}`,
    side: "PAYABLE",
    code: String(row.receipt_no ?? ""),
    invoiceNo: null,
    occurredAt: String(row.created_at ?? ""),
    partyName: row.supplier_name ? String(row.supplier_name) : "Nhà cung cấp",
    transactionType: "STOCK_RECEIPT",
    totalDong: Number(row.total_dong ?? 0),
    settledDong: Number(row.paid_dong ?? 0),
    remainingDong: Number(row.remaining_dong ?? 0),
    paymentStatus: String(row.payment_status ?? ""),
    actorEmail: String(row.actor_email ?? ""),
    dueDate: null,
  }));

  return [...sales, ...buys, ...receipts].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
}
