export type StockRow = {
  skuId: string;
  sku: string;
  name: string;
  quantity: number;
  weightChi: number;
  /** `products.weight` đã nhập; null = không nhập KL. Bạc: chỉ/chiếc. */
  measuredWeightChi?: number | null; // Cursor - silver-chi-by-weight - 18/12/2026
  unitPriceDong: number | null;
  lastCostDong: number | null;
  imageUrl: string | null;
  category: string;
  brandId: string | null;
  brandName: string | null;
  /** Loại sản phẩm (`products.product_type_id`); null khi chưa phân loại. */
  productTypeId: string | null;
  /** Loại vàng/bạc (`products.metal_class`); null = chưa biết. */
  metalClass: string | null;
  /** Hàm lượng as recorded (only loaded with `withPurity`). */
  purity?: string | null;
  /** `pos_inventory_stock.updated_at` when present — display only. */
  stockUpdatedAt?: string | null;
  /** From `pos_skus.is_market_gold` — Kho may group gold MG for display only. */
  isMarketGold?: boolean;
  /** From `pos_skus.market_purity_class` when set (`9999`/`999`/`99`/`9`/`SILVER`). */
  marketPurityClass?: string | null;
  /** From `pos_skus.jewelry_buy_class` — Kho gộp hiển thị card trang sức. */
  jewelryBuyClass?: "9999" | "999" | null;
};

export type ProductTypeOption = { id: string; name: string };

/** One row of `brand_categories`: the category may be used with that brand. */
export type BrandCategoryLink = { brandId: string; categoryId: string };

export type LedgerRow = {
  id: string;
  sku: string;
  name: string;
  type: string;
  quantity: number;
  beforeQuantity: number;
  afterQuantity: number;
  reason: string;
  createdAt: string;
  actorEmail: string;
  referenceType: string;
  referenceId: string;
  costPriceDong: number | null;
  brandName: string | null;
  /** Khách (SALE/CUSTOMER_BUY) hoặc NCC (PURCHASE). */
  customerName: string | null;
  customerPhone: string | null;
  customerCitizenId: string | null;
  /** Hàm lượng hiện tại của SKU (RPC `purity`). */
  purity?: string | null;
};

export type CategoryOption = {
  id: string;
  name: string;
};

export type PriceRowOption = {
  id: string;
  product: string;
  brand: string;
  purity: string;
  /** Integer VND from gold_price_rows.buy (receive/purchase context). */
  buyDong: number;
  /** Integer VND from gold_price_rows.sell (sell / link preview). */
  sellDong: number;
};

export type BrandOption = {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
};

/** Sentinel for "no brand" filter. Must match pos_list_ledger. */
export const NO_BRAND_ID = "00000000-0000-0000-0000-000000000000";

export type LedgerListPage = {
  items: LedgerRow[];
  total: number;
  limit: number;
  offset: number;
};

export type StockStatus = "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";

/** Display-only threshold. Not a stored reorder policy. */
export const LOW_STOCK_DISPLAY_QTY = 2;

export function stockStatus(quantity: number): StockStatus {
  if (quantity <= 0) return "OUT_OF_STOCK";
  if (quantity <= LOW_STOCK_DISPLAY_QTY) return "LOW_STOCK";
  return "IN_STOCK";
}

export type StockFilter = "ALL" | StockStatus;
