/** Progressive page-1 catalog (A′). Set TLKV_PROGRESSIVE_CATALOG=0 to force atomic full load. */
export const POS_CATALOG_PAGE1_SIZE = 24;

export function isProgressiveCatalogEnabled(): boolean {
  return process.env.TLKV_PROGRESSIVE_CATALOG !== "0";
}

/** Upsert by skuId: keep current order, append new ids, replace matching rows. */
export function upsertCatalogBySkuId<T extends { skuId: string }>(
  current: T[],
  incoming: T[],
): T[] {
  if (incoming.length === 0) return current;
  const byId = new Map(current.map((item) => [item.skuId, item]));
  for (const item of incoming) byId.set(item.skuId, item);
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of current) {
    const next = byId.get(item.skuId);
    if (next) out.push(next);
    seen.add(item.skuId);
  }
  for (const item of incoming) {
    if (seen.has(item.skuId)) continue;
    out.push(item);
    seen.add(item.skuId);
  }
  return out;
}
