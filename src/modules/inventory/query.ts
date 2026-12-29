import { cache } from "react";
import { pickStockEmbed, readCurrentBranchId } from "@/shared/lib/branch-stock";
import { createServerSupabase } from "@/shared/supabase/server";
import type {
  BrandCategoryLink,
  CategoryOption,
  LedgerRow,
  PriceRowOption,
  ProductTypeOption,
  StockRow,
} from "./types";

function unitPrice(
  sell: number | null,
  weightChi: number,
  boardUnitChi: number,
  labor: number,
): number | null {
  if (sell === null || sell <= 0 || boardUnitChi <= 0) return null;
  return Math.round(sell * (weightChi / boardUnitChi) + labor);
}

function firstEmbed<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

/**
 * Stock rows for warehouse screens.
 * `includeMarketGold`: Tồn kho + Điều chỉnh kho (PO 2026-12-16 — MG luôn is_active=false).
 * Receive / order pickers vẫn gọi listStock() không flag → chỉ is_active.
 */
/** `{ skuId: hàm lượng }` from RPC `pos_list_sku_purity`; empty map on failure (export column stays blank). */
export async function fetchSkuPurityMap(skuIds: string[]): Promise<Record<string, string>> {
  if (skuIds.length === 0) return {};
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_list_sku_purity", { p_sku_ids: skuIds });
  if (error || !data || typeof data !== "object") return {};
  return data as Record<string, string>;
}

// START - Cursor - label-audit-stock - 10/12/2026
/** PostgREST default max-rows is 1000 — page until exhausted. */
const STOCK_LIST_PAGE_SIZE = 1000;
const STOCK_LIST_PAGE_CONCURRENCY = 3; // ECO0692_ANHNT - P28 - 28/12/2026

const STOCK_LIST_SELECT =
  "id, sku, name, brand_id, weight_chi, board_unit_chi, labor_fee_dong, is_market_gold, market_purity_class, jewelry_buy_class, price_row_id, manual_sell_dong, receive_metal_kind, gold_price_rows!pos_skus_price_row_id_fkey(sell), pos_inventory_stock(quantity, last_cost_dong, updated_at, branch_id), products!pos_skus_catalog_product_id_fkey(image, category, product_type_id, metal_class, weight, categories(name)), brands!pos_skus_brand_id_fkey(name)"; // ECO0692_ANHNT - label-silver-manual-sell - 17/12/2026 | Cursor - silver-chi-by-weight - 18/12/2026

type StockListRawRow = {
  id: string;
  sku: string;
  name: string;
  brand_id?: string | null;
  weight_chi: number | string;
  board_unit_chi: number | string;
  labor_fee_dong: number | string | null;
  is_market_gold?: boolean;
  market_purity_class?: string | null;
  jewelry_buy_class?: string | null;
  // START - ECO0692_ANHNT - label-silver-manual-sell - 17/12/2026
  price_row_id?: string | null;
  manual_sell_dong?: number | string | null;
  receive_metal_kind?: string | null;
  // END - ECO0692_ANHNT - label-silver-manual-sell - 17/12/2026
  gold_price_rows?: unknown;
  pos_inventory_stock?: unknown;
  products?: unknown;
  brands?: unknown;
};

async function fetchAllStockRawRows(options?: {
  includeMarketGold?: boolean;
}): Promise<StockListRawRow[]> {
  const supabase = await createServerSupabase();
  // START - ECO0692_ANHNT - P28 - 28/12/2026
  async function fetchPage(pageIndex: number): Promise<StockListRawRow[]> {
    const from = pageIndex * STOCK_LIST_PAGE_SIZE;
    let request = supabase
      .from("pos_skus")
      .select(STOCK_LIST_SELECT)
      .order("name")
      .order("id")
      .range(from, from + STOCK_LIST_PAGE_SIZE - 1);
    request = options?.includeMarketGold
      ? request.or("is_active.eq.true,is_market_gold.eq.true,jewelry_buy_class.not.is.null")
      : request.eq("is_active", true);
    const { data, error } = await request;
    if (error) throw new Error(error.message);
    return (data ?? []) as StockListRawRow[];
  }

  const all: StockListRawRow[] = [];
  const seen = new Set<string>();
  for (let batchStart = 0; ; batchStart += STOCK_LIST_PAGE_CONCURRENCY) {
    const pages = await Promise.all(
      Array.from({ length: STOCK_LIST_PAGE_CONCURRENCY }, (_, i) => fetchPage(batchStart + i)),
    );
    for (const chunk of pages) {
      for (const row of chunk) {
        if (seen.has(row.id)) continue;
        seen.add(row.id);
        all.push(row);
      }
      if (chunk.length < STOCK_LIST_PAGE_SIZE) return all;
    }
  }
  // END - ECO0692_ANHNT - P28 - 28/12/2026
}
// END - Cursor - label-audit-stock - 10/12/2026

