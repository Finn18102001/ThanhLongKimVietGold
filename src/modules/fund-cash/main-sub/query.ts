// START - Cursor - P23 - 25/12/2026
import { cache } from "react";
import { createServerSupabase } from "@/shared/supabase/server";
import type {
  CashFundState,
  Discrepancy,
  DiscrepancyPage,
  FundAccountSummary,
  FundLedgerRow,
  FundReport,
  FundSession,
  FundShift,
  FundStoreAccount,
  FundTransfer,
  OwnerOption,
  Paged,
  ShiftKpi,
} from "./types";

type Raw = Record<string, unknown>;

const num = (v: unknown) => Number(v ?? 0);
const numOrNull = (v: unknown) => (v == null ? null : Number(v));
const str = (v: unknown) => String(v ?? "");
const strOrNull = (v: unknown) => (v == null || v === "" ? null : String(v));
const kind = (v: unknown) => (String(v ?? "").toUpperCase() === "BANK" ? "BANK" : "CASH") as "CASH" | "BANK";

/** Strip RPC code prefix (`CASH_FUND_INSUFFICIENT: ...`) so staff only read the sentence. */
export function cleanFundError(message: string | null | undefined): string {
  return String(message ?? "").replace(/^[A-Z][A-Z0-9_]+:\s*/, "").trim();
}

export function mapFundSession(raw: unknown): FundSession | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Raw;
  if (!r.id) return null;
  return {
    id: str(r.id),
    qtAccountId: str(r.qtAccountId),
    qtAccountCode: str(r.qtAccountCode),
    qtAccountName: str(r.qtAccountName),
    fundRole: r.fundRole === "SUB" ? "SUB" : "MAIN",
    loginEmail: str(r.loginEmail),
    ownerEmail: str(r.ownerEmail),
    ownerName: strOrNull(r.ownerName),
    status: r.status === "CLOSED" ? "CLOSED" : "ACTIVE",
    openedAt: str(r.openedAt),
    closedAt: strOrNull(r.closedAt),
    closeReason: strOrNull(r.closeReason),
    openingCashDong: num(r.openingCashDong),
    openingBankDong: num(r.openingBankDong),
    countedCashDong: numOrNull(r.countedCashDong),
    countedBankDong: numOrNull(r.countedBankDong),
    diffCashDong: num(r.diffCashDong),
    diffBankDong: num(r.diffBankDong),
    parentSessionId: strOrNull(r.parentSessionId),
    // START - ECO0692_ANHNT - P26 - 28/12/2026
    closeCheck: r.closeCheck === "CHECKED" || r.closeCheck === "UNCHECKED" ? r.closeCheck : null,
    closeExpectedCashDong: numOrNull(r.closeExpectedCashDong),
    closeExpectedBankDong: numOrNull(r.closeExpectedBankDong),
    closeCountedCashDong: numOrNull(r.closeCountedCashDong),
    closeCountedBankDong: numOrNull(r.closeCountedBankDong),
    closeDiffCashDong: numOrNull(r.closeDiffCashDong),
    closeDiffBankDong: numOrNull(r.closeDiffBankDong),
    // END - ECO0692_ANHNT - P26 - 28/12/2026
  };
}

function mapStore(raw: unknown): FundStoreAccount | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Raw;
  if (!r.id) return null;
  return { id: str(r.id), code: str(r.code), name: str(r.name), balanceDong: num(r.balanceDong) };
}

export function mapFundTransfer(r: Raw): FundTransfer {
  const s = str(r.status);
  return {
    id: str(r.id),
    code: str(r.code),
    status: s === "CONFIRMED" || s === "CANCELLED" ? s : "PENDING",
    amountDong: num(r.amountDong),
    moneyKind: kind(r.moneyKind),
    content: str(r.content),
    fromAccountId: str(r.fromAccountId),
    fromAccountCode: str(r.fromAccountCode),
    fromAccountName: str(r.fromAccountName),
    toAccountId: str(r.toAccountId),
    toAccountCode: str(r.toAccountCode),
    toAccountName: str(r.toAccountName),
    createdByEmail: str(r.createdByEmail),
    createdOwnerEmail: strOrNull(r.createdOwnerEmail),
    createdAt: str(r.createdAt),
    confirmedByEmail: strOrNull(r.confirmedByEmail),
    confirmedOwnerEmail: strOrNull(r.confirmedOwnerEmail),
    confirmedAt: strOrNull(r.confirmedAt),
    cancelledByEmail: strOrNull(r.cancelledByEmail),
    cancelledAt: strOrNull(r.cancelledAt),
    cancelReason: strOrNull(r.cancelReason),
    canConfirm: Boolean(r.canConfirm),
    canCancel: Boolean(r.canCancel),
  };
}

