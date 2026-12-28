// START - ECO0692_ANHNT - P28 - 28/12/2026
/**
 * GET /api/purchase/catalog — read-only buy catalog outside the Server Action queue.
 * Same query mappers as the former catalog actions (no pricing/stock rule change).
 *   ?mode=page1  → { items, complete }
 *   ?mode=full   → PurchaseCatalogItem[]
 *   ?ids=a,b     → PurchaseCatalogItem[] (hydrate scan / MSP hits)
 */
import { isProgressiveCatalogEnabled } from "@/modules/pos/progressive-catalog";
import { actionResultResponse, readIdsParam } from "@/shared/lib/read-route";
import {
  listPurchaseCatalog,
  listPurchaseCatalogBySkuIds,
  listPurchaseCatalogFirstPage,
} from "./query";

const CATALOG_FAIL = "Không tải được danh mục mua vào.";

export async function handlePurchaseCatalogGet(request: Request): Promise<Response> {
  const url = new URL(request.url);

  if (url.searchParams.has("ids")) {
    const ids = readIdsParam(url);
    return actionResultResponse(
      () => listPurchaseCatalogBySkuIds(ids),
      "Không tải được sản phẩm theo mã.",
    );
  }
  if (url.searchParams.get("mode") === "page1") {
    return actionResultResponse(async () => {
      if (!isProgressiveCatalogEnabled()) {
        return { items: await listPurchaseCatalog(), complete: true };
      }
      return { items: await listPurchaseCatalogFirstPage(), complete: false };
    }, CATALOG_FAIL);
  }
  return actionResultResponse(() => listPurchaseCatalog(), CATALOG_FAIL);
}
// END - ECO0692_ANHNT - P28 - 28/12/2026