async function listStockUncached(options?: {
  includeMarketGold?: boolean;
  withPurity?: boolean;
  branchId?: string;
}): Promise<StockRow[]> {
  // START - Cursor - label-audit-stock - 10/12/2026
  // START - ECO0692_ANHNT - P28 - 28/12/2026
  const [data, branchId] = await Promise.all([
    fetchAllStockRawRows({ includeMarketGold: options?.includeMarketGold }),
    options?.branchId
      ? Promise.resolve(options.branchId)
      : createServerSupabase().then((supabase) => readCurrentBranchId(supabase)),
  ]);
  // END - ECO0692_ANHNT - P28 - 28/12/2026
  // END - Cursor - label-audit-stock - 10/12/2026
  const purityBySku = options?.withPurity
    ? await fetchSkuPurityMap(data.map((row) => row.id))
    : null;

  return data.map((row) => {
    type PriceEmbed = { sell?: number | string | null };
    type StockEmbed = {
      quantity?: number | string | null;
      last_cost_dong?: number | string | null;
      updated_at?: string | null;
      branch_id?: string | null;
    };
    type ProductEmbed = {
      image: string | null;
      category: string | null;
      product_type_id: string | null;
      metal_class: string | null;
      weight?: number | string | null; // Cursor - silver-chi-by-weight - 18/12/2026
      categories?: { name: string | null } | { name: string | null }[] | null;
    };
    const price = firstEmbed(row.gold_price_rows as PriceEmbed | PriceEmbed[] | null);
    const stock = pickStockEmbed<StockEmbed>(row.pos_inventory_stock, branchId);
    const product = firstEmbed(row.products as ProductEmbed[] | ProductEmbed | null);
    const brand = firstEmbed(row.brands as { name: string } | { name: string }[] | null);
    const catEmbed = product?.categories;
    const categoryLive = Array.isArray(catEmbed) ? catEmbed[0]?.name : catEmbed?.name;
    const isMarketGold = Boolean(row.is_market_gold);
    const marketPurityClass = row.market_purity_class ?? null;
    const jewelryBuyClass =
      row.jewelry_buy_class === "9999" || row.jewelry_buy_class === "999"
        ? row.jewelry_buy_class
        : null;
    const lastCost =
      stock?.last_cost_dong != null ? Number(stock.last_cost_dong) : null;
    const boardPrice = unitPrice(
      price?.sell === undefined || price?.sell === null ? null : Number(price.sell),
      Number(row.weight_chi),
      Number(row.board_unit_chi),
      Number(row.labor_fee_dong),
    );
    // START - ECO0692_ANHNT - label-silver-manual-sell - 17/12/2026
    const manualSell = Number(row.manual_sell_dong);
    const hasManualSell = Number.isFinite(manualSell) && manualSell > 0;
    const isSilverReceive =
      String(row.receive_metal_kind ?? "").trim().toUpperCase() === "SILVER";
    const hasPriceRow = row.price_row_id != null && String(row.price_row_id).trim() !== "";
    const sellPrice = isSilverReceive
      ? hasManualSell
        ? Math.round(manualSell)
        : null
      : !hasPriceRow && hasManualSell
        ? Math.round(manualSell + Number(row.labor_fee_dong ?? 0))
        : boardPrice;
    // END - ECO0692_ANHNT - label-silver-manual-sell - 17/12/2026
    const stockUpdatedAt = stock?.updated_at != null ? String(stock.updated_at) : null;
    return {
      skuId: row.id,
      sku: row.sku,
      name: row.name,
      quantity: Number(stock?.quantity ?? 0),
      weightChi: Number(row.weight_chi),
      // START - Cursor - silver-chi-by-weight - 18/12/2026
      measuredWeightChi: (() => {
        if (!product) return undefined;
        const w = Number(product.weight);
        return product.weight != null && Number.isFinite(w) && w > 0 ? w : null;
      })(),
      // END - Cursor - silver-chi-by-weight - 18/12/2026
      unitPriceDong: isMarketGold || jewelryBuyClass ? lastCost : sellPrice, // ECO0692_ANHNT - label-silver-manual-sell - 17/12/2026
      lastCostDong: lastCost,
      imageUrl: product?.image || null,
      category: categoryLive?.trim() || product?.category || "Khác",
      brandId: row.brand_id ?? null,
      brandName: brand?.name ?? null,
      productTypeId: product?.product_type_id ?? null,
      metalClass: product?.metal_class ?? null,
      stockUpdatedAt,
      isMarketGold,
      marketPurityClass,
      jewelryBuyClass,
      ...(purityBySku ? { purity: purityBySku[row.id] ?? null } : {}),
    };
  });
}

