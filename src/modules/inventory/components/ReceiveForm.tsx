"use client";

import { useEffect, useMemo, useState } from "react";
import { ResultAlert, type ResultAlertModel } from "@/shared/ui/ResultAlert";
import {
  applySkuManualSellByCode,
  applySkuManualSellDong,
  applySkuInvoiceShowLaborByCode,
  applySkuInvoiceShowLaborDong,
  applySkuBuyLaborByCode,
  applySkuSellLaborByCode,
  applySkuSellLaborDong,
  applySkuSellPricingByCode,
  applySkuSellPricingDong,
  getReceiveFundBalancesAction,
  receivePurchase,
} from "../actions";
import {
  ReceivePaymentFooter,
  type ReceivePayMode,
} from "./ReceivePaymentFooter";
import {
  resolveSkuSellPricingInput,
  type ReceiveMetalKind,
  type SellPriceMode,
} from "../priceLink";
import type {
  BrandCategoryLink,
  BrandOption,
  CategoryOption,
  PriceRowOption,
  ProductTypeOption,
  StockRow,
} from "../types";
import { DongInput } from "@/shared/ui/DongInput";
import { parseGoldAgeInputStrict } from "@/shared/lib/gold-age";
import { METAL_CLASS_OPTIONS, isMetalClass } from "@/shared/lib/metal-class";
import { CatalogSkuPicker } from "./CatalogSkuPicker";
import { PriceLinkControls } from "./PriceLinkControls";
import { ReceiveMetalTabs } from "./ReceiveMetalTabs";

type LineMode = "catalog" | "order";

const FIELD =
  "mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)]";

