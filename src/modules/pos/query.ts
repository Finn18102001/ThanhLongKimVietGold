import { calcGoldSellDongFromHesoBoard } from "@/modules/inventory/priceLink";
import { isEmployeeFundEnabled } from "@/modules/settings/query";
import { normalizeBoardPurityHint } from "@/shared/lib/gold-age";
import { withPerfSpan } from "@/shared/lib/perf-span";
import { pickStockEmbed, readCurrentBranchId } from "@/shared/lib/branch-stock";
import { createServerSupabase } from "@/shared/supabase/server";
import {
  fetchAllPagesParallel,
  POS_CATALOG_PAGE_CONCURRENCY,
  POS_CATALOG_PAGE_SIZE,
} from "./catalog-page-fetch";
import { mapHeldOrderList } from "./heldOrderMap";
import { POS_CATALOG_PAGE1_SIZE } from "./progressive-catalog";
import {
  browseGroupFromProduct,
  MARKET_GOLD_CLASSES,
  MARKET_GOLD_GROUP,
  type HeldOrderListResult,
  type MarketGoldClass,
  type MarketGoldClassPrices,
  type PosBrandOption,
  type PosCatalogItem,
  type PosProductTypeOption,
} from "./types";

type ProductRow = {
  image: string | null;
  category: string | null;
  product_type_id: string | null;
  metal_class: string | null;
  gold_age?: string | number | null;
  weight?: number | string | null; // Cursor - silver-chi-by-weight - 18/12/2026
  price_numeric: number | string | null;
  /** Prefer live taxonomy name when category_id is linked. */
  categories?: { name: string | null } | { name: string | null }[] | null;
};
type ProductEmbed = ProductRow | ProductRow[] | null;

type PriceEmbed = {
  sell: number | string | null;
  buy: number | string | null;
  product: string | null;
  purity: string | null;
  brand: string | null;
};

type CatalogMeta = PosCatalogItem & {
  lastCostDong: number | null;
  priceRowId: string | null;
  referenceSellDongPerChi: number;
  suggestedBuyDongPerChi: number;
  suggestedBuyDongPerPiece: number;
  goldTypeHint: string | null;
  goldAgeHint: string | null;
  allowDirectBuy: boolean;
  manualSellDong: number | null;
};

export type PosCatalogPricingItem = PosCatalogItem & Pick<
  CatalogMeta,
  | "priceRowId"
  | "referenceSellDongPerChi"
  | "suggestedBuyDongPerChi"
  | "suggestedBuyDongPerPiece"
  | "goldTypeHint"
  | "goldAgeHint"
  | "allowDirectBuy"
  | "lastCostDong"
  | "manualSellDong"
  | "msp"
>;

function firstEmbed<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

/**
 * MSP in tem: piece.msp ưu tiên, không thì unit.shared_product_code. Không tự sinh.
 * undefined skuIds = full paged scan ‖ catalog. Non-empty = scoped .in chunks (page-1 / hydrate).
 */
async function loadMspCatalogMap(skuIds?: string[]): Promise<Map<string, string>> {
  return withPerfSpan("pos.mspMap", async () => {
    const out = new Map<string, string>();
    const ids = skuIds?.filter(Boolean) ?? null;
    if (ids && ids.length === 0) return out;

    const supabase = await createServerSupabase();
    const branchId = await readCurrentBranchId(supabase);

    if (ids) {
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
              .eq("branch_id", branchId)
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
              .eq("branch_id", branchId)
              .in("sku_id", chunk)
              .not("shared_product_code", "is", null)
              .order("created_at", { ascending: false }),
          ),
        ),
      ]);
      let pieceRows = 0;
      let unitRows = 0;
      for (const res of pieceResults) {
        for (const row of res.data ?? []) {
          pieceRows += 1;
          const id = String(row.sku_id ?? "");
          const msp = String(row.msp ?? "").trim();
          if (!id || !msp || out.has(id)) continue;
          out.set(id, msp);
        }
      }
      for (const res of unitResults) {
        for (const row of res.data ?? []) {
          unitRows += 1;
          const id = String(row.sku_id ?? "");
          const code = String(row.shared_product_code ?? "").trim();
          if (!id || !code || out.has(id)) continue;
          out.set(id, code);
        }
      }
      if (process.env.NODE_ENV === "development" || process.env.TLKV_PERF_LOG === "1") {
        console.info(
          `[tlkv-perf] pos.mspMap detail mapped=${out.size} pieceRows=${pieceRows} unitRows=${unitRows} scoped=true`,
        );
      }
      return out;
    }

    const [piecesPaged, unitsPaged] = await Promise.all([
      fetchAllPagesParallel(
        async (from, to) =>
          supabase
            .from("pos_label_pieces")
            .select("id, sku_id, msp, created_at")
            .eq("branch_id", branchId)
            .not("msp", "is", null)
            .order("created_at", { ascending: false })
            .order("id")
            .range(from, to),
        {
          getId: (row) => String((row as { id?: string }).id ?? ""),
          pageSize: POS_CATALOG_PAGE_SIZE,
          concurrency: POS_CATALOG_PAGE_CONCURRENCY,
        },
      ),
      fetchAllPagesParallel(
        async (from, to) =>
          supabase
            .from("pos_inventory_units")
            .select("id, sku_id, shared_product_code, created_at")
            .eq("branch_id", branchId)
            .not("shared_product_code", "is", null)
            .order("created_at", { ascending: false })
            .order("id")
            .range(from, to),
        {
          getId: (row) => String((row as { id?: string }).id ?? ""),
          pageSize: POS_CATALOG_PAGE_SIZE,
          concurrency: POS_CATALOG_PAGE_CONCURRENCY,
        },
      ),
    ]);

    for (const row of piecesPaged.rows) {
      const id = String((row as { sku_id?: string }).sku_id ?? "");
      const msp = String((row as { msp?: string }).msp ?? "").trim();
      if (!id || !msp || out.has(id)) continue;
      out.set(id, msp);
    }
    for (const row of unitsPaged.rows) {
      const id = String((row as { sku_id?: string }).sku_id ?? "");
      const code = String((row as { shared_product_code?: string }).shared_product_code ?? "").trim();
      if (!id || !code || out.has(id)) continue;
      out.set(id, code);
    }

    if (process.env.NODE_ENV === "development" || process.env.TLKV_PERF_LOG === "1") {
      console.info(
        `[tlkv-perf] pos.mspMap detail mapped=${out.size} pieceRows=${piecesPaged.rows.length} unitRows=${unitsPaged.rows.length} piecePages=${piecesPaged.pageCount} unitPages=${unitsPaged.pageCount}`,
      );
    }
    return out;
  });
}