/** Request-dedupe: same options within one RSC tree share one fetch. */
const listStockCached = cache(async (includeMarketGold: "0" | "1", withPurity: "0" | "1") =>
  listStockUncached({
    includeMarketGold: includeMarketGold === "1",
    withPurity: withPurity === "1",
  }),
);

export async function listStock(options?: {
  includeMarketGold?: boolean;
  withPurity?: boolean;
}): Promise<StockRow[]> {
  return listStockCached(
    options?.includeMarketGold ? "1" : "0",
    options?.withPurity ? "1" : "0",
  );
}

/** P21b: tồn theo cơ sở đích (xưởng soạn dòng SP có sẵn). */
export async function listStockAtBranch(
  branchId: string,
  options?: { includeMarketGold?: boolean; withPurity?: boolean },
): Promise<StockRow[]> {
  return listStockUncached({ ...options, branchId });
}

/** P15 tab Điều chỉnh: chỉ STOCK_ADJUSTMENT_IN / OUT. */
export async function listAdjustLedger(limit = 40): Promise<LedgerRow[]> {
  const supabase = await createServerSupabase();
  const branchId = await readCurrentBranchId(supabase);
  const { data, error } = await supabase
    .from("pos_inventory_transactions")
    .select(
      "id, sku_id, type, quantity, before_quantity, after_quantity, reason, created_at, actor_email, reference_type, reference_id, pos_skus(sku, name)",
    )
    .eq("branch_id", branchId)
    .in("type", ["STOCK_ADJUSTMENT_IN", "STOCK_ADJUSTMENT_OUT"])
    .order("created_at", { ascending: false })
    .limit(Math.min(Math.max(limit, 1), 100));
  if (error) throw new Error(error.message);

  const skuIds = [
    ...new Set(
      (data ?? [])
        .map((row) => (row.sku_id ? String(row.sku_id) : ""))
        .filter(Boolean),
    ),
  ];
  const customerBySku = await latestBuyCustomerBySku(supabase, skuIds);

  return (data ?? []).map((row) => {
    const sku = Array.isArray(row.pos_skus) ? row.pos_skus[0] : row.pos_skus;
    const skuId = row.sku_id ? String(row.sku_id) : "";
    return {
      id: row.id,
      sku: sku?.sku ?? "",
      name: sku?.name ?? "",
      type: row.type,
      quantity: Number(row.quantity),
      beforeQuantity: Number(row.before_quantity),
      afterQuantity: Number(row.after_quantity),
      reason: row.reason,
      createdAt: row.created_at,
      actorEmail: row.actor_email,
      referenceType: row.reference_type,
      referenceId: row.reference_id,
      costPriceDong: null,
      brandName: null,
      customerName: customerBySku.get(skuId) ?? null,
      customerPhone: null,
      customerCitizenId: null,
    };
  });
}

