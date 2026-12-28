// START - ECO0692_ANHNT - P28 - 28/12/2026
/** Client fetchers for GET /api/pos/catalog (see catalog-route.ts). */
import type { ActionResult } from "@/shared/lib/action-result";
import { fetchActionResult, idsQuery } from "@/shared/lib/read-fetch";
import type { PosBrandOption, PosCatalogItem, PosProductTypeOption } from "./types";

const ENDPOINT = "/api/pos/catalog";
const CATALOG_FAIL = "Không tải được danh mục bán hàng.";

export function fetchPosCatalogFirstPage(
  signal?: AbortSignal,
): Promise<ActionResult<{ items: PosCatalogItem[]; complete: boolean }>> {
  return fetchActionResult(`${ENDPOINT}?mode=page1`, CATALOG_FAIL, signal);
}

export function fetchPosCatalog(signal?: AbortSignal): Promise<ActionResult<PosCatalogItem[]>> {
  return fetchActionResult(`${ENDPOINT}?mode=full`, CATALOG_FAIL, signal);
}

export function fetchPosCatalogWithTaxonomy(signal?: AbortSignal): Promise<
  ActionResult<{
    catalog: PosCatalogItem[];
    brands: PosBrandOption[];
    productTypes: PosProductTypeOption[];
  }>
> {
  return fetchActionResult(`${ENDPOINT}?mode=taxonomy`, CATALOG_FAIL, signal);
}

export async function fetchPosCatalogBySkuIds(
  skuIds: string[],
  signal?: AbortSignal,
): Promise<ActionResult<PosCatalogItem[]>> {
  if (skuIds.length === 0) return { ok: true, data: [] };
  return fetchActionResult(
    `${ENDPOINT}?ids=${idsQuery(skuIds)}`,
    "Không tải được sản phẩm theo mã.",
    signal,
  );
}
// END - ECO0692_ANHNT - P28 - 28/12/2026