// START - Cursor - P10-04 - 04/12/2026
/** Null = không phải QV STAFF (không filter). Map skuId → qty custody khả dụng. */
async function loadGoldFundCustodyQtyMap(): Promise<Map<string, number> | null> {
  return withPerfSpan("pos.goldCustodyMap", async () => {
    if (!(await isEmployeeFundEnabled())) return null;
    const supabase = await createServerSupabase();
    const { data: access, error: accessError } = await supabase.rpc(
      "pos_employee_gold_my_access",
    );
    if (accessError || access == null) {
      console.warn("[pos.goldCustodyMap] my_access", accessError?.message ?? "null");
      return null;
    }
    const row = (typeof access === "string" ? JSON.parse(access) : access) as Record<
      string,
      unknown
    >;
    const isAdmin = Boolean(row.isAdmin);
    const canAccess = Boolean(row.canAccess);
    const staffAccountId = row.staffAccountId ? String(row.staffAccountId) : null;
    const useStoreInventory = Boolean(row.useStoreInventory);
    // Admin / non-QV / QV «Dùng tồn kho CH»: full catalog. STAFF custody: filter qty > 0.
    // START - Cursor - P10-QV-store - 11/12/2026
    if (isAdmin || !canAccess || !staffAccountId || useStoreInventory) return null;
    // END - Cursor - P10-QV-store - 11/12/2026

    const { data: stock, error: stockError } = await supabase.rpc(
      "pos_employee_gold_list_stock",
      { p_account_id: staffAccountId },
    );
    if (stockError) {
      console.warn("[pos.goldCustodyMap] list_stock", stockError.message);
      return new Map();
    }
    const parsed =
      typeof stock === "string" ? (JSON.parse(stock) as unknown) : stock;
    const payload = (parsed ?? {}) as { items?: unknown[] } | unknown[];
    const items = Array.isArray(payload) ? payload : (payload.items ?? []);
    const map = new Map<string, number>();
    for (const entry of items) {
      const item = entry as {
        skuId?: string;
        sku_id?: string;
        quantity?: number;
      };
      const id = String(item.skuId ?? item.sku_id ?? "");
      const qty = Number(item.quantity ?? 0);
      if (id && Number.isFinite(qty) && qty > 0) map.set(id, Math.trunc(qty));
    }
    return map;
  });
}
// END - Cursor - P10-04 - 04/12/2026

/**
 * Catalog metadata plus the initial authoritative stock snapshot.
 * Not using unstable_cache: createServerSupabase is cookie-bound.
 * Initial stock comes from the same authoritative table in this query.
 * Client refreshes only stock through the scoped RPC after mount.
 *
 * Default: active non-market SKUs (purchase catalog cards).
 * POS passes includeMarketGold to also list vàng/bạc thị trường
 * (soft-inactive by design; priced from last_cost when no board row).
 * Website `products.is_active` still does not gate store selling.
 */
const POS_CATALOG_SKU_SELECT =
  "id, sku, name, weight_chi, board_unit_chi, labor_fee_dong, stone_weight_chi, stone_quantity, stone_unit_price_dong, stone_price_dong, brand_id, price_row_id, allow_direct_buy, is_active, is_market_gold, sell_pricing_mode, sell_pricing_hl, sell_pricing_multiplier, manual_sell_dong, receive_metal_kind, gold_price_rows!pos_skus_price_row_id_fkey(sell, buy, product, purity, brand), pos_inventory_stock(quantity, last_cost_dong, branch_id), products!pos_skus_catalog_product_id_fkey(image, category, product_type_id, metal_class, gold_age, weight, price_numeric, categories(name)), brands!pos_skus_brand_id_fkey(id, name)";

