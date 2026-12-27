import { listStock } from "@/modules/inventory/query";
import { getBranchContext } from "@/modules/branch/query";
import { createServerSupabase } from "@/shared/supabase/server";
import { mapDiscrepancy, mapTransferList } from "./map";
import type { TransferCandidate, TransferDiscrepancy, TransferList } from "./types";

export async function listBranchTransfers(): Promise<TransferList> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_list_branch_transfers", {
    p_limit: 50,
    p_offset: 0,
  });
  if (error) throw new Error(error.message || "Không tải được phiếu luân chuyển");
  return mapTransferList((data ?? {}) as Record<string, unknown>);
}

export async function listTransferDiscrepancies(): Promise<{
  openCount: number;
  items: TransferDiscrepancy[];
}> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_list_branch_transfer_discrepancies", {
    p_limit: 50,
    p_offset: 0,
  });
  if (error) throw new Error(error.message || "Không tải được phiếu lệch");
  const row = (data ?? {}) as Record<string, unknown>;
  const items = Array.isArray(row.items) ? row.items : [];
  return {
    openCount: Number(row.open_count ?? 0),
    items: items.map((item) => mapDiscrepancy(item as Record<string, unknown>)),
  };
}

export async function countOpenTransferDiscrepancies(): Promise<number> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_branch_transfer_open_discrepancy_count");
  if (error) return 0;
  return Number(data ?? 0);
}

async function fetchAllPages<T>(
  load: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const pageSize = 1000;
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await load(from, from + pageSize - 1);
    if (error) throw new Error(error.message || "Không tải được MSP tồn");
    const page = data ?? [];
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  return rows;
}

export async function listTransferCandidates(): Promise<TransferCandidate[]> {
  const [stock, branch] = await Promise.all([listStock(), getBranchContext()]);
  const inStock = stock.filter((row) => row.quantity > 0);
  const piecesBySku = new Map<string, string[]>();
  if (branch.currentBranchId) {
    const supabase = await createServerSupabase();
    const [units, pieces] = await Promise.all([
      fetchAllPages<{ id: string; sku_id: string }>((from, to) =>
        supabase
          .from("pos_inventory_units")
          .select("id, sku_id")
          .eq("branch_id", branch.currentBranchId)
          .eq("status", "IN_STOCK")
          .order("id")
          .range(from, to),
      ),
      fetchAllPages<{ msp: string | null; sku_id: string | null; unit_id: string | null }>((from, to) =>
        supabase
          .from("pos_label_pieces")
          .select("msp, sku_id, unit_id")
          .eq("branch_id", branch.currentBranchId)
          .not("msp", "is", null)
          .order("id")
          .range(from, to),
      ),
    ]);
    const inStockUnitIds = new Set(units.map((row) => String(row.id)));
    const inStockSkuByUnit = new Map(units.map((row) => [String(row.id), String(row.sku_id)]));
    for (const row of pieces) {
      const unitId = String(row.unit_id ?? "");
      if (!unitId || !inStockUnitIds.has(unitId)) continue;
      const skuId = String(row.sku_id ?? inStockSkuByUnit.get(unitId) ?? "");
      const msp = String(row.msp ?? "").trim();
      if (!skuId || !msp) continue;
      const list = piecesBySku.get(skuId) ?? [];
      if (!list.includes(msp)) list.push(msp);
      piecesBySku.set(skuId, list);
    }
  }
  return inStock.map((row) => ({
    skuId: row.skuId,
    sku: row.sku,
    name: row.name,
    quantity: row.quantity,
    msps: piecesBySku.get(row.skuId) ?? [],
  }));
}
