// START - Cursor - P24 - 26/12/2026
import { cache } from "react";
import { createServerSupabase } from "@/shared/supabase/server";
import type {
  GoldDiscrepancy,
  GoldDiscrepancyPage,
  GoldDiscrepancyResolution,
  GoldFundPeer,
  GoldFundRole,
  GoldFundState,
  GoldFundTransfer,
  GoldGroupTotals,
  GoldOpeningDetailItem,
  GoldOwnerOption,
  GoldTransferStatus,
} from "./types";

type Raw = Record<string, unknown>;

const num = (v: unknown) => Number(v ?? 0);
const str = (v: unknown) => String(v ?? "");
const strOrNull = (v: unknown) => (v == null || v === "" ? null : String(v));

export function cleanGoldFundError(message: string | null | undefined): string {
  return String(message ?? "").replace(/^[A-Z][A-Z0-9_]+:\s*/, "").trim();
}

function mapTotals(raw: unknown): GoldGroupTotals | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Raw;
  return {
    jewelry: num(r.jewelry),
    investment: num(r.investment),
    other: num(r.other),
    total: num(r.total),
  };
}

function mapRole(v: unknown): GoldFundRole | null {
  return v === "MAIN" || v === "SUB" ? v : null;
}

function mapStatus(v: unknown): GoldTransferStatus {
  const s = str(v);
  return s === "CONFIRMED" || s === "CANCELLED" ? s : "PENDING";
}

function mapResolution(v: unknown): GoldDiscrepancyResolution | null {
  const s = str(v);
  return s === "COUNTED_OK" || s === "MISSING_IN_OUT" || s === "OTHER" ? s : null;
}

export const getGoldFundState = cache(async (): Promise<GoldFundState | null> => {
  try {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_gold_fund_my_state");
    if (error) return null;
    const r = (data ?? {}) as Raw;
    const acc = r.account as Raw | null | undefined;
    const session = r.mySession as Raw | null | undefined;
    return {
      flagOn: Boolean(r.flagOn),
      role: mapRole(r.role),
      account: acc?.id ? { id: str(acc.id), code: str(acc.code), name: str(acc.name) } : null,
      yesterday: mapTotals(r.yesterday),
      system: mapTotals(r.system),
      needsOpening: Boolean(r.needsOpening),
      blocked: Boolean(r.blocked),
      openDiscrepancies: (Array.isArray(r.openDiscrepancies) ? (r.openDiscrepancies as Raw[]) : []).map(
        (d) => ({
          id: str(d.id),
          code: str(d.code),
          sessionOpenedAt: str(d.sessionOpenedAt),
          ownerEmail: str(d.ownerEmail),
          ownerName: strOrNull(d.ownerName),
          diffJewelry: num(d.diffJewelry),
          diffInvestment: num(d.diffInvestment),
          diffOther: num(d.diffOther),
        }),
      ),
      mySession: session?.id
        ? {
            id: str(session.id),
            ownerEmail: str(session.ownerEmail),
            ownerName: strOrNull(session.ownerName),
            openedAt: str(session.openedAt),
          }
        : null,
    };
  } catch {
    return null;
  }
});

export async function getGoldFundDiscrepancyBadge(): Promise<{ unseen: number; open: number } | null> {
  try {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_gold_fund_discrepancy_badge");
    if (error) return null;
    const r = (data ?? {}) as Raw;
    return { unseen: num(r.unseen), open: num(r.open) };
  } catch {
    return null;
  }
}

export async function listGoldFundOwnerOptions(): Promise<GoldOwnerOption[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_gold_fund_owner_options");
  if (error) throw new Error(error.message);
  const items = Array.isArray((data as Raw | null)?.items) ? ((data as Raw).items as Raw[]) : [];
  return items.map((o) => ({
    id: str(o.id),
    fullName: str(o.fullName),
    email: str(o.email),
    role: str(o.role),
  }));
}