async function fetchPosCatalogMeta(options?: {
  includeMarketGold?: boolean;
  /** P10-04: only Bán (QV STAFF). Mua vào must stay full catalog — thiếu custody không chặn mua khách. */
  filterByGoldCustody?: boolean;
  /** Progressive A′: only first N sku rows (before mapping). */
  skuLimit?: number;
  /** Hydrate / scoped fetch by primary keys. */
  skuIds?: string[];
  /** Progressive B: skip MSP map (msp left empty until full hydrate). */
  skipMsp?: boolean;
  /** P17: chỉ loại ACCESSORY ở Mua vào; Bán hàng cho phép bán như SP thường. */
  excludeAccessory?: boolean;
}): Promise<CatalogMeta[]> {
  return withPerfSpan("pos.catalogMeta", async () => {
  const includeMarketGold = options?.includeMarketGold === true;
  const filterByGoldCustody = options?.filterByGoldCustody === true;
  const skuLimit = options?.skuLimit;
  const skuIdsFilter = options?.skuIds?.filter(Boolean);
  const skipMsp = options?.skipMsp === true;
  const excludeAccessory = options?.excludeAccessory === true;
  const supabase = await createServerSupabase();
  const branchId = await readCurrentBranchId(supabase);

  // P17: Bán hàng cho phép ACCESSORY; Mua vào truyền excludeAccessory=true (dùng is.null để giữ SKU cũ).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const applySkuFilter = (request: any) => {
    const base = includeMarketGold
      ? request.or("is_active.eq.true,is_market_gold.eq.true")
      : request.eq("is_active", true).eq("is_market_gold", false);
    return excludeAccessory
      ? base.or("receive_metal_kind.is.null,receive_metal_kind.neq.ACCESSORY")
      : base;
  };

  const loadSkuPages = async () => {
    return withPerfSpan("pos.catalogSkuPages", async () => {
      if (skuIdsFilter && skuIdsFilter.length > 0) {
        const chunkSize = 200;
        const chunks = Array.from(
          { length: Math.ceil(skuIdsFilter.length / chunkSize) },
          (_, i) => skuIdsFilter.slice(i * chunkSize, (i + 1) * chunkSize),
        );
        const parts = await Promise.all(
          chunks.map(async (chunk) => {
            let request = supabase
              .from("pos_skus")
              .select(POS_CATALOG_SKU_SELECT)
              .in("id", chunk)
              .order("name")
              .order("id");
            request = applySkuFilter(request);
            const { data, error } = await request;
            if (error) throw new Error(error.message);
            return data ?? [];
          }),
        );
        const rows = parts.flat();
        if (process.env.NODE_ENV === "development" || process.env.TLKV_PERF_LOG === "1") {
          console.info(`[tlkv-perf] pos.catalogSkuPages detail mode=ids rows=${rows.length}`);
        }
        return rows;
      }

      if (skuLimit != null && skuLimit > 0) {
        let request = supabase.from("pos_skus").select(POS_CATALOG_SKU_SELECT);
        request = applySkuFilter(request);
        const { data, error } = await request.order("name").order("id").range(0, skuLimit - 1);
        if (error) throw new Error(error.message);
        const rows = data ?? [];
        if (process.env.NODE_ENV === "development" || process.env.TLKV_PERF_LOG === "1") {
          console.info(
            `[tlkv-perf] pos.catalogSkuPages detail mode=limit limit=${skuLimit} rows=${rows.length}`,
          );
        }
        return rows;
      }

      const paged = await fetchAllPagesParallel(
        async (from, to) => {
          let request = supabase
            .from("pos_skus")
            .select(POS_CATALOG_SKU_SELECT)
            .order("name")
            .order("id")
            .range(from, to);
          request = applySkuFilter(request);
          return request;
        },
        {
          getId: (row) => String((row as { id?: string }).id ?? ""),
          pageSize: POS_CATALOG_PAGE_SIZE,
          concurrency: POS_CATALOG_PAGE_CONCURRENCY,
        },
      );
      if (process.env.NODE_ENV === "development" || process.env.TLKV_PERF_LOG === "1") {
        console.info(
          `[tlkv-perf] pos.catalogSkuPages detail pages=${paged.pageCount} requests=${paged.requestCount} rows=${paged.rows.length}`,
        );
      }
      return paged.rows;
    });
  };

  const progressive =
    skipMsp ||
    (skuLimit != null && skuLimit > 0) ||
    (skuIdsFilter != null && skuIdsFilter.length > 0);

  let pageRows: Awaited<ReturnType<typeof loadSkuPages>>;
  let mspBySku: Map<string, string>;
  let goldCustodyQty: Map<string, number> | null;

  if (!progressive) {
    const parallel = await Promise.all([
      loadSkuPages(),
      loadMspCatalogMap(),
      filterByGoldCustody ? loadGoldFundCustodyQtyMap() : Promise.resolve(null),
    ]);
    pageRows = parallel[0];
    mspBySku = parallel[1];
    goldCustodyQty = parallel[2];
  } else {
    goldCustodyQty = filterByGoldCustody ? await loadGoldFundCustodyQtyMap() : null;
    pageRows = await loadSkuPages();
    if (filterByGoldCustody && goldCustodyQty) {
      const custodyMap = goldCustodyQty;
      const need = skuLimit != null && skuLimit > 0 ? skuLimit : null;
      let filtered = pageRows.filter((row) => (custodyMap.get(String(row.id)) ?? 0) > 0);
      if (need != null && filtered.length < need && !(skuIdsFilter && skuIdsFilter.length > 0)) {
        const batch = Math.max(need * 4, 48);
        let from = pageRows.length;
        while (filtered.length < need && from < 2000) {
          let request = supabase.from("pos_skus").select(POS_CATALOG_SKU_SELECT);
          request = applySkuFilter(request);
          const { data, error } = await request
            .order("name")
            .order("id")
            .range(from, from + batch - 1);
          if (error) throw new Error(error.message);
          const chunk = data ?? [];
          if (chunk.length === 0) break;
          pageRows = pageRows.concat(chunk);
          filtered = pageRows.filter((row) => (custodyMap.get(String(row.id)) ?? 0) > 0);
          from += chunk.length;
          if (chunk.length < batch) break;
        }
      }
      pageRows = need != null ? filtered.slice(0, need) : filtered;
    }
    mspBySku = skipMsp
      ? new Map()
      : await loadMspCatalogMap(
          skuIdsFilter?.length
            ? skuIdsFilter
            : pageRows.map((row) => String((row as { id?: string }).id ?? "")).filter(Boolean),
        );
  }

  let rows = pageRows;
  // START - Cursor - P10-04 - 04/12/2026
  if (!progressive && filterByGoldCustody && goldCustodyQty) {
    rows = rows.filter((row) => (goldCustodyQty.get(String(row.id)) ?? 0) > 0);
  }
  // END - Cursor - P10-04 - 04/12/2026

  return rows.map((row) => {
    const price = firstEmbed(row.gold_price_rows as PriceEmbed | PriceEmbed[] | null);
    const product = firstEmbed(row.products as ProductEmbed);
    const stock = pickStockEmbed<{
      quantity: number | string | null;
      last_cost_dong?: number | string | null;
      branch_id?: string | null;
    }>(row.pos_inventory_stock, branchId);
    const brand = firstEmbed(
      (row as { brands?: { id: string; name: string } | { id: string; name: string }[] | null })
        .brands,
    );
    const isMarketGold = Boolean(row.is_market_gold);
    const sell = price?.sell == null ? 0 : Number(price.sell);
    const buy = price?.buy == null ? 0 : Number(price.buy);
    const boardUnitChi = Number(row.board_unit_chi);
    const perChiDivisor = boardUnitChi > 0 ? boardUnitChi : 1;
    const lastCost =
      stock?.last_cost_dong != null && stock.last_cost_dong !== ""
        ? Number(stock.last_cost_dong)
        : null;
    // P9 bạc: ưu tiên pos_skus.manual_sell_dong; fallback products.price_numeric (catalog cũ).
    const skuManualRaw = Number(
      (row as { manual_sell_dong?: number | string | null }).manual_sell_dong,
    );
    const productManualRaw =
      product?.price_numeric != null && product.price_numeric !== ""
        ? Number(product.price_numeric)
        : null;
    const manualSellDong =
      Number.isFinite(skuManualRaw) && skuManualRaw > 0
        ? Math.round(skuManualRaw)
        : productManualRaw != null && Number.isFinite(productManualRaw) && productManualRaw > 0
          ? Math.round(productManualRaw)
          : null;
    const receiveMetalKind = String(
      (row as { receive_metal_kind?: string | null }).receive_metal_kind ?? "",
    )
      .trim()
      .toUpperCase();
    const isSilverReceive = receiveMetalKind === "SILVER";
    const referenceSellDongPerChi = sell > 0 ? Math.round(sell / perChiDivisor) : 0;
    // Purchase: board buy / chỉ; never use sell column.
    const suggestedBuyDongPerChi = buy > 0 ? Math.round(buy / perChiDivisor) : 0;
    const suggestedBuyDongPerPiece =
      lastCost != null && Number.isFinite(lastCost) && lastCost > 0 ? Math.round(lastCost) : 0;
    const laborFeeDong = Number(row.labor_fee_dong ?? 0);
    const stonePriceDong = Number((row as { stone_price_dong?: number | string | null }).stone_price_dong ?? 0);
    const stoneWeightChi = Number((row as { stone_weight_chi?: number | string | null }).stone_weight_chi ?? 0);
    const stoneQuantity = Number((row as { stone_quantity?: number | string | null }).stone_quantity ?? 0);
    const stoneUnitPriceDong = Number(
      (row as { stone_unit_price_dong?: number | string | null }).stone_unit_price_dong ?? 0,
    );
    // Market SKUs get their gold price from the group price row in listPosCatalog (P4 C5).
    // Null/LINK = AS-IS board×TL; HESO = (TL×HL×board_per_chi + labor)×heso − labor (cart still +labor+stone).
    // P9 bạc: không dùng board sell để tính giá bán.
    const sellPricingMode =
      String((row as { sell_pricing_mode?: string | null }).sell_pricing_mode ?? "")
        .trim()
        .toUpperCase() === "HESO"
        ? "HESO"
        : "LINK";
    const sellPricingHl = Number((row as { sell_pricing_hl?: number | string | null }).sell_pricing_hl);
    const sellPricingMultiplier = Number(
      (row as { sell_pricing_multiplier?: number | string | null }).sell_pricing_multiplier,
    );
    let goldUnitDong: number | null = null;
    const hasPriceRow = row.price_row_id != null && String(row.price_row_id).trim() !== "";
    // P9.4: vàng không link + manual_sell = cơ sở (ex-labor). Bạc all-in xử lý riêng bên dưới.
    const goldManualBase =
      !isMarketGold &&
      !isSilverReceive &&
      !hasPriceRow &&
      manualSellDong != null &&
      manualSellDong > 0
        ? manualSellDong
        : null;
    if (goldManualBase != null) {
      goldUnitDong = goldManualBase;
    } else if (!isMarketGold && !isSilverReceive && sell > 0) {
      if (
        sellPricingMode === "HESO" &&
        Number.isFinite(sellPricingHl) &&
        sellPricingHl > 0 &&
        sellPricingHl <= 1 &&
        Number.isFinite(sellPricingMultiplier) &&
        sellPricingMultiplier > 0
      ) {
        const hesoUnit = calcGoldSellDongFromHesoBoard(
          sell,
          perChiDivisor,
          Number(row.weight_chi ?? 0),
          sellPricingHl,
          laborFeeDong,
          sellPricingMultiplier,
        );
        goldUnitDong = hesoUnit == null ? null : hesoUnit - laborFeeDong;
      } else {
        goldUnitDong = Math.round(sell * (Number(row.weight_chi) / perChiDivisor));
      }
    }
    // Board/HESO hoặc P9.4 gold manual base → +labor+stone; bạc all-in = manual_sell nguyên.
    const unitPriceDong =
      goldUnitDong !== null
        ? goldUnitDong + laborFeeDong + stonePriceDong
        : !isMarketGold && isSilverReceive && manualSellDong != null
          ? manualSellDong
          : !isMarketGold && !isSilverReceive && manualSellDong != null && !hasPriceRow
            ? manualSellDong + laborFeeDong + stonePriceDong
            : null;
    // Prefer categories.name (live /admin taxonomy) over denormalized products.category text.
    const categoryEmbed = product?.categories;
    const categoryFromTaxonomy = Array.isArray(categoryEmbed)
      ? categoryEmbed[0]?.name
      : categoryEmbed?.name;
    const category = isMarketGold
      ? categoryFromTaxonomy?.trim() || product?.category || "Vàng thị trường"
      : categoryFromTaxonomy?.trim() || product?.category || "Khác";
    const msp = mspBySku.get(String(row.id)) ?? "";
    return {
      skuId: row.id,
      sku: row.sku,
      msp,
      name: row.name,
      weightChi: Number(row.weight_chi ?? 0),
      // START - Cursor - silver-chi-by-weight - 18/12/2026
      // Không có products (vàng/bạc thị trường) → undefined: weight_chi là TL thật.
      measuredWeightChi: (() => {
        if (!product) return undefined;
        const w = Number(product.weight);
        return product.weight != null && Number.isFinite(w) && w > 0 ? w : null;
      })(),
      // END - Cursor - silver-chi-by-weight - 18/12/2026
      unitPriceDong,
      imageUrl: product?.image || null,
      category,
      browseGroup:
        isMarketGold || category.trim().toLowerCase() === MARKET_GOLD_GROUP.toLowerCase()
          ? MARKET_GOLD_GROUP
          : browseGroupFromProduct(row.name, category),
      brandId: brand?.id ?? row.brand_id ?? null,
      brandName: brand?.name ?? price?.brand ?? null,
      productTypeId: product?.product_type_id ?? null,
      metalClass: product?.metal_class ?? null,
      voucherBuyPerPieceDong: hasPriceRow && buy > 0 ? (Number(row.weight_chi ?? 0) * buy) / perChiDivisor : null, // Cursor - p18-voucher-type2-type4 - 24/12/2026
      // START - Cursor - P10-04 - 04/12/2026
      ...(() => {
        const storeQty = Number(stock?.quantity ?? 0);
        if (filterByGoldCustody && goldCustodyQty) {
          const custody = Math.trunc(goldCustodyQty.get(String(row.id)) ?? 0);
          return {
            storeQuantity: storeQty,
            fundCustodyQty: custody,
            quantity: Math.min(storeQty, custody),
          };
        }
        return { quantity: storeQty, storeQuantity: storeQty, fundCustodyQty: null };
      })(),
      // END - Cursor - P10-04 - 04/12/2026
      isMarketGold,
      goldUnitDong,
      laborFeeDong,
      stoneWeightChi,
      stoneQuantity,
      stoneUnitPriceDong,
      stonePriceDong,
      lastCostDong: lastCost,
      manualSellDong,
      priceRowId: row.price_row_id != null ? String(row.price_row_id) : null,
      referenceSellDongPerChi:
        referenceSellDongPerChi > 0
          ? referenceSellDongPerChi
          : lastCost != null && lastCost > 0 && Number(row.weight_chi) > 0
            ? Math.round(lastCost / Number(row.weight_chi))
            : 0,
      suggestedBuyDongPerChi,
      suggestedBuyDongPerPiece,
      goldTypeHint: price?.product ? String(price.product) : null,
      // START - Cursor - no-hl-piece-display - 16/12/2026
      // HL SoT: products.gold_age trước; board purity chỉ hint mua (không coi là đã nhập HL).
      goldAge: (() => {
        const raw = product?.gold_age;
        if (raw == null || String(raw).trim() === "") return null;
        return String(raw).trim();
      })(),
      goldAgeHint: (() => {
        const productAge =
          product?.gold_age != null && String(product.gold_age).trim() !== ""
            ? String(product.gold_age).trim()
            : null;
        if (productAge) return productAge;
        return normalizeBoardPurityHint(
          price?.purity != null ? String(price.purity) : null,
        );
      })(),
      // END - Cursor - no-hl-piece-display - 16/12/2026
      allowDirectBuy: Boolean(row.allow_direct_buy),
    };
  });
  });
}

