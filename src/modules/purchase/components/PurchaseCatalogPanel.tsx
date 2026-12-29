"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Barcode, MagnifyingGlass } from "@phosphor-icons/react";
import {
  isGoldCatalogItem,
  prioritizeGoldFirst,
  prioritizeGoldGroupLabels,
} from "@/shared/lib/catalog-priority";
import { METAL_CLASS_OPTIONS } from "@/shared/lib/metal-class";
import { formatDong } from "@/shared/lib/money";
import { useMspSkuIdSearch } from "@/modules/label-print/use-msp-sku-search";
import {
  MARKET_GOLD_CLASSES,
  MARKET_GOLD_CLASS_LABEL,
  MARKET_GOLD_GROUP,
  type MarketGoldClass,
  type MarketGoldClassPrices,
  type PosProductTypeOption,
} from "@/modules/pos/types";
import {
  CATALOG_FILTER_BUTTON,
  CATALOG_FILTER_INPUT,
  CATALOG_FILTER_LABEL,
  CATALOG_FILTER_SELECT,
  CATALOG_FILTER_SHELL,
  resolveCatalogCardTone,
} from "@/shared/lib/catalog-card-tone";
import type { PurchaseCatalogItem } from "../types";
import { PurchaseCatalogCard } from "./PurchaseCatalogCard";
import {
  JEWELRY_BUY_CLASSES,
  JEWELRY_BUY_CLASS_LABEL,
  type JewelryBuyCardPrices,
  type JewelryBuyClass,
} from "../jewelry-buy-price";
import {
  catalogItemMatchesBuyTab,
  PURCHASE_BUY_TAB_LABEL,
  PURCHASE_BUY_TABS,
  PURCHASE_MARKET_GOLD_CLASSES,
  type PurchaseBuyTab,
} from "../purchase-buy-tabs";

const PAGE_SIZE = 12;