/** P25: khách trên lịch sử điều chỉnh = khách phiếu mua gần nhất của SKU. */
async function latestBuyCustomerBySku(
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  skuIds: string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (skuIds.length === 0) return out;
  const branchId = await readCurrentBranchId(supabase);
  const { data, error } = await supabase
    .from("pos_buy_items")
    .select("sku_id, pos_buys!inner(created_at, customer_name_snapshot, branch_id, pos_customers(name))")
    .eq("pos_buys.branch_id", branchId)
    .in("sku_id", skuIds);
  if (error || !data) return out;

  const latestAt = new Map<string, string>();
  for (const row of data) {
    const skuId = row.sku_id ? String(row.sku_id) : "";
    if (!skuId) continue;
    const buy = firstEmbed(
      row.pos_buys as
        | {
            created_at?: string | null;
            customer_name_snapshot?: string | null;
            pos_customers?: { name?: string | null } | { name?: string | null }[] | null;
          }
        | {
            created_at?: string | null;
            customer_name_snapshot?: string | null;
            pos_customers?: { name?: string | null } | { name?: string | null }[] | null;
          }[]
        | null,
    );
    if (!buy) continue;
    const createdAt = String(buy.created_at ?? "");
    const prev = latestAt.get(skuId);
    if (prev && createdAt && createdAt < prev) continue;
    const customer = firstEmbed(buy.pos_customers ?? null);
    const name = String(customer?.name ?? buy.customer_name_snapshot ?? "").trim();
    latestAt.set(skuId, createdAt);
    if (name) out.set(skuId, name);
    else out.delete(skuId);
  }
  return out;
}

export async function listLedger(): Promise<LedgerRow[]> {
  const supabase = await createServerSupabase();
  const branchId = await readCurrentBranchId(supabase);
  const { data, error } = await supabase
    .from("pos_inventory_transactions")
    .select(
      "id, type, quantity, before_quantity, after_quantity, reason, created_at, actor_email, reference_type, reference_id, pos_skus(sku, name)",
    )
    .eq("branch_id", branchId)
    .order("created_at", { ascending: false })
    .limit(40);
  if (error) throw new Error(error.message);

  return (data ?? []).map((row) => {
    const sku = Array.isArray(row.pos_skus) ? row.pos_skus[0] : row.pos_skus;
    return {
      id: row.id,
      sku: sku?.sku ?? "",
      name: sku?.name ?? "",
      type: row.type,
      quantity: Number(row.quantity),
      beforeQuantity: Number(row.before_quantity),
      afterQuantity: Number(row.after_quantity),
      reason: row.reason,
      createdAt: row.created_at,
      actorEmail: row.actor_email,
      referenceType: row.reference_type,
      referenceId: row.reference_id,
      costPriceDong: null,
      brandName: null,
      customerName: null,
      customerPhone: null,
      customerCitizenId: null,
    };
  });
}

export async function listCategories(): Promise<CategoryOption[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("categories")
    .select("id, name")
    .eq("is_active", true)
    .order("sort_order");
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({ id: String(row.id), name: String(row.name ?? "") }));
}

export async function listBrandCategoryLinks(): Promise<BrandCategoryLink[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.from("brand_categories").select("brand_id, category_id");
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    brandId: String(row.brand_id),
    categoryId: String(row.category_id),
  }));
}

export async function listProductTypes(): Promise<ProductTypeOption[]> {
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

export async function listPriceRows(options?: {
  /** Excel Import may match hidden board rows (vd. TRANG SỨC V10K). */
  includeHidden?: boolean;
}): Promise<PriceRowOption[]> {
  const supabase = await createServerSupabase();
  // P8 form: only rows currently shown on the public gold board.
  let request = supabase
    .from("gold_price_rows")
    .select("id, product, brand, purity, buy, sell")
    .order("sort_order");
  if (!options?.includeHidden) {
    request = request.eq("is_visible_on_website", true);
  }
  const { data, error } = await request;
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    id: String(row.id),
    product: String(row.product ?? ""),
    brand: String(row.brand ?? ""),
    purity: String(row.purity ?? ""),
    buyDong: Math.round(Number(row.buy) || 0),
    sellDong: Math.round(Number(row.sell) || 0),
  }));
}