export async function listPosBrands(): Promise<PosBrandOption[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_list_brands");
  if (error) throw new Error(error.message);
  const rows = (data as Array<{ id: string; name: string; slug: string; isActive?: boolean }> | null) ?? [];
  return rows
    .filter((row) => row.isActive !== false)
    .map((row) => ({ id: row.id, name: row.name, slug: row.slug }));
}

/** Published contract: active product types (Loại sản phẩm) for catalog filters. */
export async function listPosProductTypes(): Promise<PosProductTypeOption[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("product_types")
    .select("id, name")
    .eq("is_active", true)
    .order("sort_order")
    .order("name");
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({ id: String(row.id), name: String(row.name ?? "") }));
}

async function fetchPosStockMap(skuIds?: string[]): Promise<Record<string, number>> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_list_sku_stock", {
    p_sku_ids: skuIds?.length ? skuIds : null,
  });
  if (error) {
    const branchId = await readCurrentBranchId(supabase);
    let builder = supabase.from("pos_inventory_stock").select("sku_id, quantity").eq("branch_id", branchId);
    if (skuIds?.length) builder = builder.in("sku_id", skuIds);
    const { data: rows, error: stockError } = await builder;
    if (stockError) throw new Error(error.message);
    const map: Record<string, number> = {};
    for (const row of rows ?? []) {
      map[row.sku_id] = Number(row.quantity ?? 0);
    }
    return map;
  }
  const items = (
    data as { items?: Array<{ sku_id: string; quantity: number | string }> } | null
  )?.items;
  const map: Record<string, number> = {};
  for (const row of items ?? []) {
    map[row.sku_id] = Number(row.quantity ?? 0);
  }
  return map;
}