export function PurchaseCatalogPanel({
  catalog,
  catalogLoading = false,
  catalogLoadError = null,
  productTypes = [],
  marketPrices = {},
  onPickCatalog,
  onOpenMarket,
  onLabelCodeSubmit,
  onRequestHydrateSkuIds,
  hideMarket = false,
  requireInStock = false,
  title = "Sản phẩm đang bán",
  buyTabs = false,
  jewelryPrices = {},
  onOpenJewelry,
}: {
  catalog: PurchaseCatalogItem[];
  catalogLoading?: boolean;
  catalogLoadError?: string | null;
  productTypes?: PosProductTypeOption[];
  marketPrices?: MarketGoldClassPrices;
  onPickCatalog: (item: PurchaseCatalogItem) => void;
  onOpenMarket: (marketClass: MarketGoldClass) => void;
  /** Enter trên ô tìm / sau khi focus quét — parent resolve MSP/barcode → add giỏ. */
  onLabelCodeSubmit?: (code: string) => void;
  /** Progressive A′: parent hydrates SKUs missing from page-1 (MSP search). */
  onRequestHydrateSkuIds?: (skuIds: string[]) => void;
  /** P14 Đổi: ẩn vàng/bạc thị trường. */
  hideMarket?: boolean;
  /** P14 phía bán: chỉ card còn tồn. */
  requireInStock?: boolean;
  title?: string;
  /** P30: 4 tab chỉ trên Mua vào. Mua đổi giữ lưới cũ. */
  buyTabs?: boolean;
  jewelryPrices?: JewelryBuyCardPrices;
  onOpenJewelry?: (jewelryClass: JewelryBuyClass) => void;
}) {
  const searchRef = useRef<HTMLInputElement>(null);
  const catalogRef = useRef(catalog);
  catalogRef.current = catalog;
  const [group, setGroup] = useState("Tất cả");
  const [brandName, setBrandName] = useState("all");
  const [categoryName, setCategoryName] = useState("all");
  const [productTypeId, setProductTypeId] = useState("all");
  const [metalClass, setMetalClass] = useState("all");
  const [query, setQuery] = useState("");
  const mspSkuIds = useMspSkuIdSearch(query, 300);
  const [pageIndex, setPageIndex] = useState(0);
  const [buyTab, setBuyTab] = useState<PurchaseBuyTab>("GOLD_INVESTMENT");

  useEffect(() => {
    if (!onRequestHydrateSkuIds || mspSkuIds.length === 0) return;
    const missing = mspSkuIds.filter(
      (id) => !catalogRef.current.some((row) => row.skuId === id),
    );
    if (missing.length === 0) return;
    onRequestHydrateSkuIds(missing);
  }, [mspSkuIds, onRequestHydrateSkuIds]);

  const brandOptions = useMemo(() => {
    const names = Array.from(
      new Set(catalog.map((item) => item.brandName?.trim()).filter(Boolean) as string[]),
    ).sort((a, b) => a.localeCompare(b, "vi"));
    return names;
  }, [catalog]);

  const scopedCatalog = useMemo(() => {
    return catalog.filter((item) => {
      if (hideMarket) {
        const groupName = (item.browseGroup || "").trim();
        const cat = (item.category || "").toLowerCase();
        if (groupName === MARKET_GOLD_GROUP) return false;
        if (cat.includes("thị trường") || cat.includes("thi truong")) return false;
      }
      if (requireInStock && item.quantity < 1) return false;
      if (buyTabs && !catalogItemMatchesBuyTab(item, buyTab)) return false;
      return true;
    });
  }, [buyTab, buyTabs, catalog, hideMarket, requireInStock]);

  const brandScopedCatalog = useMemo(() => {
    return scopedCatalog.filter((item) => {
      if (brandName === "all") return true;
      if (brandName === "none") return !item.brandName;
      return (item.brandName || "").trim() === brandName;
    });
  }, [brandName, scopedCatalog]);

  const categoryOptions = useMemo(() => {
    return Array.from(
      new Set(
        brandScopedCatalog
          .map((item) => item.category?.trim())
          .filter((name): name is string => Boolean(name)),
      ),
    ).sort((a, b) => a.localeCompare(b, "vi"));
  }, [brandScopedCatalog]);

  const productTypeOptions = useMemo(() => {
    const ids = new Set(
      brandScopedCatalog
        .map((item) => item.productTypeId)
        .filter((id): id is string => Boolean(id)),
    );
    const hasNone = brandScopedCatalog.some((item) => !item.productTypeId);
    return {
      types: productTypes.filter((type) => ids.has(type.id)),
      hasNone,
    };
  }, [brandScopedCatalog, productTypes]);

  const groups = useMemo(() => {
    const unique = Array.from(
      new Set([
        ...(!hideMarket && !buyTabs && (brandName === "all" || brandName === MARKET_GOLD_GROUP)
          ? [MARKET_GOLD_GROUP]
          : []),
        ...brandScopedCatalog.map((item) => item.browseGroup),
      ]),
    ).filter((name) => !hideMarket || name !== MARKET_GOLD_GROUP);
    return prioritizeGoldGroupLabels(["Tất cả", ...unique]);
  }, [brandName, brandScopedCatalog, buyTabs, hideMarket]);

  const marketCardClasses = buyTabs
    ? buyTab === "MARKET_GOLD"
      ? [...PURCHASE_MARKET_GOLD_CLASSES]
      : buyTab === "SILVER"
        ? (["SILVER"] as MarketGoldClass[])
        : []
    : [...MARKET_GOLD_CLASSES];

  const showMarketCards =
    !hideMarket &&
    marketCardClasses.length > 0 &&
    (buyTabs ||
      ((group === "Tất cả" || group === MARKET_GOLD_GROUP) &&
        (brandName === "all" || brandName === MARKET_GOLD_GROUP) &&
        categoryName === "all" &&
        productTypeId === "all" &&
        metalClass === "all")) &&
    (!query.trim() ||
      MARKET_GOLD_GROUP.toLowerCase().includes(query.trim().toLowerCase()) ||
      "bạc thị trường".includes(query.trim().toLowerCase()) ||
      buyTabs);

  const showJewelryCards = buyTabs && buyTab === "GOLD_JEWELRY" && Boolean(onOpenJewelry);

  useEffect(() => {
    if (categoryName !== "all" && !categoryOptions.includes(categoryName)) {
      setCategoryName("all");
    }
  }, [categoryName, categoryOptions]);

  useEffect(() => {
    if (productTypeId === "all") return;
    if (productTypeId === "none") {
      if (!productTypeOptions.hasNone) setProductTypeId("all");
      return;
    }
    if (!productTypeOptions.types.some((type) => type.id === productTypeId)) {
      setProductTypeId("all");
    }
  }, [productTypeId, productTypeOptions]);

  useEffect(() => {
    if (group !== "Tất cả" && !groups.includes(group)) {
      setGroup("Tất cả");
    }
  }, [group, groups]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const mspSet = new Set(mspSkuIds);
    // MSP hit: show from scoped catalog, ignore brand/category/type/group filters.
    const mspHits = q.length >= 2 ? scopedCatalog.filter((item) => mspSet.has(item.skuId)) : [];
    const rows = brandScopedCatalog.filter((item) => {
      if (q.length >= 2 && mspSet.has(item.skuId)) return false;
      const matchesCategory =
        categoryName === "all" || (item.category || "").trim() === categoryName;
      const matchesType =
        productTypeId === "all" ||
        (productTypeId === "none" ? !item.productTypeId : item.productTypeId === productTypeId);
      const matchesMetal =
        metalClass === "all" ||
        (metalClass === "none" ? !item.metalClass : item.metalClass === metalClass);
      const matchesGroup = group === "Tất cả" || item.browseGroup === group;
      const matchesQuery =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.brandName || "").toLowerCase().includes(q);
      return matchesCategory && matchesType && matchesMetal && matchesGroup && matchesQuery;
    });
    const seen = new Set(mspHits.map((item) => item.skuId));
    const merged = [...mspHits, ...rows.filter((item) => !seen.has(item.skuId))];
    return prioritizeGoldFirst(merged, isGoldCatalogItem);
  }, [
    brandScopedCatalog,
    scopedCatalog,
    categoryName,
    group,
    metalClass,
    mspSkuIds,
    productTypeId,
    query,
  ]);

  useEffect(() => {
    setPageIndex(0);
  }, [brandName, buyTab, categoryName, group, metalClass, productTypeId, query]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(pageIndex, pageCount - 1);
  const pageItems = filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  return (
    <section className="flex min-h-0 flex-col rounded-[12px] bg-white p-4 shadow-[var(--tlkv-shadow)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold">{title}</h2>
      </div>

      {buyTabs ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {PURCHASE_BUY_TABS.map((tab) => {
            const active = tab === buyTab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setBuyTab(tab);
                  setPageIndex(0);
                }}
                className={`h-9 rounded-full border px-3 text-[13px] font-semibold ${
                  active
                    ? "border-[var(--tlkv-red)] bg-[var(--tlkv-red)] text-white"
                    : "border-[var(--tlkv-line)] bg-white text-[var(--tlkv-text)] hover:bg-[var(--tlkv-red-soft)]"
                }`}
              >
                {PURCHASE_BUY_TAB_LABEL[tab]}
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="relative min-w-[220px] flex-1">
          <MagnifyingGlass
            size={16}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--tlkv-muted)]"
          />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPageIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              onLabelCodeSubmit?.(query.trim());
            }}
            placeholder="Tìm MSP / barcode / mã hàng rồi Enter — hoặc quét tem"
            className={CATALOG_FILTER_INPUT}
          />
        </label>
        <button type="button" onClick={() => searchRef.current?.focus()} className={CATALOG_FILTER_BUTTON}>
          <Barcode size={16} />
          Quét mã vạch
        </button>
        <label className={CATALOG_FILTER_SHELL}>
          <span className={CATALOG_FILTER_LABEL}>Loại vàng/bạc</span>
          <select
            value={metalClass}
            onChange={(e) => setMetalClass(e.target.value)}
            className={CATALOG_FILTER_SELECT}
          >
            <option value="all">Tất cả loại</option>
            {METAL_CLASS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
            <option value="none">Chưa phân loại</option>
          </select>
        </label>
        <label className={CATALOG_FILTER_SHELL}>
          <span className={CATALOG_FILTER_LABEL}>Thương hiệu</span>
          <select
            value={brandName}
            onChange={(e) => {
              setBrandName(e.target.value);
              setCategoryName("all");
              setProductTypeId("all");
              setGroup("Tất cả");
            }}
            className={CATALOG_FILTER_SELECT}
          >
            <option value="all">Tất cả thương hiệu</option>
            {brandOptions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
            <option value="none">Không thương hiệu</option>
          </select>
        </label>
        <label className={CATALOG_FILTER_SHELL}>
          <span className={CATALOG_FILTER_LABEL}>Danh mục</span>
          <select
            value={categoryName}
            onChange={(e) => setCategoryName(e.target.value)}
            className={CATALOG_FILTER_SELECT}
          >
            <option value="all">Tất cả danh mục</option>
            {categoryOptions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className={CATALOG_FILTER_SHELL}>
          <span className={CATALOG_FILTER_LABEL}>Loại sản phẩm</span>
          <select
            value={productTypeId}
            onChange={(e) => setProductTypeId(e.target.value)}
            className={CATALOG_FILTER_SELECT}
          >
            <option value="all">Tất cả loại</option>
            {productTypeOptions.types.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
            {productTypeOptions.hasNone ? <option value="none">Chưa phân loại</option> : null}
          </select>
        </label>
      </div>

      <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
        {groups.map((item) => {
          const active = item === group;
          return (
            <button
              key={item}
              type="button"
              onClick={() => setGroup(item)}
              className={`h-9 shrink-0 rounded-full border px-3 text-[13px] font-semibold ${
                active
                  ? "border-[var(--tlkv-red)] bg-[var(--tlkv-red)] text-white"
                  : "border-[var(--tlkv-line)] bg-white text-[var(--tlkv-text)] shadow-[var(--tlkv-shadow)] hover:bg-[var(--tlkv-red-soft)]"
              }`}
            >
              {item}
            </button>
          );
        })}
      </div>

      <div className="mt-4 grid min-h-0 flex-1 grid-cols-2 gap-3 overflow-y-auto md:grid-cols-3 xl:grid-cols-4">
        {showMarketCards && safePage === 0
          ? marketCardClasses.map((cls) => {
              const buy = marketPrices[cls]?.buyDong ?? 0;
              const marketTone = resolveCatalogCardTone({
                isMarketGold: true,
                category: MARKET_GOLD_GROUP,
                browseGroup: MARKET_GOLD_GROUP,
                badgeFallback: "Thị trường",
              });
              return (
                <button
                  key={`market-${cls}`}
                  type="button"
                  onClick={() => onOpenMarket(cls)}
                  className={`rounded-[12px] border p-3 text-left transition-transform hover:-translate-y-0.5 ${marketTone.cardClass}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-mono text-[11px] font-semibold tracking-wide text-[var(--tlkv-muted)]">
                      {MARKET_GOLD_GROUP}
                    </p>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${marketTone.badgeClass}`}
                    >
                      {marketTone.badgeLabel}
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 min-h-[40px] text-[13.5px] font-semibold text-[var(--tlkv-text)]">
                    {MARKET_GOLD_CLASS_LABEL[cls]}
                  </p>
                  <p className="mt-1 text-[12px] text-[var(--tlkv-muted)]">Nhập tuổi vàng, KL thật</p>
                  <p className="mt-2 text-[14px] font-bold text-[var(--tlkv-red)]">
                    {buy > 0 ? `${formatDong(buy)}/chỉ` : "Chưa có giá"}
                  </p>
                </button>
              );
            })
          : null}
        {showJewelryCards && safePage === 0
          ? JEWELRY_BUY_CLASSES.map((cls) => {
              const buy = jewelryPrices[cls]?.buyDong ?? 0;
              const jewelryTone = resolveCatalogCardTone({
                category: "Vàng trang sức",
                browseGroup: "Vàng trang sức",
                badgeFallback: "Trang sức",
              });
              return (
                <button
                  key={`jewelry-${cls}`}
                  type="button"
                  onClick={() => onOpenJewelry?.(cls)}
                  className={`rounded-[12px] border p-3 text-left transition-transform hover:-translate-y-0.5 ${jewelryTone.cardClass}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-mono text-[11px] font-semibold tracking-wide text-[var(--tlkv-muted)]">
                      Trang sức
                    </p>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${jewelryTone.badgeClass}`}
                    >
                      {jewelryTone.badgeLabel}
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 min-h-[40px] text-[13.5px] font-semibold text-[var(--tlkv-text)]">
                    {JEWELRY_BUY_CLASS_LABEL[cls]}
                  </p>
                  <p className="mt-1 text-[12px] text-[var(--tlkv-muted)]">Nhập tuổi vàng, KL thật</p>
                  <p className="mt-2 text-[14px] font-bold text-[var(--tlkv-red)]">
                    {buy > 0 ? `${formatDong(buy)}/chỉ` : "Chưa có giá"}
                  </p>
                </button>
              );
            })
          : null}
        {catalogLoading && catalog.length === 0
          ? Array.from({ length: PAGE_SIZE }, (_, i) => (
              <div
                key={`purchase-skel-${i}`}
                className="h-[168px] animate-pulse rounded-[12px] bg-[var(--tlkv-bg)]"
                aria-hidden
              />
            ))
          : null}
        {catalogLoadError && catalog.length === 0 ? (
          <p className="col-span-full py-10 text-center text-[13px] text-[var(--tlkv-red)]">
            {catalogLoadError}
          </p>
        ) : null}
        {!catalogLoading && !catalogLoadError && pageItems.length === 0 && !showMarketCards && !showJewelryCards ? (
          <p className="col-span-full py-10 text-center text-[13px] text-[var(--tlkv-muted)]">
            Không có sản phẩm phù hợp.
          </p>
        ) : (
          pageItems.map((item) => (
            <PurchaseCatalogCard key={item.skuId} item={item} onPick={onPickCatalog} />
          ))
        )}
      </div>

      {pageCount > 1 ? (
        <div className="mt-3 flex items-center justify-center gap-2">
          <button
            type="button"
            disabled={safePage <= 0}
            onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
            className="h-8 rounded-lg border border-[var(--tlkv-line)] px-3 text-[12px] disabled:opacity-40"
          >
            Trước
          </button>
          <span className="text-[12px] text-[var(--tlkv-muted)]">
            {safePage + 1} / {pageCount}
          </span>
          <button
            type="button"
            disabled={safePage >= pageCount - 1}
            onClick={() => setPageIndex((p) => Math.min(pageCount - 1, p + 1))}
            className="h-8 rounded-lg border border-[var(--tlkv-line)] px-3 text-[12px] disabled:opacity-40"
          >
            Sau
          </button>
        </div>
      ) : null}
    </section>
  );
}
