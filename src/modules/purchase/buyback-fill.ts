import type { MarketGoldClass } from "@/modules/pos/types";
import { normalizeBoardPurityHint } from "@/shared/lib/gold-age";
import type { JewelryBuyCardPrices, JewelryBuyClass } from "./jewelry-buy-price";
import { jewelryBuyCanonicalAge, jewelryBuyUnitPriceDong } from "./jewelry-buy-price";
import {
  marketGoldCanonicalAge,
  marketGoldUnitPriceDong,
} from "./market-gold-price";
import type { BuyLine, CatalogBuyLine, JewelryBuyLine, MarketBuyLine, PurchaseCatalogItem } from "./types";
import type { MarketGoldClassPrices } from "@/modules/pos/types";

export type BuybackInvoiceLine = {
  skuId: string;
  sku: string;
  name: string;
  quantity: number;
  weightChi: number;
  isMarketGold: boolean;
  jewelryBuyClass: string | null;
  marketClass: string | null;
  metalClass: string | null;
  goldAge: string | null;
  goldType: string | null;
  allowDirectBuy: boolean;
  stoneWeightChi: number;
  stoneQuantity: number;
  stoneUnitPriceDong: number;
  totalPriceDong: number;
};

function splitInvoiceLineDong(totalDong: number, parts: number): number[] {
  if (parts <= 0) return [];
  if (!Number.isFinite(totalDong) || totalDong <= 0) return Array.from({ length: parts }, () => 0);
  const base = Math.floor(totalDong / parts);
  const out = Array.from({ length: parts }, () => base);
  out[parts - 1] += totalDong - base * parts;
  return out;
}

const MARKET_CLASSES = new Set<MarketGoldClass>(["9999", "999", "99", "9", "SILVER"]);

function asMarketClass(value: string | null): MarketGoldClass | null {
  if (!value) return null;
  return MARKET_CLASSES.has(value as MarketGoldClass) ? (value as MarketGoldClass) : null;
}

function asJewelryClass(value: string | null): JewelryBuyClass | null {
  return value === "9999" || value === "999" ? value : null;
}

function catalogBuyPrice(item: PurchaseCatalogItem): number {
  const weight = item.weightChi > 0 ? item.weightChi : 1;
  if (item.suggestedBuyDongPerChi > 0) return item.suggestedBuyDongPerChi;
  if (item.suggestedBuyDongPerPiece > 0) return Math.round(item.suggestedBuyDongPerPiece / weight);
  return 0;
}

