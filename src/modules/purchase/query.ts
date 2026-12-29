"use server";

import {
  listMarketGoldClassPrices,
  listPosCatalogWithPricing,
  listPosCatalogWithPricingBySkuIds,
  listPosCatalogWithPricingFirstPage,
  listPosProductTypes,
  type PosCatalogPricingItem,
} from "@/modules/pos/query";
import type { MarketGoldClassPrices, PosProductTypeOption } from "@/modules/pos/types";
import { isSilverDisplayMetal } from "@/shared/lib/weight-display"; // Cursor - silver-no-hl - 18/12/2026
import {
  listJewelryBuyCardPrices as listJewelryBuyCardPricesAction,
  listMarketGoldRefs as listMarketGoldRefsAction,
} from "./actions";
import type { JewelryBuyCardPrices } from "./jewelry-buy-price";
import type { MarketGoldRef, PurchaseCatalogItem } from "./types";

/** Cross-module: POS contract for the display price of the 4 market group cards. */
export async function listPurchaseMarketPrices(): Promise<MarketGoldClassPrices> {
  return listMarketGoldClassPrices();
}

/** Cross-module: POS contract for Loại sản phẩm filter options. */
export async function listPurchaseProductTypes(): Promise<PosProductTypeOption[]> {
  return listPosProductTypes();
}

/** RSC initial load: market gold reference prices (optional hints only). */
export async function listMarketGoldRefs(): Promise<MarketGoldRef[]> {
  return listMarketGoldRefsAction();
}

export async function listPurchaseJewelryPrices(): Promise<JewelryBuyCardPrices> {
  const result = await listJewelryBuyCardPricesAction();
  if (!result.ok) return {};
  return result.data;
}

function mapPricingToPurchaseItem(item: PosCatalogPricingItem): PurchaseCatalogItem {
  return {
    skuId: item.skuId,
    sku: item.sku,
    msp: item.msp ?? "",
    name: item.name,
    quantity: item.quantity,
    unitPriceDong: item.unitPriceDong,
    imageUrl: item.imageUrl,
    browseGroup: item.browseGroup,
    category: item.category,
    brandName: item.brandName,
    productTypeId: item.productTypeId ?? null,
    metalClass: item.metalClass ?? null,
    weightChi: item.weightChi,
    measuredWeightChi: item.measuredWeightChi, // Cursor - silver-chi-by-weight - 18/12/2026
    referenceSellDongPerChi: item.referenceSellDongPerChi,
    suggestedBuyDongPerChi: item.suggestedBuyDongPerChi,
    suggestedBuyDongPerPiece: item.suggestedBuyDongPerPiece ?? 0,
    priceRowId: item.priceRowId,
    goldTypeHint: item.goldTypeHint,
    goldAgeHint: isSilverDisplayMetal({ metalClass: item.metalClass }) ? null : item.goldAgeHint, // Cursor - silver-no-hl - 18/12/2026
    allowDirectBuy: item.allowDirectBuy,
  };
}

/**
 * Cross-module: use the POS module's published enriched catalog contract.
 * Metadata and stock are fetched in parallel without a second pos_skus round trip.
 * Full catalog for QV (no custody filter) — thiếu vàng chỉ chặn bán, không chặn mua khách.
 */
export async function listPurchaseCatalog(): Promise<PurchaseCatalogItem[]> {
  const catalog = await listPosCatalogWithPricing();
  return catalog.map(mapPricingToPurchaseItem);
}

export async function listPurchaseCatalogFirstPage(): Promise<PurchaseCatalogItem[]> {
  const catalog = await listPosCatalogWithPricingFirstPage();
  return catalog.map(mapPricingToPurchaseItem);
}

export async function listPurchaseCatalogBySkuIds(
  skuIds: string[],
): Promise<PurchaseCatalogItem[]> {
  const catalog = await listPosCatalogWithPricingBySkuIds(skuIds);
  return catalog.map(mapPricingToPurchaseItem);
}
