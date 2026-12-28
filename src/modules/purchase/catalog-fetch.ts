// START - ECO0692_ANHNT - P28 - 28/12/2026
/** Client fetchers for GET /api/purchase/catalog (see catalog-route.ts). */
import type { ActionResult } from "@/shared/lib/action-result";
import { fetchActionResult, idsQuery } from "@/shared/lib/read-fetch";
import type { PurchaseCatalogItem } from "./types";

const ENDPOINT = "/api/purchase/catalog";
const CATALOG_FAIL = "Không tải được danh mục mua vào.";

export function fetchPurchaseCatalogFirstPage(
  signal?: AbortSignal,
): Promise<ActionResult<{ items: PurchaseCatalogItem[]; complete: boolean }>> {
  return fetchActionResult(`${ENDPOINT}?mode=page1`, CATALOG_FAIL, signal);
}

export function fetchPurchaseCatalog(
  signal?: AbortSignal,
): Promise<ActionResult<PurchaseCatalogItem[]>> {
  return fetchActionResult(`${ENDPOINT}?mode=full`, CATALOG_FAIL, signal);
}

export async function fetchPurchaseCatalogBySkuIds(
  skuIds: string[],
  signal?: AbortSignal,
): Promise<ActionResult<PurchaseCatalogItem[]>> {
  if (skuIds.length === 0) return { ok: true, data: [] };
  return fetchActionResult(
    `${ENDPOINT}?ids=${idsQuery(skuIds)}`,
    "Không tải được sản phẩm theo mã.",
    signal,
  );
}
// END - ECO0692_ANHNT - P28 - 28/12/2026