export function buyLinesFromInvoice(input: {
  lines: BuybackInvoiceLine[];
  catalog: PurchaseCatalogItem[];
  marketPrices: MarketGoldClassPrices;
  jewelryPrices: JewelryBuyCardPrices;
}): { ok: true; lines: BuyLine[] } | { ok: false; reason: string } {
  if (input.lines.length === 0) {
    return { ok: false, reason: "Hóa đơn không có sản phẩm." };
  }
  const bySku = new Map(input.catalog.map((item) => [item.skuId, item]));
  const out: BuyLine[] = [];

  for (const line of input.lines) {
    if (!line.skuId || line.quantity <= 0 || !(line.weightChi > 0)) {
      return { ok: false, reason: `Hóa đơn thiếu sản phẩm hoặc số lượng: ${line.name || line.sku}.` };
    }
    const catalog = bySku.get(line.skuId);
    const jewelryClass = asJewelryClass(line.jewelryBuyClass);
    const marketClass = asMarketClass(line.marketClass);

    if (line.isMarketGold) {
      const goldAge =
        (line.goldAge && line.goldAge.trim()) ||
        (marketClass ? marketGoldCanonicalAge(marketClass) : "");
      const cardBuy = marketClass ? input.marketPrices[marketClass]?.buyDong ?? 0 : 0;
      const unit =
        marketClass && cardBuy > 0
          ? marketGoldUnitPriceDong(cardBuy, goldAge, marketClass)
          : catalog
            ? catalogBuyPrice(catalog)
            : 0;
      if (!unit || unit <= 0) {
        return { ok: false, reason: `Chưa có giá mua cho ${line.name}.` };
      }
      const marketLine: MarketBuyLine = {
        kind: "market",
        isMarketGold: true,
        localId: crypto.randomUUID(),
        sourceSkuId: line.skuId,
        productName: line.name,
        goldType: line.goldType || "Vàng thị trường",
        goldAge,
        quantity: line.quantity,
        weightChi: line.weightChi,
        unitPriceDong: unit,
        referencePriceDongPerChi: 0,
        priceRowId: marketClass ? input.marketPrices[marketClass]?.priceRowId ?? null : null,
        marketClass,
        stoneWeightChi: line.stoneWeightChi,
        stoneQuantity: line.stoneQuantity,
        stoneUnitPriceDong: line.stoneUnitPriceDong,
        invoiceLineDong: line.totalPriceDong > 0 ? line.totalPriceDong : undefined,
      };
      out.push(marketLine);
      continue;
    }

    if (catalog) {
      const buyPrice = catalogBuyPrice(catalog);
      if (buyPrice <= 0) {
        return { ok: false, reason: `Chưa có giá mua cho ${line.name}.` };
      }
      const catalogLine: CatalogBuyLine = {
        kind: "catalog",
        isMarketGold: false,
        localId: crypto.randomUUID(),
        skuId: line.skuId,
        sku: catalog.sku || line.sku,
        productName: catalog.name || line.name,
        goldType: catalog.goldTypeHint || catalog.browseGroup || line.goldType || "Catalog",
        goldAge: normalizeBoardPurityHint(catalog.goldAgeHint || line.goldAge) || line.goldAge || "",
        quantity: line.quantity,
        weightChi: line.weightChi,
        unitPriceDong: buyPrice,
        referencePriceDongPerChi: buyPrice,
        priceRowId: catalog.priceRowId,
        imageUrl: catalog.imageUrl,
        allowDirectBuy: Boolean(catalog.allowDirectBuy || line.allowDirectBuy),
        brandName: catalog.brandName,
        metalClass: catalog.metalClass ?? line.metalClass,
        measuredWeightChi: catalog.measuredWeightChi,
        stoneWeightChi: line.stoneWeightChi,
        stoneQuantity: line.stoneQuantity,
        stoneUnitPriceDong: line.stoneUnitPriceDong,
        invoiceLineDong: line.totalPriceDong > 0 ? line.totalPriceDong : undefined,
      };
      out.push(catalogLine);
      continue;
    }

    if (jewelryClass) {
      const card = input.jewelryPrices[jewelryClass];
      const goldAge = (line.goldAge && line.goldAge.trim()) || jewelryBuyCanonicalAge(jewelryClass);
      const unit = card ? jewelryBuyUnitPriceDong(card.buyDong, goldAge, jewelryClass) : null;
      if (!unit || unit <= 0) {
        return { ok: false, reason: `Chưa có giá mua cho ${line.name}.` };
      }
      const invoiceShares = splitInvoiceLineDong(line.totalPriceDong, line.quantity);
      for (let i = 0; i < line.quantity; i += 1) {
        const jewelryLine: JewelryBuyLine = {
          kind: "jewelry",
          isMarketGold: false,
          jewelryBuyClass: jewelryClass,
          localId: crypto.randomUUID(),
          sourceSkuId: line.skuId,
          productName: line.name,
          goldType: "Vàng trang sức",
          goldAge,
          quantity: 1,
          weightChi: line.weightChi,
          unitPriceDong: unit,
          referencePriceDongPerChi: card?.buyDong ?? unit,
          priceRowId: card?.priceRowId ?? null,
          stoneWeightChi: line.stoneWeightChi,
          stoneQuantity: line.stoneQuantity,
          stoneUnitPriceDong: line.stoneUnitPriceDong,
          invoiceLineDong: invoiceShares[i] > 0 ? invoiceShares[i] : undefined,
        };
        out.push(jewelryLine);
      }
      continue;
    }

    return { ok: false, reason: `Không điền được sản phẩm ${line.name || line.sku} từ hóa đơn.` };
  }

  return { ok: true, lines: out };
}
