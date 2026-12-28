import { readCurrentBranchId } from "@/shared/lib/branch-stock";
import { createServerSupabase } from "@/shared/supabase/server";

/**
 * MSP on tem: piece.msp first, else unit.shared_product_code. No auto-mint.
 * Scoped .in() lookup for invoice / reporting (piece newest wins per sku).
 * ADMIN RLS sees every branch — filter to the document/working branch.
 */
export async function loadMspBySkuIds(
  skuIds: string[],
  branchId?: string | null,
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const ids = [...new Set(skuIds.map((id) => String(id ?? "").trim()).filter(Boolean))];
  if (ids.length === 0) return out;

  const supabase = await createServerSupabase();
  const scopedBranchId = String(branchId ?? "").trim() || (await readCurrentBranchId(supabase));
  const chunkSize = 200;
  const chunks = Array.from({ length: Math.ceil(ids.length / chunkSize) }, (_, i) =>
    ids.slice(i * chunkSize, (i + 1) * chunkSize),
  );

  const [pieceResults, unitResults] = await Promise.all([
    Promise.all(
      chunks.map((chunk) =>
        supabase
          .from("pos_label_pieces")
          .select("sku_id, msp, created_at")
          .eq("branch_id", scopedBranchId)
          .in("sku_id", chunk)
          .not("msp", "is", null)
          .order("created_at", { ascending: false }),
      ),
    ),
    Promise.all(
      chunks.map((chunk) =>
        supabase
          .from("pos_inventory_units")
          .select("sku_id, shared_product_code, created_at")
          .eq("branch_id", scopedBranchId)
          .in("sku_id", chunk)
          .not("shared_product_code", "is", null)
          .order("created_at", { ascending: false }),
      ),
    ),
  ]);

  for (const res of pieceResults) {
    for (const row of res.data ?? []) {
      const id = String(row.sku_id ?? "");
      const msp = String(row.msp ?? "").trim();
      if (!id || !msp || out.has(id)) continue;
      out.set(id, msp);
    }
  }
  for (const res of unitResults) {
    for (const row of res.data ?? []) {
      const id = String(row.sku_id ?? "");
      const code = String(row.shared_product_code ?? "").trim();
      if (!id || !code || out.has(id)) continue;
      out.set(id, code);
    }
  }

  return out;
}