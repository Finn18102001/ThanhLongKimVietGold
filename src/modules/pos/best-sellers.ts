"use server";

import { assertStaffMutate } from "@/shared/auth/assert";
import { addVnCalendarDays, formatVnIsoDate } from "@/shared/lib/datetime";
import { readCurrentBranchId } from "@/shared/lib/branch-stock";
import { createServerSupabase } from "@/shared/supabase/server";

export type PosBestSellerRank = {
  sku: string;
  name: string;
  quantitySold: number;
};

/**
 * Top selling SKUs for POS "Tất cả" prioritization.
 * Same window/limit as Báo cáo default Top sản phẩm bán chạy (7 days, top 10).
 * Uses completed sales aggregation (not admin-only reporting RPC) so quầy staff can load it.
 */
export async function listPosBestSellers(limit = 10): Promise<PosBestSellerRank[]> {
  await assertStaffMutate();
  const to = formatVnIsoDate(new Date());
  const from = addVnCalendarDays(to, -6);
  const fromIso = `${from}T00:00:00+07:00`;
  const toIso = `${to}T23:59:59.999+07:00`;

  const supabase = await createServerSupabase();
  const branchId = await readCurrentBranchId(supabase);
  const { data, error } = await supabase
    .from("pos_sales")
    .select("pos_sale_items(quantity, pos_skus(sku, name))")
    .eq("branch_id", branchId)
    .eq("status", "COMPLETED")
    .gte("completed_at", fromIso)
    .lte("completed_at", toIso);

  if (error) throw new Error(error.message);

  const map = new Map<string, PosBestSellerRank>();
  for (const sale of data ?? []) {
    const items = (sale.pos_sale_items ?? []) as Array<{
      quantity: number;
      pos_skus: { sku: string; name: string } | { sku: string; name: string }[] | null;
    }>;
    for (const item of items) {
      const skuEmbed = Array.isArray(item.pos_skus) ? item.pos_skus[0] : item.pos_skus;
      const sku = skuEmbed?.sku?.trim();
      if (!sku) continue;
      const current = map.get(sku) ?? {
        sku,
        name: skuEmbed?.name ?? sku,
        quantitySold: 0,
      };
      current.quantitySold += Number(item.quantity) || 0;
      map.set(sku, current);
    }
  }

  return Array.from(map.values())
    .sort((a, b) => {
      if (b.quantitySold !== a.quantitySold) return b.quantitySold - a.quantitySold;
      return a.sku.localeCompare(b.sku, "vi");
    })
    .slice(0, Math.max(1, limit));
}