export function ReceiveForm({
  rows,
  brands = [],
  categories = [],
  priceRows = [],
  productTypes = [],
  brandCategories = [],
}: {
  rows: StockRow[];
  brands?: BrandOption[];
  categories?: CategoryOption[];
  priceRows?: PriceRowOption[];
  productTypes?: ProductTypeOption[];
  brandCategories?: BrandCategoryLink[];
}) {
  const [pending, setPending] = useState(false);
  const [alert, setAlert] = useState<ResultAlertModel | null>(null);
  const [payMode, setPayMode] = useState<ReceivePayMode>("UNPAID");
  const [paidCashDong, setPaidCashDong] = useState(0);
  const [paidTransferDong, setPaidTransferDong] = useState(0);
  const [reason, setReason] = useState("Nhập hàng");
  const [supplierName, setSupplierName] = useState("");
  const [fundWarningAck, setFundWarningAck] = useState(false);
  const [cashBalanceDong, setCashBalanceDong] = useState<number | null>(null);
  const [bankBalanceDong, setBankBalanceDong] = useState<number | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [lineMode, setLineMode] = useState<LineMode>("catalog");

  useEffect(() => {
    void getReceiveFundBalancesAction().then((res) => {
      if (!res.ok) return;
      setCashBalanceDong(res.data.cashBalanceDong);
      setBankBalanceDong(res.data.bankBalanceDong);
    });
  }, []);

  const [orderName, setOrderName] = useState("");
  const [orderBrandId, setOrderBrandId] = useState(brands[0]?.id ?? "");
  const [orderCategoryId, setOrderCategoryId] = useState("");
  const [orderProductTypeId, setOrderProductTypeId] = useState("");
  const [orderMetalClass, setOrderMetalClass] = useState("");
  const [orderPriceRowId, setOrderPriceRowId] = useState("");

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
  const [orderPriceNote, setOrderPriceNote] = useState("");
  const [orderSkuPrefix, setOrderSkuPrefix] = useState("TLKVTS");
  const [orderVisible, setOrderVisible] = useState(false);
  const [orderWeightChi, setOrderWeightChi] = useState(1);
  const [metalKind, setMetalKind] = useState<ReceiveMetalKind>("gold");
  const [purityText, setPurityText] = useState("");
  const [spotBuyDong, setSpotBuyDong] = useState("");
  const [receiveLaborDong, setReceiveLaborDong] = useState("0");
  const [sellLaborDong, setSellLaborDong] = useState("0");
  const [invoiceShowLaborLine, setInvoiceShowLaborLine] = useState(true);
  const [costPriceDong, setCostPriceDong] = useState("");
  const [sellPriceDong, setSellPriceDong] = useState("");
  const [sellMode, setSellMode] = useState<SellPriceMode>("link");
  const [heso, setHeso] = useState("");
  const [catalogSkuId, setCatalogSkuId] = useState(rows[0]?.skuId ?? "");
  const [receivedQty, setReceivedQty] = useState("1");
  const receiveTotalDong = useMemo(() => {
    const cost = Number(costPriceDong);
    const qty = Number(receivedQty);
    if (!Number.isInteger(cost) || cost < 0) return 0;
    if (!Number.isInteger(qty) || qty <= 0) return 0;
    return cost * qty;
  }, [costPriceDong, receivedQty]);

  useEffect(() => {
    if (payMode !== "FULL") return;
    setPaidCashDong(receiveTotalDong);
    setPaidTransferDong(0);
  }, [payMode, receiveTotalDong]);

  function resetOrderDraft() {
    setOrderName("");
    setOrderBrandId(brands[0]?.id ?? "");
    setOrderCategoryId("");
    setOrderProductTypeId("");
    setOrderMetalClass("");
    setOrderPriceRowId("");
    setOrderPriceNote("");
    setOrderSkuPrefix("TLKVTS");
    setOrderVisible(false);
    setOrderWeightChi(1);
    setMetalKind("gold");
    setPurityText("");
    setSpotBuyDong("");
    setReceiveLaborDong("0");
    setSellLaborDong("0");
    setInvoiceShowLaborLine(true);
    setCostPriceDong("");
    setSellPriceDong("");
    setPaidCashDong(0);
    setPaidTransferDong(0);
    setSellMode("link");
    setHeso("");
  }

  async function onSubmit(formData: FormData) {
    if (pending) return;

    formData.set("pay_mode", payMode);
    formData.set("paid_cash_dong", String(paidCashDong));
    formData.set("paid_transfer_dong", String(paidTransferDong));
    formData.set("paid_dong", String(paidCashDong + paidTransferDong));
    formData.set("supplier_name", supplierName.trim());
    formData.set("reason", reason.trim() || "Nhập hàng");
    formData.set(
      "payment_method",
      paidCashDong > 0 && paidTransferDong > 0
        ? "MIXED"
        : paidTransferDong > 0
          ? "TRANSFER"
          : "CASH",
    );

    if (lineMode === "order") {
      const name = orderName.trim();
      const brandId = orderBrandId;
      const prefix = orderSkuPrefix.trim().toUpperCase();
      if (!name || !brandId) {
        setAlert({
          tone: "error",
          title: "Thiếu thông tin sản phẩm Order",
          reason: "Tên sản phẩm và thương hiệu là bắt buộc.",
        });
        return;
      }
      if (!isMetalClass(orderMetalClass.trim().toUpperCase())) {
        setAlert({
          tone: "error",
          title: "Thiếu Loại vàng/bạc",
          reason: "Chọn Loại vàng/bạc trước khi nhận hàng Order.",
        });
        return;
      }
      if (!/^[A-Za-z0-9]{2,12}$/.test(prefix)) {
        setAlert({
          tone: "error",
          title: "Mã đầu không hợp lệ",
          reason: "Mã đầu gồm 2 đến 12 ký tự chữ hoặc số. Số phía sau do hệ thống tự tăng.",
        });
        return;
      }

      if (!purityText.trim()) {
        setAlert({
          tone: "error",
          title: metalKind === "silver" ? "Thiếu hàm lượng bạc" : "Thiếu hàm lượng vàng",
          reason:
            metalKind === "silver"
              ? "Nhập bạc bắt buộc điền hàm lượng bạc trước khi nhận hàng."
              : "Nhập vàng bắt buộc điền hàm lượng / tuổi vàng trước khi nhận hàng.",
        });
        return;
      }
      const purityParsed = parseGoldAgeInputStrict(purityText);
      if (!purityParsed.ok) {
        setAlert({
          tone: "error",
          title: metalKind === "silver" ? "Hàm lượng bạc không hợp lệ" : "Hàm lượng vàng không hợp lệ",
          reason: purityParsed.error,
        });
        return;
      }

      const received = Number(formData.get("received_qty") ?? 0);
      const expected = Number(formData.get("expected_qty") ?? received);
      const cost = Number(costPriceDong);
      if (!Number.isInteger(cost) || cost < 0) {
        setAlert({
          tone: "error",
          title: "Giá vốn không hợp lệ",
          reason: "Giá vốn phải là số nguyên VND không âm.",
        });
        return;
      }
      if (!Number.isInteger(received) || received <= 0) {
        setAlert({
          tone: "error",
          title: "Số nhận không hợp lệ",
          reason: "Số nhận thực tế phải là số nguyên > 0.",
        });
        return;
      }

      const orderSellRaw = sellPriceDong.trim();
      const orderSellDong = orderSellRaw === "" ? null : Number(orderSellRaw);
      const orderHasPriceLink = Boolean(orderPriceRowId?.trim());
      if (metalKind === "silver") {
        if (orderSellDong == null || !Number.isInteger(orderSellDong) || orderSellDong <= 0) {
          setAlert({
            tone: "error",
            title: "Thiếu giá bán bạc",
            reason: "Nhập bạc cần giá bán / chiếc là số nguyên VND > 0 để hiện trên bán hàng.",
          });
          return;
        }
      } else if (!orderHasPriceLink) {
        // P9.4: vàng không link bảng giá → bắt buộc giá gợi ý tay (cơ sở, chưa gồm công).
        if (orderSellDong == null || !Number.isInteger(orderSellDong) || orderSellDong <= 0) {
          setAlert({
            tone: "error",
            title: "Thiếu giá bán gợi ý",
            reason:
              "Vàng không liên kết bảng giá cần giá bán gợi ý / chiếc (số nguyên VND > 0) để hiện trên bán hàng.",
          });
          return;
        }
      } else if (orderSellDong != null && (!Number.isInteger(orderSellDong) || orderSellDong < 0)) {
        setAlert({
          tone: "error",
          title: "Giá bán không hợp lệ",
          reason: "Giá bán phải là số nguyên VND không âm.",
        });
        return;
      }

      formData.set("cost_price_dong", String(cost));
      formData.set("goods_status", "RECEIVED");
      formData.set(
        "items",
        JSON.stringify([
          {
            sku_id: null,
            expected_qty: expected,
            received_qty: received,
            cost_price_dong: cost,
            weight_chi: orderWeightChi,
            supplier_name: supplierName.trim() || null,
            order_product: {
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
              gold_age: purityText.trim() || null,
            },
          },
        ]),
      );

      setPending(true);
      try {
        const sellLabor = Number(sellLaborDong.trim() === "" ? "0" : sellLaborDong);
        const sellPricing = resolveSkuSellPricingInput({
          metalKind,
          sellMode,
          purityText,
          heso,
        });
        const result = await receivePurchase(formData);
        for (const code of result.orderSkus ?? []) {
          const buyLabor = Number(receiveLaborDong.trim() === "" ? "0" : receiveLaborDong);
          if (Number.isInteger(buyLabor) && buyLabor >= 0) {
            await applySkuBuyLaborByCode(code, buyLabor);
          }
          if (Number.isInteger(sellLabor) && sellLabor >= 0) {
            await applySkuSellLaborByCode(code, sellLabor);
          }
          await applySkuInvoiceShowLaborByCode(code, invoiceShowLaborLine);
          await applySkuSellPricingByCode(code, sellPricing);
          await applySkuManualSellByCode(code, {
            metalKind,
            // P9.4: chỉ lưu manual vàng khi không chọn link bảng giá.
            manualSellDong:
              metalKind === "gold" && orderHasPriceLink ? null : orderSellDong,
          });
        }
        setIdempotencyKey(crypto.randomUUID());
        resetOrderDraft();
        setAlert({
          tone: "success",
          title: "Nhập hàng thành công",
          reason: `Đã tạo sản phẩm Order và nhận ${received} chiếc vào kho. Tồn kho đã cộng, ghi giá vốn và lịch sử biến động.`,
          detail: `Phiếu ${result.receipt_no}${
            result.orderSkus?.length ? ` · mã ${result.orderSkus.join(", ")}` : ""
          }. Thanh toán: ${result.paymentStatus ?? "UNPAID"}.`,
        });
      } catch (error) {
        setAlert({
          tone: "error",
          title: "Nhập hàng thất bại",
          reason: error instanceof Error ? error.message : "Không nhập được hàng.",
          detail: "Kho chưa thay đổi. Chưa tạo phiếu nhập hay bản ghi biến động.",
        });
      } finally {
        setPending(false);
      }
      return;
    }

    const skuId = String(formData.get("sku_id") ?? "");
    const sku = rows.find((row) => row.skuId === skuId);
    const received = Number(formData.get("received_qty") ?? 0);
    const catalogSellRaw = sellPriceDong.trim();
    const catalogSellDong = catalogSellRaw === "" ? null : Number(catalogSellRaw);
    if (catalogSellDong != null && (!Number.isInteger(catalogSellDong) || catalogSellDong < 0)) {
      setAlert({
        tone: "error",
        title: "Giá bán không hợp lệ",
        reason: "Giá bán phải là số nguyên VND không âm.",
      });
      return;
    }
    setPending(true);
    try {
      const sellLabor = Number(sellLaborDong.trim() === "" ? "0" : sellLaborDong);
      const sellPricing = resolveSkuSellPricingInput({
        metalKind,
        sellMode,
        purityText,
        heso,
      });
      const result = await receivePurchase(formData);
      if (skuId && Number.isInteger(sellLabor) && sellLabor >= 0) {
        await applySkuSellLaborDong(skuId, sellLabor);
      }
      if (skuId) {
        await applySkuInvoiceShowLaborDong(skuId, invoiceShowLaborLine);
        await applySkuSellPricingDong(skuId, sellPricing);
        // Catalog: điền giá bán > 0 → lưu manual_sell (SILVER) để POS hiện giá (vá SKU bạc cũ).
        await applySkuManualSellDong(skuId, {
          metalKind: null,
          manualSellDong: catalogSellDong,
        });
      }
      setIdempotencyKey(crypto.randomUUID());
      setAlert({
        tone: "success",
        title: "Nhập hàng thành công",
        reason: `Đã nhận ${received} chiếc ${sku?.name ?? ""}. Tồn kho đã cộng, ghi giá vốn và lịch sử biến động.`,
        detail: `Phiếu ${result.receipt_no}. Thanh toán: ${result.paymentStatus ?? "UNPAID"}.`,
      });
    } catch (error) {
      setAlert({
        tone: "error",
        title: "Nhập hàng thất bại",
        reason: error instanceof Error ? error.message : "Không nhập được hàng.",
        detail: "Kho chưa thay đổi. Chưa tạo phiếu nhập hay bản ghi biến động.",
      });
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
      <h1 className="text-[15px] font-semibold">Nhập hàng</h1>
      <p className="mt-1 text-[12px] text-[var(--tlkv-muted)]">
        Giá vốn là số nguyên VND / chiếc. Backend tính tổng = giá vốn × số nhận. Nhận hàng tăng kho;
        số đã trả giảm tiền và giảm công nợ nguồn hàng. Hai luồng độc lập.
      </p>

      <div className="mt-4 grid grid-cols-2 gap-1.5 sm:max-w-md">
        {(
          [
            { value: "catalog" as const, label: "Sản phẩm có sẵn" },
            { value: "order" as const, label: "Tạo sản phẩm Order" },
          ] as const
        ).map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => setLineMode(option.value)}
            className={`h-9 rounded-lg text-[12px] font-semibold active:scale-[0.98] ${
              lineMode === option.value
                ? "bg-[var(--tlkv-red)] text-white"
                : "border border-[var(--tlkv-line)]"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      {lineMode === "order" ? (
        <div className="mt-3">
          <ReceiveMetalTabs
            value={metalKind}
            onChange={(next) => {
              setMetalKind(next);
              setOrderPriceRowId("");
              setSpotBuyDong("");
              setReceiveLaborDong("0");
              setSellLaborDong("0");
              setCostPriceDong("");
              setSellPriceDong("");
              setHeso("");
              setSellMode("link");
              if (next === "silver") setPurityText("");
            }}
          />
        </div>
      ) : null}

      <form
        action={onSubmit}
        className={`mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 ${
          lineMode === "catalog" ? "max-w-3xl" : "max-w-xl"
        }`}
      >
        <input type="hidden" name="idempotency_key" value={idempotencyKey} />

        {lineMode === "catalog" ? (
          <CatalogSkuPicker
            rows={rows}
            value={catalogSkuId}
            onChange={setCatalogSkuId}
          />
        ) : (
          <>
            <label className="text-sm sm:col-span-2">
              Tên sản phẩm
              <input
                required
                value={orderName}
                onChange={(e) => setOrderName(e.target.value)}
                className={FIELD}
              />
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
              {orderBrandId && linkedCategories.length === 0 ? (
                <span className="mt-1 block text-[11px] text-[var(--tlkv-muted)]">
                  Thương hiệu này chưa liên kết danh mục nào. Liên kết ở /admin website.
                </span>
              ) : null}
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
            <label className="text-sm sm:col-span-2">
              Ghi chú
              <input
                value={orderPriceNote}
                onChange={(e) => setOrderPriceNote(e.target.value)}
                className={FIELD}
              />
            </label>
            <label className="text-sm">
              Mã đầu
              <input
                value={orderSkuPrefix}
                onChange={(e) =>
                  setOrderSkuPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))
                }
                maxLength={12}
                className={FIELD}
              />
            </label>
            <label className="text-sm">
              Số tự tăng
              <input readOnly value="000000" className={`${FIELD} bg-[var(--tlkv-bg)]`} />
              <span className="mt-1 block text-[11px] text-[var(--tlkv-muted)]">
                Hệ thống gán khi lưu phiếu. Không sửa số này.
              </span>
            </label>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input
                type="checkbox"
                checked={orderVisible}
                onChange={(e) => setOrderVisible(e.target.checked)}
              />
              Hiển thị
              <span className="text-[11px] text-[var(--tlkv-muted)]">Mặc định không hiển thị.</span>
            </label>
          </>
        )}

        <label className="text-sm">
          Dự kiến
          <input
            name="expected_qty"
            type="number"
            min={0}
            required
            defaultValue={0}
            className={FIELD}
          />
        </label>
        <label className="text-sm">
          Nhận thực tế
          <input
            name="received_qty"
            type="number"
            min={1}
            required
            value={receivedQty}
            onChange={(e) => setReceivedQty(e.target.value)}
            className={FIELD}
          />
        </label>
        {lineMode === "catalog" ? (
          <>
            <label className="text-sm sm:col-span-2">
              Giá vốn / chiếc (VND, số nguyên)
              <DongInput
                name="cost_price_dong"
                required
                value={costPriceDong}
                onValueChange={setCostPriceDong}
                className={FIELD}
              />
            </label>
            <label className="text-sm sm:col-span-2">
              Tiền công bán (VND)
              <DongInput
                name="sell_labor_dong"
                value={sellLaborDong}
                onValueChange={setSellLaborDong}
                className={FIELD}
              />
              <span className="mt-1 block text-[11px] text-[var(--tlkv-muted)]">
                Lưu vào mã hàng, tự điền công trên hóa đơn bán (vẫn sửa được).
              </span>
            </label>
            <label className="sm:col-span-2 flex cursor-pointer items-start gap-2 rounded-lg border border-[var(--tlkv-line)] px-3 py-2.5 text-sm">
              <input
                type="checkbox"
                checked={invoiceShowLaborLine}
                onChange={(e) => setInvoiceShowLaborLine(e.target.checked)}
                className="mt-0.5 size-4 accent-[var(--tlkv-red)]"
              />
              <span>
                <span className="font-medium">Hiện riêng dòng tiền công bán trên hóa đơn</span>
                <span className="mt-0.5 block text-[11px] text-[var(--tlkv-muted)]">
                  Bật: phôi in có dòng “Tiền công”. Tắt: gộp công vào dòng vàng. Tổng tiền không đổi.
                </span>
              </span>
            </label>
            <label className="text-sm sm:col-span-2">
              Giá bán / chiếc (VND, số nguyên)
              <DongInput
                name="sell_price_dong"
                value={sellPriceDong}
                onValueChange={setSellPriceDong}
                className={FIELD}
              />
            </label>
          </>
        ) : null}
        <label className="text-sm sm:col-span-2">
          Nhà cung cấp
          <input
            name="supplier_name"
            required
            value={supplierName}
            onChange={(e) => setSupplierName(e.target.value)}
            className={FIELD}
          />
        </label>
        <div className="sm:col-span-2">
          <ReceivePaymentFooter
            payMode={payMode}
            onPayModeChange={setPayMode}
            totalDong={receiveTotalDong}
            paidCashDong={paidCashDong}
            paidTransferDong={paidTransferDong}
            onPaidCashChange={setPaidCashDong}
            onPaidTransferChange={setPaidTransferDong}
            reason={reason}
            onReasonChange={setReason}
            cashBalanceDong={cashBalanceDong}
            bankBalanceDong={bankBalanceDong}
            fundWarningAck={fundWarningAck}
            onFundWarningAckChange={setFundWarningAck}
            pending={pending}
          />
        </div>
      </form>
      {alert ? (
        <ResultAlert alert={alert} onClose={() => setAlert(null)}>
          <button
            type="button"
            onClick={() => setAlert(null)}
            className={`h-10 rounded-lg px-4 text-[13px] font-semibold text-white ${
              alert.tone === "success" ? "bg-[var(--tlkv-green)]" : "bg-[var(--tlkv-red)]"
            }`}
          >
            Đã hiểu
          </button>
        </ResultAlert>
      ) : null}
    </section>
  );
}