function mapLedger(r: Raw): FundLedgerRow {
  return {
    id: str(r.id),
    occurredAt: str(r.occurredAt),
    txnType: str(r.txnType),
    direction: r.direction === "OUT" ? "OUT" : "IN",
    amountDong: num(r.amountDong),
    balanceAfterDong: numOrNull(r.balanceAfterDong),
    moneyKind: kind(r.moneyKind),
    accountCode: str(r.accountCode),
    content: str(r.content),
    referenceCode: strOrNull(r.referenceCode),
    actorEmail: str(r.actorEmail),
    ownerEmail: strOrNull(r.ownerEmail),
  };
}

function mapKpi(raw: unknown): ShiftKpi {
  const r = (raw ?? {}) as Raw;
  return {
    accountCode: str(r.accountCode),
    openingDong: num(r.openingDong),
    inDong: num(r.inDong),
    outDong: num(r.outDong),
    transferInDong: num(r.transferInDong),
    transferOutDong: num(r.transferOutDong),
    closingDong: num(r.closingDong),
  };
}

function mapDiscrepancy(r: Raw): Discrepancy {
  const t = str(r.resolutionType);
  return {
    id: str(r.id),
    code: str(r.code),
    status: r.status === "RESOLVED" ? "RESOLVED" : "OPEN",
    loginEmail: str(r.loginEmail),
    ownerEmail: str(r.ownerEmail),
    ownerName: strOrNull(r.ownerName),
    sessionOpenedAt: str(r.sessionOpenedAt),
    expectedCashDong: num(r.expectedCashDong),
    expectedBankDong: num(r.expectedBankDong),
    countedCashDong: num(r.countedCashDong),
    countedBankDong: num(r.countedBankDong),
    diffCashDong: num(r.diffCashDong),
    diffBankDong: num(r.diffBankDong),
    resolutionType:
      t === "COUNTED_OK" || t === "MISSING_IN_OUT" || t === "OTHER" ? t : null,
    resolutionBasis: r.resolutionBasis === "SYSTEM" || r.resolutionBasis === "COUNTED" ? r.resolutionBasis : null, // ECO0692_ANHNT - P26 - 28/12/2026
    resolutionReason: strOrNull(r.resolutionReason),
    resolvedByEmail: strOrNull(r.resolvedByEmail),
    resolvedAt: strOrNull(r.resolvedAt),
    qtAccountCode: str(r.qtAccountCode),
    qtAccountName: str(r.qtAccountName),
    phase: r.phase === "CLOSING" ? "CLOSING" : "OPENING", // ECO0692_ANHNT - P26 - 28/12/2026
  };
}

function page<T>(row: Raw, items: T[]): Paged<T> {
  return {
    items,
    total: num(row.total),
    limit: num(row.limit) || items.length,
    offset: num(row.offset),
  };
}

function itemsOf(row: Raw): Raw[] {
  return Array.isArray(row.items) ? (row.items as Raw[]) : [];
}