type MarketStockRow = {
  skuId: string;
  marketClass: MarketGoldClass;
  goldType: string | null;
  goldAge: string | null;
  boughtAt: string | null;
};

/** In-stock MG SKUs with their group; empty on failure (grid then shows empty groups). */
async function fetchMarketGoldStock(): Promise<Map<string, MarketStockRow>> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_list_market_gold_stock");
  const map = new Map<string, MarketStockRow>();
  if (error || !Array.isArray(data)) return map;
  for (const raw of data as Array<Record<string, unknown>>) {
    const cls = String(raw.marketClass ?? "") as MarketGoldClass;
    if (!MARKET_GOLD_CLASSES.includes(cls)) continue;
    map.set(String(raw.skuId), {
      skuId: String(raw.skuId),
      marketClass: cls,
      goldType: raw.goldType == null ? null : String(raw.goldType),
      goldAge: raw.goldAge == null ? null : String(raw.goldAge),
      boughtAt: raw.boughtAt == null ? null : String(raw.boughtAt),
    });
  }
  return map;
}

/** Display-only price per chỉ for the market group cards (mua / bán tabs). */
export async function listMarketGoldClassPrices(): Promise<MarketGoldClassPrices> {
  return withPerfSpan("pos.marketClassPrices", async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_market_gold_class_prices");
    if (error || !data || typeof data !== "object") return {};
    const out: MarketGoldClassPrices = {};
    for (const [cls, raw] of Object.entries(data as Record<string, Record<string, unknown>>)) {
      if (!MARKET_GOLD_CLASSES.includes(cls as MarketGoldClass)) continue;
      out[cls as MarketGoldClass] = {
        priceRowId: String(raw.priceRowId ?? ""),
        buyDong: Number(raw.buyDong ?? 0),
        sellDong: Number(raw.sellDong ?? 0),
      };
    }
    return out;
  });
}

