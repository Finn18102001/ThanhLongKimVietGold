"use client";

import { useMemo, useState } from "react";
import { parseGoldAgeInputStrict } from "@/shared/lib/gold-age";
import { METAL_CLASS_OPTIONS, isMetalClass } from "@/shared/lib/metal-class";
import { DongNumberInput } from "@/shared/ui/DongInput";
import type {
  BrandCategoryLink,
  BrandOption,
  CategoryOption,
  PriceRowOption,
  ProductTypeOption,
} from "../types";
import { PriceLinkControls } from "./PriceLinkControls";
import { ReceiveMetalTabs } from "./ReceiveMetalTabs";
import type { ReceiveMetalKind, SellPriceMode } from "../priceLink";

const FIELD =
  "mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)]";

export type ProcessingOrderProductPayload = {
  quantity: number;
  weightChi: number;
  costPriceDong: number;
  laborDong: number;
  newProductJson: Record<string, unknown>;
  label: string;
};

export function ProcessingFacilityOrderProductForm({
  brands,
  categories,
  priceRows,
  productTypes,
  brandCategories,
  seedName = "",
  seedWeightChi,
  onAdd,
}: {
  brands: BrandOption[];
  categories: CategoryOption[];
  priceRows: PriceRowOption[];
  productTypes: ProductTypeOption[];
  brandCategories: BrandCategoryLink[];
  seedName?: string;
  seedWeightChi?: number;
  onAdd: (payload: ProcessingOrderProductPayload) => void;
}) {
  const [orderName, setOrderName] = useState(seedName);
  const [orderBrandId, setOrderBrandId] = useState("");
  const [orderCategoryId, setOrderCategoryId] = useState("");
  const [orderProductTypeId, setOrderProductTypeId] = useState("");
  const [orderMetalClass, setOrderMetalClass] = useState("");
  const [orderPriceRowId, setOrderPriceRowId] = useState("");
  const [orderPriceNote, setOrderPriceNote] = useState("");
  const [orderSkuPrefix, setOrderSkuPrefix] = useState("GC");
  const [orderVisible, setOrderVisible] = useState(false);
  const [orderWeightChi, setOrderWeightChi] = useState(seedWeightChi ?? 1);
  const [metalKind, setMetalKind] = useState<ReceiveMetalKind>("gold");
  const [purityText, setPurityText] = useState("");
  const [spotBuyDong, setSpotBuyDong] = useState("");
  const [receiveLaborDong, setReceiveLaborDong] = useState("0");
  const [sellLaborDong, setSellLaborDong] = useState("0");
  const [invoiceShowLaborLine, setInvoiceShowLaborLine] = useState(true);
  const [costPriceDong, setCostPriceDong] = useState("");
  const [laborDong, setLaborDong] = useState(0);
  const [sellPriceDong, setSellPriceDong] = useState("");
  const [sellMode, setSellMode] = useState<SellPriceMode>("link");
  const [heso, setHeso] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [formError, setFormError] = useState<string | null>(null);

  const linkedCategories = useMemo(() => {
    const allowed = new Set(
      brandCategories.filter((link) => link.brandId === orderBrandId).map((link) => link.categoryId),
    );
    return categories.filter((category) => allowed.has(category.id));
  }, [brandCategories, categories, orderBrandId]);

  function changeOrderBrand(brandId: string) {
    setOrderBrandId(brandId);
    const stillLinked = brandCategories.some(
      (link) => link.brandId === brandId && link.categoryId === orderCategoryId,
    );
    if (!stillLinked) setOrderCategoryId("");
  }

  function handleAdd() {
    setFormError(null);
    const name = orderName.trim();
    const brandId = orderBrandId;
    const prefix = orderSkuPrefix.trim().toUpperCase();
    if (!name || !brandId) {
      setFormError("Tên sản phẩm và thương hiệu là bắt buộc.");
      return;
    }
    if (!isMetalClass(orderMetalClass.trim().toUpperCase())) {
      setFormError("Chọn loại vàng/bạc.");
      return;
    }
    if (!/^[A-Za-z0-9]{2,12}$/.test(prefix)) {
      setFormError("Mã đầu gồm 2 đến 12 ký tự chữ hoặc số.");
      return;
    }
    if (!purityText.trim()) {
      setFormError(metalKind === "silver" ? "Nhập hàm lượng bạc." : "Nhập tuổi / hàm lượng vàng.");
      return;
    }
    const purityParsed = parseGoldAgeInputStrict(purityText);
    if (!purityParsed.ok) {
      setFormError(purityParsed.error);
      return;
    }
    if (orderWeightChi <= 0 || quantity <= 0) {
      setFormError("Trọng lượng chỉ và số lượng phải > 0.");
      return;
    }
    const orderSellRaw = sellPriceDong.trim();
    const orderSellDong = orderSellRaw === "" ? null : Number(orderSellRaw);
    const orderHasPriceLink = Boolean(orderPriceRowId?.trim());
    if (metalKind === "silver") {
      if (orderSellDong == null || !Number.isInteger(orderSellDong) || orderSellDong <= 0) {
        setFormError("Bạc cần giá bán / chiếc > 0.");
        return;
      }
    } else if (!orderHasPriceLink) {
      if (orderSellDong == null || !Number.isInteger(orderSellDong) || orderSellDong <= 0) {
        setFormError("Vàng không link bảng giá cần giá bán gợi ý > 0.");
        return;
      }
    }

    const newProductJson: Record<string, unknown> = {
      name,
      brand_id: brandId,
      category_id: orderCategoryId || null,
      product_type_id: orderProductTypeId || null,
      metal_class: orderMetalClass.trim().toUpperCase(),
      price_row_id: orderPriceRowId || null,
      price_note: orderPriceNote.trim(),
      sku_prefix: prefix,
      visible: orderVisible,
      weight_chi: orderWeightChi,
      gold_age: purityText.trim(),
    };
    if (orderSellDong != null) {
      newProductJson.sell_price_dong = orderSellDong;
    }

    const cost = Number(costPriceDong);
    if (!Number.isInteger(cost) || cost < 0) {
      setFormError("Giá vốn phải là số nguyên VND không âm.");
      return;
    }

    onAdd({
      quantity,
      weightChi: orderWeightChi,
      costPriceDong: cost,
      laborDong: laborDong,
      newProductJson,
      label: name,
    });
    setOrderName("");
    setQuantity(1);
  }

  return (
    <div className="space-y-3">
      <p className="text-[12px] font-semibold">Tạo sản phẩm Order</p>
      <ReceiveMetalTabs
        value={metalKind}
        onChange={(next) => {
          setMetalKind(next);
          setOrderPriceRowId("");
          setSpotBuyDong("");
          setReceiveLaborDong("0");
          setSellLaborDong("0");
          setSellPriceDong("");
          setHeso("");
          setSellMode("link");
          if (next === "silver") setPurityText("");
        }}
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 max-w-xl">
        <label className="text-sm sm:col-span-2">
          Tên sản phẩm
          <input value={orderName} onChange={(e) => setOrderName(e.target.value)} className={FIELD} />
        </label>
        <label className="text-sm">
          Thương hiệu
          <select
            required
            value={orderBrandId}
            onChange={(e) => changeOrderBrand(e.target.value)}
            className={FIELD}
          >
            <option value="">Chọn thương hiệu</option>
            {brands.map((brand) => (
              <option key={brand.id} value={brand.id}>
                {brand.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Danh mục
          <select
            value={orderCategoryId}
            onChange={(e) => setOrderCategoryId(e.target.value)}
            className={FIELD}
          >
            <option value="">Không chọn</option>
            {linkedCategories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Loại vàng/bạc
          <select
            required
            value={orderMetalClass}
            onChange={(e) => setOrderMetalClass(e.target.value)}
            className={FIELD}
          >
            <option value="">Chọn loại</option>
            {METAL_CLASS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Loại sản phẩm
          <select
            value={orderProductTypeId}
            onChange={(e) => setOrderProductTypeId(e.target.value)}
            className={FIELD}
          >
            <option value="">Chưa phân loại</option>
            {productTypes.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm sm:col-span-2">
          Định lượng (chỉ)
          <input
            type="number"
            min={0}
            step="0.0001"
            value={orderWeightChi}
            onChange={(e) => setOrderWeightChi(Number(e.target.value))}
            className={FIELD}
          />
        </label>
        <PriceLinkControls
          metalKind={metalKind}
          priceRows={priceRows}
          priceRowId={orderPriceRowId}
          onPriceRowIdChange={setOrderPriceRowId}
          weightChi={orderWeightChi}
          purityText={purityText}
          onPurityTextChange={setPurityText}
          spotBuyDong={spotBuyDong}
          onSpotBuyDongChange={setSpotBuyDong}
          receiveLaborDong={receiveLaborDong}
          onReceiveLaborDongChange={setReceiveLaborDong}
          sellLaborDong={sellLaborDong}
          onSellLaborDongChange={setSellLaborDong}
          invoiceShowLaborLine={invoiceShowLaborLine}
          onInvoiceShowLaborLineChange={setInvoiceShowLaborLine}
          costPriceDong={costPriceDong}
          onCostPriceDongChange={setCostPriceDong}
          sellPriceDong={sellPriceDong}
          onSellPriceDongChange={setSellPriceDong}
          sellMode={sellMode}
          onSellModeChange={setSellMode}
          heso={heso}
          onHesoChange={setHeso}
        />
        <label className="text-sm">
          Công nhập (phiếu)
          <DongNumberInput
            className={FIELD}
            value={laborDong}
            onValueChange={(v) => setLaborDong(v ?? 0)}
            emptyAsNull={false}
          />
        </label>
        <label className="text-sm">
          Số lượng
          <input
            type="number"
            min={1}
            value={quantity}
            onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
            className={FIELD}
          />
        </label>
        <label className="text-sm">
          Mã đầu
          <input
            value={orderSkuPrefix}
            onChange={(e) => setOrderSkuPrefix(e.target.value)}
            className={FIELD}
          />
        </label>
      </div>
      {formError ? <p className="text-[12px] text-[var(--tlkv-red)]">{formError}</p> : null}
      <button
        type="button"
        onClick={handleAdd}
        className="h-9 rounded-lg bg-[var(--tlkv-bg)] px-4 text-[13px] font-medium active:scale-[0.98]"
      >
        Thêm dòng SP mới
      </button>
    </div>
  );
}