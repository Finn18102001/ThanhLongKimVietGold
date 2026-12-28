import { createServerSupabase } from "@/shared/supabase/server";
import {
  emptyFundAuditTrail,
  type FundAuditTrail,
} from "./fund-audit-types";

export type { FundAuditTrail } from "./fund-audit-types";
export { fundAuditPersonLabel } from "./fund-audit-types";

async function loadStaffNamesByEmails(
  emails: Iterable<string>,
): Promise<Map<string, string>> {
  const uniq = [...new Set([...emails].map((e) => e.trim().toLowerCase()).filter(Boolean))];
  const out = new Map<string, string>();
  if (uniq.length === 0) return out;
  const supabase = await createServerSupabase();
  for (let i = 0; i < uniq.length; i += 100) {
    const chunk = uniq.slice(i, i + 100);
    const { data, error } = await supabase
      .from("pos_staff")
      .select("email, full_name")
      .in("email", chunk);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      const email = row.email ? String(row.email).toLowerCase() : "";
      const name = row.full_name ? String(row.full_name).trim() : "";
      if (email && name) out.set(email, name);
    }
  }
  return out;
}

function applyStaffNames(trail: FundAuditTrail, names: Map<string, string>): void {
  const pick = (email: string | null): string | null => {
    if (!email) return null;
    return names.get(email.toLowerCase()) ?? null;
  };
  trail.ycRequestedByName = pick(trail.ycRequestedBy);
  trail.cashFundSessionOwnerName = pick(trail.cashFundSessionOwner);
  trail.goldReturnByName = pick(trail.goldReturnBy);
}

/**
 * YC thu/chi + xác nhận trả vàng (audit log) theo sale_id.
 * Tên sở hữu phiên: `fund_owner_email` trên YC → `pos_staff` (không SELECT
 * `pos_cash_fund_sessions` — P23 RPC-only, authenticated bị revoke).
 */
export async function loadFundAuditBySaleIds(
  saleIds: string[],
): Promise<Map<string, FundAuditTrail>> {
  const out = new Map<string, FundAuditTrail>();
  const ids = [...new Set(saleIds.filter(Boolean))];
  if (ids.length === 0) return out;

  for (const id of ids) {
    out.set(id, emptyFundAuditTrail());
  }

  const supabase = await createServerSupabase();

  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const [ycRes, auditRes] = await Promise.all([
      supabase
        .from("pos_employee_cash_requests")
        .select(
          "source_id, requested_by_email, confirmed_by_email, fund_owner_email, created_at, status",
        )
        .eq("source_type", "sale")
        .in("source_id", chunk)
        .order("created_at", { ascending: false }),
      supabase
        .from("pos_audit_log")
        .select("entity_id, actor_email, created_at")
        .eq("entity_type", "sale")
        .eq("action", "FUND_GOLD_CONFIRM")
        .in("entity_id", chunk)
        .order("created_at", { ascending: false }),
    ]);
    if (ycRes.error) throw new Error(ycRes.error.message);
    if (auditRes.error) throw new Error(auditRes.error.message);

    for (const row of ycRes.data ?? []) {
      const sid = String(row.source_id);
      const cur = out.get(sid);
      if (!cur) continue;
      if (!cur.ycRequestedBy && row.requested_by_email) {
        cur.ycRequestedBy = String(row.requested_by_email);
      }
      if (row.status === "CONFIRMED") {
        if (!cur.cashFundLoginEmail && row.confirmed_by_email) {
          const login = String(row.confirmed_by_email);
          cur.cashFundLoginEmail = login;
          cur.ycConfirmedBy = login;
        }
        if (!cur.cashFundSessionOwner && row.fund_owner_email) {
          cur.cashFundSessionOwner = String(row.fund_owner_email);
        }
      }
    }

    for (const row of auditRes.data ?? []) {
      const sid = String(row.entity_id);
      const cur = out.get(sid);
      if (!cur || cur.goldReturnBy) continue;
      cur.goldReturnBy = String(row.actor_email ?? "");
    }
  }

  const emails: string[] = [];
  for (const trail of out.values()) {
    if (trail.ycRequestedBy) emails.push(trail.ycRequestedBy);
    if (trail.cashFundSessionOwner) emails.push(trail.cashFundSessionOwner);
    if (trail.goldReturnBy) emails.push(trail.goldReturnBy);
  }
  const names = await loadStaffNamesByEmails(emails);
  for (const trail of out.values()) {
    applyStaffNames(trail, names);
  }

  return out;
}

/** YC-CHI mua từ khách theo buy_id. */
export async function loadFundAuditByBuyIds(
  buyIds: string[],
): Promise<Map<string, Pick<FundAuditTrail, "ycRequestedBy" | "ycConfirmedBy">>> {
  const out = new Map<string, Pick<FundAuditTrail, "ycRequestedBy" | "ycConfirmedBy">>();
  const ids = [...new Set(buyIds.filter(Boolean))];
  if (ids.length === 0) return out;

  const supabase = await createServerSupabase();
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const { data, error } = await supabase
      .from("pos_employee_cash_requests")
      .select("source_id, requested_by_email, confirmed_by_email, created_at, status")
      .eq("source_type", "buy")
      .in("source_id", chunk)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      const bid = String(row.source_id);
      let cur = out.get(bid);
      if (!cur) {
        cur = { ycRequestedBy: null, ycConfirmedBy: null };
        out.set(bid, cur);
      }
      if (!cur.ycRequestedBy && row.requested_by_email) {
        cur.ycRequestedBy = String(row.requested_by_email);
      }
      if (!cur.ycConfirmedBy && row.status === "CONFIRMED" && row.confirmed_by_email) {
        cur.ycConfirmedBy = String(row.confirmed_by_email);
      }
    }
  }
  return out;
}