function mapCatalogMetaToPosItems(
  meta: CatalogMeta[],
  marketStock: Map<string, MarketStockRow>,
  classPrices: MarketGoldClassPrices,
): PosCatalogItem[] {
  return meta.map((item) => {
    const market = item.isMarketGold ? marketStock.get(item.skuId) : undefined;
    // START - Cursor - mg-sell-as-normal - 16/12/2026
    // MG: ưu tiên bảng giá nhóm × TL; thiếu/sell=0 → fallback last_cost (PO 2026-12-16, bỏ chặn C5).
    const classSell = market ? (classPrices[market.marketClass]?.sellDong ?? 0) : 0;
    const lastCost =
      item.lastCostDong != null && Number.isFinite(item.lastCostDong) && item.lastCostDong > 0
        ? Math.round(item.lastCostDong)
        : null;
    const goldUnitDong = item.isMarketGold
      ? classSell > 0
        ? Math.round(classSell * item.weightChi)
        : lastCost
      : (item.goldUnitDong ?? null);
    const laborFeeDong = item.laborFeeDong ?? 0;
    const stonePriceDong = item.stonePriceDong ?? 0;
    const boardUnit =
      goldUnitDong === null
        ? null
        : item.isMarketGold && classSell <= 0 && lastCost != null
          ? lastCost
          : goldUnitDong + laborFeeDong + stonePriceDong;
    // Prefer meta unitPrice (P9 bạc all-in / P9.4 vàng manual+labor) when board path empty.
    const unitPriceDong =
      boardUnit !== null
        ? boardUnit
        : item.isMarketGold
          ? null
          : item.unitPriceDong != null
            ? item.unitPriceDong
            : item.manualSellDong != null && item.manualSellDong > 0
              ? item.manualSellDong
              : null;
    // END - Cursor - mg-sell-as-normal - 16/12/2026
    return {
      skuId: item.skuId,
      sku: item.sku,
      msp: item.msp ?? "",
      name: item.name,
      weightChi: item.weightChi,
      measuredWeightChi: item.measuredWeightChi, // Cursor - silver-chi-by-weight - 18/12/2026
      unitPriceDong,
      goldUnitDong,
      laborFeeDong,
      stoneWeightChi: item.stoneWeightChi ?? 0,
      stoneQuantity: item.stoneQuantity ?? 0,
      stoneUnitPriceDong: item.stoneUnitPriceDong ?? 0,
      stonePriceDong,
      imageUrl: item.imageUrl,
      category: item.category,
      browseGroup: item.browseGroup,
      brandId: item.brandId,
      brandName: item.brandName,
      productTypeId: item.productTypeId ?? null,
      metalClass: item.metalClass ?? null,
      voucherBuyPerPieceDong: item.voucherBuyPerPieceDong ?? null, // Cursor - p18-voucher-type2-type4 - 24/12/2026
      quantity: item.quantity,
      storeQuantity: item.storeQuantity ?? item.quantity,
      fundCustodyQty: item.fundCustodyQty ?? null,
      isMarketGold: item.isMarketGold,
      lastCostDong: item.lastCostDong ?? null,
      referenceSellDongPerChi: item.referenceSellDongPerChi,
      suggestedBuyDongPerChi: item.suggestedBuyDongPerChi,
      suggestedBuyDongPerPiece: item.suggestedBuyDongPerPiece,
      manualSellDong: item.manualSellDong ?? null,
      goldAge: item.goldAge ?? null,
      ...marketFields(market),
      // MG buy age ghi đè gold_age catalog nếu có.
      ...(market?.goldAge != null && String(market.goldAge).trim() !== ""
        ? { goldAge: String(market.goldAge).trim() }
        : {}),
    };
  });
}

