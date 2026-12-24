"use server";

// START - ECO0692_ANHNT - P20 label audit persist - 24/12/2026
import {
  actionFail,
  actionOk,
  formatActionError,
  type ActionResult,
} from "@/shared/lib/action-result";
import { createServerSupabase } from "@/shared/supabase/server";
import type { StockCountLabelAudit } from "./count-types";

function mapAudit(raw: unknown): StockCountLabelAudit | null {
  const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (!parsed || typeof parsed !== "object") return null;
  const row = parsed as Record<string, unknown>;
  return {
    id: String(row.id),
    countId: String(row.countId),
    status: row.status === "ENDED" ? "ENDED" : "OPEN",
    startedAt: String(row.startedAt),
    endedAt: row.endedAt ? String(row.endedAt) : null,
    skuIds: Array.isArray(row.skuIds) ? row.skuIds.map(String) : [],
  };
}

async function callAuditRpc(
  fn: string,
  args: Record<string, unknown>,
  fallback: string,
): Promise<ActionResult<StockCountLabelAudit | null>> {
  try {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc(fn, args);
    if (error) return actionFail(error.message || fallback);
    return actionOk(mapAudit(data));
  } catch (err) {
    return actionFail(formatActionError(err, fallback));
  }
}

export async function getLabelAudit(countId: string) {
  return callAuditRpc(
    "pos_get_label_audit",
    { p_count_id: countId },
    "Không tải được trạng thái kiểm kê tem.",
  );
}

export async function getCurrentLabelAudit() {
  return callAuditRpc("pos_current_label_audit", {}, "Không tải được phiên kiểm kê tem đang mở.");
}

export async function startLabelAudit(countId: string) {
  return callAuditRpc(
    "pos_start_label_audit",
    { p_count_id: countId },
    "Không bắt đầu được kiểm kê tem.",
  );
}

export async function setLabelAuditMark(countId: string, skuId: string, marked: boolean) {
  return callAuditRpc(
    "pos_set_label_audit_mark",
    { p_count_id: countId, p_sku_id: skuId, p_marked: marked },
    "Không lưu được đánh dấu tem.",
  );
}

export async function endLabelAudit(countId: string) {
  return callAuditRpc(
    "pos_end_label_audit",
    { p_count_id: countId },
    "Không kết thúc được kiểm kê tem.",
  );
}
// END - ECO0692_ANHNT - P20 label audit persist - 24/12/2026
