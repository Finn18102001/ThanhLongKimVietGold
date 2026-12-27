"use server";

import { getPosSession } from "@/shared/auth/session";
import { assertAdminRead, assertAdminWrite } from "@/shared/auth/assert";
import { canAdminRead } from "@/shared/auth/permissions";
import { createServerSupabase } from "@/shared/supabase/server";
import {
  defaultCashflowRange,
  getCapitalSnapshot,
  getCashflowOverview,
  getCashLedger,
  getCashObligations,
  getCashPeriodSummary,
} from "./query";
import type { CashLedgerFilters } from "./types";

async function assertCashflowRead() {
  const session = await getPosSession();
  if (!session || !canAdminRead(session.role)) {
    throw new Error("Không có quyền xem dòng tiền.");
  }
  return session;
}

export async function fetchCashflowOverview(allBranches = false) {
  await assertCashflowRead();
  return getCashflowOverview(allBranches);
}

export async function fetchCashLedger(filters: CashLedgerFilters) {
  await assertCashflowRead();
  return getCashLedger(filters);
}

export async function fetchCashPeriodSummary(from: string, to: string, allBranches = false) {
  await assertCashflowRead();
  return getCashPeriodSummary(from, to, allBranches);
}

export async function fetchCapitalSnapshot(allBranches = false) {
  await assertCashflowRead();
  return getCapitalSnapshot(allBranches);
}

export async function fetchCashObligations(allBranches = false) {
  await assertCashflowRead();
  return getCashObligations(allBranches);
}

export async function exportCashLedger(filters: Omit<CashLedgerFilters, "limit" | "offset">) {
  await assertAdminRead();
  return getCashLedger({
    ...filters,
    limit: 5000,
    offset: 0,
  });
}

function newIdempotencyKey(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function depositCash(input: {
  accountId: string;
  amountDong: number;
  content: string;
  txnType?: "OTHER_INCOME" | "RECEIVABLE_COLLECTION";
}) {
  await assertAdminWrite();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_cashflow_deposit", {
    p_idempotency_key: newIdempotencyKey("dep"),
    p_account_id: input.accountId,
    p_amount_dong: Math.trunc(input.amountDong),
    p_content: input.content,
    p_txn_type: input.txnType ?? "OTHER_INCOME",
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function withdrawCash(input: {
  accountId: string;
  amountDong: number;
  content: string;
  txnType?: "OTHER_EXPENSE" | "PAYABLE_PAYMENT";
}) {
  await assertAdminWrite();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_cashflow_withdraw", {
    p_idempotency_key: newIdempotencyKey("wd"),
    p_account_id: input.accountId,
    p_amount_dong: Math.trunc(input.amountDong),
    p_content: input.content,
    p_txn_type: input.txnType ?? "OTHER_EXPENSE",
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function transferCash(input: {
  fromAccountId: string;
  toAccountId: string;
  amountDong: number;
  content: string;
}) {
  await assertAdminWrite();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_cashflow_transfer", {
    p_idempotency_key: newIdempotencyKey("tf"),
    p_from_account_id: input.fromAccountId,
    p_to_account_id: input.toAccountId,
    p_amount_dong: Math.trunc(input.amountDong),
    p_content: input.content,
  });
  if (error) throw new Error(error.message);
  return data;
}

export { defaultCashflowRange };