function marketFields(row: MarketStockRow | undefined): Partial<PosCatalogItem> {
  if (!row) return {};
  return {
    marketClass: row.marketClass,
    goldType: row.goldType,
    goldAge: row.goldAge,
    boughtAt: row.boughtAt,
  };
}

export async function listPosCatalog(options?: {
  /** PERF-001: share one prices fetch with PosPage (Promise or resolved map). */
  marketPrices?: MarketGoldClassPrices | Promise<MarketGoldClassPrices>;
}): Promise<PosCatalogItem[]> {
  return withPerfSpan("pos.listPosCatalog", async () => {
    const [meta, marketStock, classPrices] = await Promise.all([
      // Bán: QV STAFF chỉ thấy SKU đã cấp (P10-04). Mua vào dùng listPosCatalogWithPricing — không filter.
      fetchPosCatalogMeta({ includeMarketGold: true, filterByGoldCustody: true }),
      fetchMarketGoldStock(),
      options?.marketPrices !== undefined
        ? Promise.resolve(options.marketPrices)
        : listMarketGoldClassPrices(),
    ]);
    return mapCatalogMetaToPosItems(meta, marketStock, classPrices);
  });
}

/** A′ page-1: first PAGE1_SIZE sell cards without MSP map (MSP fills on full/hydrate). */
export async function listPosCatalogFirstPage(options?: {
  marketPrices?: MarketGoldClassPrices | Promise<MarketGoldClassPrices>;
}): Promise<PosCatalogItem[]> {
  return withPerfSpan("pos.listPosCatalogFirstPage", async () => {
    const [meta, marketStock, classPrices] = await Promise.all([
      fetchPosCatalogMeta({
        includeMarketGold: true,
        filterByGoldCustody: true,
        skuLimit: POS_CATALOG_PAGE1_SIZE,
        skipMsp: true,
      }),
      fetchMarketGoldStock(),
      options?.marketPrices !== undefined
        ? Promise.resolve(options.marketPrices)
        : listMarketGoldClassPrices(),
    ]);
    return mapCatalogMetaToPosItems(meta, marketStock, classPrices);
  });
}