/** Request-deduped: layout gate + page share one call. Returns null on any failure (gate fails open to SQL). */
export const getCashFundState = cache(async (): Promise<CashFundState | null> => {
  try {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_cash_fund_my_state");
    if (error) return null;
    const r = (data ?? {}) as Raw;
    const qt = r.qtAccount as Raw | null | undefined;
    return {
      flagOn: Boolean(r.flagOn),
      role: r.role === "MAIN" || r.role === "SUB" ? r.role : null,
      qtAccount: qt?.id ? { id: str(qt.id), code: str(qt.code), name: str(qt.name) } : null,
      storeCash: mapStore(r.storeCash),
      storeBank: mapStore(r.storeBank),
      mySession: mapFundSession(r.mySession),
      mainSession: mapFundSession(r.mainSession),
      needsOpening: Boolean(r.needsOpening),
      blocked: Boolean(r.blocked),
      isPrimaryDevice: Boolean(r.isPrimaryDevice),
      canCloseShift: Boolean(r.canCloseShift),
      openDiscrepancies: (Array.isArray(r.openDiscrepancies) ? (r.openDiscrepancies as Raw[]) : []).map(
        (d) => ({
          id: str(d.id),
          code: str(d.code),
          sessionOpenedAt: str(d.sessionOpenedAt),
          ownerEmail: str(d.ownerEmail),
          ownerName: strOrNull(d.ownerName),
          diffCashDong: num(d.diffCashDong),
          diffBankDong: num(d.diffBankDong),
        }),
      ),
    };
  } catch {
    return null;
  }
});

// START - ECO0692_ANHNT - P26 - 28/12/2026
export const getDiscrepancyBadge = cache(
  async (): Promise<{ unseen: number; open: number; uncheckedUnseen: number }> => {
    try {
      const supabase = await createServerSupabase();
      const { data, error } = await supabase.rpc("pos_cash_fund_discrepancy_badge");
      if (error) return { unseen: 0, open: 0, uncheckedUnseen: 0 };
      const r = (data ?? {}) as Raw;
      return { unseen: num(r.unseen), open: num(r.open), uncheckedUnseen: num(r.uncheckedUnseen) };
    } catch {
      return { unseen: 0, open: 0, uncheckedUnseen: 0 };
    }
  },
);

export async function listUncheckedFundSessions(input?: {
  limit?: number;
  offset?: number;
}): Promise<Paged<FundSession>> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_cash_fund_unchecked_sessions", {
    p_limit: input?.limit ?? 10,
    p_offset: input?.offset ?? 0,
  });
  if (error) throw new Error(cleanFundError(error.message));
  const row = (data ?? {}) as Raw;
  return page(
    row,
    itemsOf(row)
      .map((s) => mapFundSession(s))
      .filter((s): s is FundSession => s != null),
  );
}
// END - ECO0692_ANHNT - P26 - 28/12/2026

export async function listOwnerOptions(): Promise<OwnerOption[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_cash_fund_owner_options");
  if (error) throw new Error(cleanFundError(error.message));
  return itemsOf((data ?? {}) as Raw).map((o) => ({
    id: str(o.id),
    fullName: str(o.fullName),
    email: str(o.email),
    role: str(o.role),
  }));
}

export async function listFundAccounts(): Promise<FundAccountSummary[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_cash_fund_accounts");
  if (error) throw new Error(cleanFundError(error.message));
  return itemsOf((data ?? {}) as Raw).map((a) => ({
    id: str(a.id),
    code: str(a.code),
    name: str(a.name),
    fundRole: a.fundRole === "SUB" ? "SUB" : "MAIN",
    loginEmail: str(a.loginEmail),
    cashAccountCode: str(a.cashAccountCode),
    cashBalanceDong: num(a.cashBalanceDong),
    bankAccountCode: str(a.bankAccountCode),
    bankBalanceDong: num(a.bankBalanceDong),
    activeSession: mapFundSession(a.activeSession),
  }));
}

export async function listFundTransfers(input?: {
  status?: string | null;
  limit?: number;
  offset?: number;
}): Promise<Paged<FundTransfer>> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_cash_fund_transfer_list", {
    p_status: input?.status || null,
    p_limit: input?.limit ?? 20,
    p_offset: input?.offset ?? 0,
  });
  if (error) throw new Error(cleanFundError(error.message));
  const row = (data ?? {}) as Raw;
  return page(row, itemsOf(row).map(mapFundTransfer));
}