export async function getGoldFundOpeningDetail(): Promise<GoldOpeningDetailItem[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_gold_fund_opening_detail");
  if (error) throw new Error(error.message);
  const items = Array.isArray((data as Raw | null)?.items) ? ((data as Raw).items as Raw[]) : [];
  return items.map((row) => ({
    skuId: str(row.skuId),
    skuCode: str(row.skuCode),
    skuName: str(row.skuName),
    group: row.group === "JEWELRY" || row.group === "INVESTMENT" ? row.group : "OTHER",
    yesterdayQty: num(row.yesterdayQty),
    currentQty: num(row.currentQty),
  }));
}

export async function listGoldFundPeers(): Promise<GoldFundPeer[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_gold_fund_peer_accounts");
  if (error) throw new Error(error.message);
  const items = Array.isArray((data as Raw | null)?.items) ? ((data as Raw).items as Raw[]) : [];
  return items
    .filter((row) => row.fundRole === "MAIN" || row.fundRole === "SUB")
    .map((row) => ({
      id: str(row.id),
      code: str(row.code),
      name: str(row.name),
      fundRole: row.fundRole as GoldFundRole,
    }));
}

export async function listGoldFundTransfers(status?: string | null): Promise<GoldFundTransfer[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_gold_fund_list_transfers", {
    p_status: status ?? null,
  });
  if (error) throw new Error(error.message);
  const items = Array.isArray((data as Raw | null)?.items) ? ((data as Raw).items as Raw[]) : [];
  return items.map((row) => ({
    id: str(row.id),
    code: str(row.code),
    status: mapStatus(row.status),
    skuId: str(row.skuId),
    skuCode: str(row.skuCode),
    skuName: str(row.skuName),
    quantity: num(row.quantity),
    content: str(row.content),
    createdByEmail: str(row.createdByEmail),
    createdAt: str(row.createdAt),
    fromAccountId: str(row.fromAccountId),
    fromCode: str(row.fromCode),
    fromName: str(row.fromName),
    toAccountId: str(row.toAccountId),
    toCode: str(row.toCode),
    toName: str(row.toName),
    canConfirm: Boolean(row.canConfirm),
  }));
}

export async function listGoldFundDiscrepancies(input?: {
  status?: "OPEN" | "RESOLVED" | null;
  limit?: number;
  offset?: number;
}): Promise<GoldDiscrepancyPage> {
  const supabase = await createServerSupabase();
  const limit = input?.limit ?? 10;
  const offset = input?.offset ?? 0;
  const { data, error } = await supabase.rpc("pos_gold_fund_list_discrepancies", {
    p_status: input?.status === undefined ? "OPEN" : input.status,
    p_limit: limit,
    p_offset: offset,
  });
  if (error) throw new Error(error.message);
  const row = (data ?? {}) as Raw;
  const items = Array.isArray(row.items) ? (row.items as Raw[]) : [];
  return {
    items: items.map(
      (d): GoldDiscrepancy => ({
        id: str(d.id),
        code: str(d.code),
        status: d.status === "RESOLVED" ? "RESOLVED" : "OPEN",
        ownerEmail: str(d.ownerEmail),
        ownerName: strOrNull(d.ownerName),
        loginEmail: str(d.loginEmail),
        sessionOpenedAt: str(d.sessionOpenedAt),
        systemJewelry: num(d.systemJewelry),
        systemInvestment: num(d.systemInvestment),
        systemOther: num(d.systemOther),
        countedJewelry: num(d.countedJewelry),
        countedInvestment: num(d.countedInvestment),
        countedOther: num(d.countedOther),
        diffJewelry: num(d.diffJewelry),
        diffInvestment: num(d.diffInvestment),
        diffOther: num(d.diffOther),
        resolutionType: mapResolution(d.resolutionType),
        resolutionReason: strOrNull(d.resolutionReason),
        resolvedByEmail: strOrNull(d.resolvedByEmail),
        resolvedAt: strOrNull(d.resolvedAt),
      }),
    ),
    total: num(row.total),
    limit: num(row.limit) || limit,
    offset: num(row.offset) || offset,
  };
}
// END - Cursor - P24 - 26/12/2026