/** Hydrate missing sell SKUs by id (scan / MSP search). */
export async function listPosCatalogBySkuIds(
  skuIds: string[],
  options?: { marketPrices?: MarketGoldClassPrices | Promise<MarketGoldClassPrices> },
): Promise<PosCatalogItem[]> {
  const unique = [...new Set(skuIds.filter(Boolean))];
  if (unique.length === 0) return [];
  return withPerfSpan("pos.listPosCatalogBySkuIds", async () => {
    const [meta, marketStock, classPrices] = await Promise.all([
      fetchPosCatalogMeta({
        includeMarketGold: true,
        filterByGoldCustody: true,
        skuIds: unique,
      }),
      fetchMarketGoldStock(),
      options?.marketPrices !== undefined
        ? Promise.resolve(options.marketPrices)
        : listMarketGoldClassPrices(),
    ]);
    return mapCatalogMetaToPosItems(meta, marketStock, classPrices);
  });
}

/**
 * Published catalog contract for consumers that also need board buy/sell metadata.
 * Purchase cards stay non-market (market gold uses the dedicated buy slip).
 * Never applies QV custody filter — thiếu vàng chỉ chặn bán, không chặn mua khách.
 */
export async function listPosCatalogWithPricing(): Promise<PosCatalogPricingItem[]> {
  return fetchPosCatalogMeta({
    includeMarketGold: false,
    filterByGoldCustody: false,
    excludeAccessory: true,
  });
}

export async function listPosCatalogWithPricingFirstPage(): Promise<PosCatalogPricingItem[]> {
  return withPerfSpan("pos.listPosCatalogWithPricingFirstPage", async () =>
    fetchPosCatalogMeta({
      includeMarketGold: false,
      filterByGoldCustody: false,
      excludeAccessory: true,
      skuLimit: POS_CATALOG_PAGE1_SIZE,
      skipMsp: true,
    }),
  );
}

export async function listPosCatalogWithPricingBySkuIds(
  skuIds: string[],
): Promise<PosCatalogPricingItem[]> {
  const unique = [...new Set(skuIds.filter(Boolean))];
  if (unique.length === 0) return [];
  return withPerfSpan("pos.listPosCatalogWithPricingBySkuIds", async () =>
    fetchPosCatalogMeta({
      includeMarketGold: false,
      filterByGoldCustody: false,
      excludeAccessory: true,
      skuIds: unique,
    }),
  );
}

export async function listPosStockOnly(skuIds?: string[]): Promise<Record<string, number>> {
  return fetchPosStockMap(skuIds);
}

export async function listHeldOrders(): Promise<HeldOrderListResult> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_list_held_orders");
  if (error) throw new Error(error.message);
  return mapHeldOrderList(data);
}

/** Plan A — one RPC for POS sell-tab shell (brands + types + held + market prices). */
export async function loadPosSellShellBundle(): Promise<{
  brands: PosBrandOption[];
  productTypes: PosProductTypeOption[];
  heldOrders: HeldOrderListResult;
  marketPrices: MarketGoldClassPrices;
}> {
  return withPerfSpan("pos.bootSellShell", async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_boot_sell_shell");
    if (error) throw new Error(error.message);
    const raw = (data ?? {}) as {
      brands?: Array<{ id: string; name: string; slug: string; isActive?: boolean }>;
      productTypes?: Array<{ id: string; name: string }>;
      heldOrders?: unknown;
      marketPrices?: Record<string, Record<string, unknown>>;
    };

    const brands = (raw.brands ?? [])
      .filter((row) => row.isActive !== false)
      .map((row) => ({ id: row.id, name: row.name, slug: row.slug }));

    const productTypes = (raw.productTypes ?? []).map((row) => ({
      id: String(row.id),
      name: String(row.name ?? ""),
    }));

    const marketPrices: MarketGoldClassPrices = {};
    for (const [cls, priceRaw] of Object.entries(raw.marketPrices ?? {})) {
      if (!MARKET_GOLD_CLASSES.includes(cls as MarketGoldClass)) continue;
      marketPrices[cls as MarketGoldClass] = {
        priceRowId: String(priceRaw.priceRowId ?? ""),
        buyDong: Number(priceRaw.buyDong ?? 0),
        sellDong: Number(priceRaw.sellDong ?? 0),
      };
    }

    return {
      brands,
      productTypes,
      heldOrders: mapHeldOrderList(raw.heldOrders),
      marketPrices,
    };
  });
}

export async function listPosOperators(): Promise<import("./types").PosOperatorOption[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_list_sale_operators");
  if (error) throw new Error(error.message);
  const items = (
    data as { items?: Array<{ id: string; staff_no: string; full_name: string }> } | null
  )?.items;
  return (items ?? []).map((row) => ({
    id: row.id,
    staffNo: row.staff_no,
    fullName: row.full_name,
  }));
}
