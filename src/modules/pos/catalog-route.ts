// START - ECO0692_ANHNT - P28 - 28/12/2026
/**
 * GET /api/pos/catalog — read-only sell catalog outside the Server Action queue.
 * Same query mappers as the former catalog actions (no pricing/stock rule change).
 *   ?mode=page1     → { items, complete }
 *   ?mode=full      → PosCatalogItem[]
 *   ?mode=taxonomy  → { catalog, brands, productTypes }
 *   ?ids=a,b        → PosCatalogItem[] (hydrate scan / MSP hits)
 */
import { actionResultResponse, readIdsParam } from "@/shared/lib/read-route";
import { isProgressiveCatalogEnabled } from "./progressive-catalog";
import {
  listPosBrands,
  listPosCatalog,
  listPosCatalogBySkuIds,
  listPosCatalogFirstPage,
  listPosProductTypes,
} from "./query";

const CATALOG_FAIL = "Không tải được danh mục bán hàng.";

export async function handlePosCatalogGet(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const mode = url.searchParams.get("mode");

  if (url.searchParams.has("ids")) {
    const ids = readIdsParam(url);
    return actionResultResponse(
      () => listPosCatalogBySkuIds(ids),
      "Không tải được sản phẩm theo mã.",
    );
  }
  if (mode === "page1") {
    return actionResultResponse(async () => {
      if (!isProgressiveCatalogEnabled()) {
        return { items: await listPosCatalog(), complete: true };
      }
      return { items: await listPosCatalogFirstPage(), complete: false };
    }, CATALOG_FAIL);
  }
  if (mode === "taxonomy") {
    return actionResultResponse(async () => {
      const [catalog, brands, productTypes] = await Promise.all([
        listPosCatalog(),
        listPosBrands(),
        listPosProductTypes(),
      ]);
      return { catalog, brands, productTypes };
    }, CATALOG_FAIL);
  }
  return actionResultResponse(() => listPosCatalog(), CATALOG_FAIL);
}
// END - ECO0692_ANHNT - P28 - 28/12/2026