export async function getFundShift(input?: {
  sessionId?: string | null;
  limit?: number;
  offset?: number;
}): Promise<FundShift> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_cash_fund_shift", {
    p_session_id: input?.sessionId || null,
    p_limit: input?.limit ?? 20,
    p_offset: input?.offset ?? 0,
  });
  if (error) throw new Error(cleanFundError(error.message));
  const r = (data ?? {}) as Raw;
  const kpi = r.kpi as Raw | undefined;
  return {
    session: mapFundSession(r.session),
    kpi: kpi ? { cash: mapKpi(kpi.cash), bank: mapKpi(kpi.bank) } : null,
    rows: (Array.isArray(r.rows) ? (r.rows as Raw[]) : []).map(mapLedger),
    total: num(r.total),
    limit: num(r.limit) || 20,
    offset: num(r.offset),
  };
}

export async function listFundSessions(input?: {
  qtAccountId?: string | null;
  from?: string | null;
  to?: string | null;
  limit?: number;
  offset?: number;
}): Promise<Paged<FundSession>> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_cash_fund_session_list", {
    p_qt_account_id: input?.qtAccountId || null,
    p_from: input?.from || null,
    p_to: input?.to || null,
    p_limit: input?.limit ?? 10,
    p_offset: input?.offset ?? 0,
  });
  if (error) throw new Error(cleanFundError(error.message));
  const row = (data ?? {}) as Raw;
  return page(
    row,
    itemsOf(row)
      .map((s) => mapFundSession(s))
      .filter((s): s is FundSession => s != null),
  );
}

export async function getFundReport(input?: {
  qtAccountId?: string | null;
  from?: string | null;
  to?: string | null;
  limit?: number;
  offset?: number;
}): Promise<FundReport> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_cash_fund_report", {
    p_qt_account_id: input?.qtAccountId || null,
    p_from: input?.from || null,
    p_to: input?.to || null,
    p_limit: input?.limit ?? 20,
    p_offset: input?.offset ?? 0,
  });
  if (error) throw new Error(cleanFundError(error.message));
  const r = (data ?? {}) as Raw;
  const qt = (r.qtAccount ?? {}) as Raw;
  const bal = (r.balance ?? {}) as Raw;
  const sum = (r.summary ?? {}) as Raw;
  return {
    qtAccount: {
      id: str(qt.id),
      code: str(qt.code),
      name: str(qt.name),
      fundRole: qt.fundRole === "SUB" ? "SUB" : "MAIN",
    },
    from: str(r.from),
    to: str(r.to),
    isToday: Boolean(r.isToday),
    balance: { cashDong: num(bal.cashDong), bankDong: num(bal.bankDong), totalDong: num(bal.totalDong) },
    summary: {
      inCashDong: num(sum.inCashDong),
      inBankDong: num(sum.inBankDong),
      outCashDong: num(sum.outCashDong),
      outBankDong: num(sum.outBankDong),
      inCount: num(sum.inCount),
      outCount: num(sum.outCount),
    },
    days: (Array.isArray(r.days) ? (r.days as Raw[]) : []).map((d) => ({
      date: str(d.date),
      inDong: num(d.inDong),
      outDong: num(d.outDong),
    })),
    rows: (Array.isArray(r.rows) ? (r.rows as Raw[]) : []).map(mapLedger),
    total: num(r.total),
    limit: num(r.limit) || 20,
    offset: num(r.offset),
  };
}

export async function listDiscrepancies(input?: {
  status?: "OPEN" | "RESOLVED";
  from?: string | null;
  to?: string | null;
  ownerEmail?: string | null;
  limit?: number;
  offset?: number;
}): Promise<DiscrepancyPage> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_cash_fund_discrepancy_list", {
    p_status: input?.status ?? "OPEN",
    p_from: input?.from || null,
    p_to: input?.to || null,
    p_owner_email: input?.ownerEmail || null,
    p_limit: input?.limit ?? 10,
    p_offset: input?.offset ?? 0,
  });
  if (error) throw new Error(cleanFundError(error.message));
  const row = (data ?? {}) as Raw;
  return {
    ...page(row, itemsOf(row).map(mapDiscrepancy)),
    owners: (Array.isArray(row.owners) ? (row.owners as Raw[]) : []).map((o) => ({
      email: str(o.email),
      name: strOrNull(o.name),
    })),
  };
}
// END - Cursor - P23 - 25/12/2026
