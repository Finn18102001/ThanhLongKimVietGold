"use client";

import { useMemo, useRef, useState } from "react";
import {
  CheckCircle,
  Package,
  Printer,
  ShoppingBag,
  Storefront,
  Trash,
  User,
} from "@phosphor-icons/react";
import type { CustomerRecord } from "@/modules/customer/types";
import { fetchInvoiceDetail } from "@/modules/invoice/actions";
import { InvoiceDocument } from "@/modules/invoice/InvoiceDocument";
import { printSalesInvoiceDocument } from "@/modules/invoice/print";
import type { InvoiceDetail } from "@/modules/invoice/types";
import type {
  MarketGoldClass,
  MarketGoldClassPrices,
  PosProductTypeOption,
} from "@/modules/pos/types";
import { resolveUniqueSkuIdByLabelCode } from "@/modules/label-print/msp-search";
import { formatActionError } from "@/shared/lib/action-result";
import { metalClassLabel } from "@/shared/lib/metal-class";
import { formatDong } from "@/shared/lib/money";
import { completeExchange, getBuy } from "../actions";
import { printPurchaseDocument } from "../print";
import {
  lineGoldDong,
  type BuyDetail,
  type CompleteExchangeResult,
  type ExchangeBuyLineInput,
  type ExchangeSellLineInput,
  type PurchaseCatalogItem,
} from "../types";
import { PurchaseCatalogPanel } from "./PurchaseCatalogPanel";
import { PurchaseVoucherDocument } from "./PurchaseVoucherDocument";

type DraftBuy = ExchangeBuyLineInput & {
  key: string;
  name: string;
  sku: string;
  metalLabel: string | null;
};

type DraftSell = ExchangeSellLineInput & {
  key: string;
  name: string;
  sku: string;
  stockQty: number;
  metalLabel: string | null;
  weightChi: number;
};

function resolveMetalLabel(item: PurchaseCatalogItem): string | null {
  if (item.metalClass) {
    const label = metalClassLabel(item.metalClass);
    if (label && label !== "—") return label;
  }
  const hint = item.goldTypeHint?.trim();
  return hint || null;
}

function formatChiVi(value: number): string {
  return value.toLocaleString("vi-VN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

type PickSide = "buy" | "sell";

export function ExchangeWorkspace({
  title,
  ariaLabel,
  catalog,
  catalogLoading = false,
  catalogLoadError = null,
  productTypes = [],
  marketPrices = {},
  customer,
  onOpenCustomer,
  onSuccess,
  onRequestHydrateSkuIds,
}: {
  title: string;
  ariaLabel: string;
  catalog: PurchaseCatalogItem[];
  catalogLoading?: boolean;
  catalogLoadError?: string | null;
  productTypes?: PosProductTypeOption[];
  marketPrices?: MarketGoldClassPrices;
  customer: CustomerRecord | null;
  onOpenCustomer: () => void;
  onSuccess: (result: CompleteExchangeResult) => void;
  onRequestHydrateSkuIds?: (skuIds: string[]) => void;
}) {
  const idemRef = useRef(crypto.randomUUID());
  const [pickSide, setPickSide] = useState<PickSide>("buy");
  const [buyLines, setBuyLines] = useState<DraftBuy[]>([]);
  const [sellLines, setSellLines] = useState<DraftSell[]>([]);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [printBuy, setPrintBuy] = useState<BuyDetail | null>(null);
  const [printInvoice, setPrintInvoice] = useState<InvoiceDetail | null>(null);
  const [lastResult, setLastResult] = useState<CompleteExchangeResult | null>(null);

  const catalogById = useMemo(() => {
    const map = new Map<string, PurchaseCatalogItem>();
    for (const row of catalog) map.set(row.skuId, row);
    return map;
  }, [catalog]);

  const buyTotal = buyLines.reduce((sum, row) => sum + lineGoldDong(row), 0);
  const sellTotal = sellLines.reduce(
    (sum, row) => sum + Math.round(row.unitPriceDong * row.quantity),
    0,
  );
  const net = buyTotal - sellTotal;

  function addBuyItem(item: PurchaseCatalogItem) {
    const weight = item.weightChi > 0 ? item.weightChi : 1;
    // Cùng Mua vào: board buy / chỉ trước; không có board thì last_cost / chiếc quy về / chỉ.
    const unit =
      item.suggestedBuyDongPerChi > 0
        ? item.suggestedBuyDongPerChi
        : item.suggestedBuyDongPerPiece > 0
          ? Math.round(item.suggestedBuyDongPerPiece / weight)
          : 0;
    if (unit <= 0) {
      setError("Sản phẩm chưa có giá mua bảng giá và cũng chưa có giá vốn/giá mua đã lưu.");
      return;
    }
    setError(null);
    setBuyLines((prev) => [
      ...prev,
      {
        key: crypto.randomUUID(),
        skuId: item.skuId,
        sku: item.sku,
        name: item.name,
        quantity: 1,
        weightChi: item.weightChi > 0 ? item.weightChi : 1,
        unitPriceDong: unit,
        metalLabel: resolveMetalLabel(item),
      },
    ]);
  }

  function addSellItem(item: PurchaseCatalogItem) {
    if (item.quantity < 1) return;
    setSellLines((prev) => [
      ...prev,
      {
        key: crypto.randomUUID(),
        skuId: item.skuId,
        sku: item.sku,
        name: item.name,
        quantity: 1,
        unitPriceDong: item.unitPriceDong ?? 0,
        stockQty: item.quantity,
        metalLabel: resolveMetalLabel(item),
        weightChi: item.weightChi > 0 ? item.weightChi : 0,
      },
    ]);
  }

  function onPickCatalog(item: PurchaseCatalogItem) {
    if (pickSide === "buy") addBuyItem(item);
    else addSellItem(item);
  }

  async function onLabelCodeSubmit(raw: string) {
    const code = raw.trim();
    if (!code) return;
    try {
      const resolved = await resolveUniqueSkuIdByLabelCode(code);
      if (resolved.status === "empty") return;
      if (resolved.status === "not_found") {
        setError(`Không tìm thấy tem / MSP «${code}».`);
        return;
      }
      if (resolved.status === "ambiguous") {
        setError(`Mã «${code}» khớp ${resolved.count} SKU. Quét đủ mã tem hoặc chọn tay.`);
        return;
      }
      const item = catalogById.get(resolved.skuId);
      if (!item) {
        setError("SKU không nằm trong danh mục đổi.");
        return;
      }
      if (pickSide === "sell" && item.quantity < 1) {
        setError("Hàng cửa hàng hết tồn — không thêm được.");
        return;
      }
      setError(null);
      onPickCatalog(item);
    } catch (err) {
      setError(formatActionError(err, "Không quét được tem."));
    }
  }

  async function loadPrintDocs(result: CompleteExchangeResult) {
    try {
      const buy = await getBuy(result.buyId);
      setPrintBuy(buy);
    } catch {
      setPrintBuy(null);
    }
    if (result.invoiceNo) {
      const inv = await fetchInvoiceDetail(result.invoiceNo);
      setPrintInvoice(inv.ok ? inv.data : null);
    } else {
      setPrintInvoice(null);
    }
  }

  async function onSubmit() {
    setError(null);
    if (!customer) {
      setError("Chọn khách hàng.");
      onOpenCustomer();
      return;
    }
    if (buyLines.length < 1 || sellLines.length < 1) {
      setError("Cần hàng khách mang đến và hàng cửa hàng.");
      return;
    }
    setPending(true);
    try {
      const result = await completeExchange({
        customerId: customer.id,
        buyItems: buyLines.map(({ skuId, quantity, weightChi, unitPriceDong }) => ({
          skuId,
          quantity,
          weightChi,
          unitPriceDong,
        })),
        sellItems: sellLines.map(({ skuId, quantity, unitPriceDong }) => ({
          skuId,
          quantity,
          unitPriceDong,
        })),
        note: note.trim() || null,
        idempotencyKey: idemRef.current,
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      idemRef.current = crypto.randomUUID();
      setBuyLines([]);
      setSellLines([]);
      setNote("");
      setLastResult(result.data);
      await loadPrintDocs(result.data);
      onSuccess(result.data);
    } catch (err) {
      setError(formatActionError(err, "Không hoàn tất được đổi hàng."));
    } finally {
      setPending(false);
    }
  }

  const netLabel =
    net > 0
      ? `Cửa hàng trả khách ${formatDong(net)}`
      : net < 0
        ? `Khách trả cửa hàng ${formatDong(-net)}`
        : "NET 0";

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4" aria-label={ariaLabel}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-[16px] font-semibold">{title}</h2>
          <div className="inline-flex rounded-lg border border-[var(--tlkv-line)] bg-white p-0.5">
            <button
              type="button"
              onClick={() => setPickSide("buy")}
              className={`h-8 rounded-md px-3 text-[12px] font-semibold ${
                pickSide === "buy"
                  ? "bg-[var(--tlkv-red)] text-white"
                  : "text-[var(--tlkv-text)] hover:bg-[var(--tlkv-bg)]"
              }`}
            >
              Hàng khách mang đến
            </button>
            <button
              type="button"
              onClick={() => setPickSide("sell")}
              className={`h-8 rounded-md px-3 text-[12px] font-semibold ${
                pickSide === "sell"
                  ? "bg-[var(--tlkv-red)] text-white"
                  : "text-[var(--tlkv-text)] hover:bg-[var(--tlkv-bg)]"
              }`}
            >
              Hàng cửa hàng
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenCustomer}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[12px] font-medium hover:bg-[var(--tlkv-bg)]"
        >
          <User size={14} />
          {customer ? `${customer.name}${customer.phone ? ` · ${customer.phone}` : ""}` : "Chọn khách hàng"}
        </button>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
        <PurchaseCatalogPanel
          catalog={catalog}
          catalogLoading={catalogLoading}
          catalogLoadError={catalogLoadError}
          productTypes={productTypes}
          marketPrices={marketPrices}
          hideMarket
          requireInStock={pickSide === "sell"}
          title={pickSide === "buy" ? "Chọn hàng khách mang đến" : "Chọn hàng cửa hàng"}
          onPickCatalog={onPickCatalog}
          onOpenMarket={(_cls: MarketGoldClass) => undefined}
          onLabelCodeSubmit={(code) => {
            void onLabelCodeSubmit(code);
          }}
          onRequestHydrateSkuIds={onRequestHydrateSkuIds}
        />

        <aside className="flex min-h-0 flex-col overflow-hidden rounded-[16px] border border-[var(--tlkv-line)] bg-white shadow-[var(--tlkv-shadow)]">
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
            {pickSide === "buy" ? (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--tlkv-red-soft)] text-[var(--tlkv-red)]">
                        <ShoppingBag size={16} weight="bold" />
                      </span>
                      <h3 className="text-[14px] font-bold tracking-wide text-[var(--tlkv-red)] uppercase">
                        Hàng khách mang đến
                      </h3>
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--tlkv-muted)]">
                      Danh sách sản phẩm khách giao cho cửa hàng
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-[var(--tlkv-red-soft)] px-2.5 py-1 text-[10px] font-semibold tracking-wide text-[var(--tlkv-red)] uppercase">
                    Phía mua vào
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-[12px] bg-[var(--tlkv-red-soft)]/70 px-3 py-2.5">
                    <p className="text-[10px] font-semibold tracking-wide text-[var(--tlkv-muted)] uppercase">
                      Số sản phẩm
                    </p>
                    <p className="mt-1 text-[20px] font-bold tabular-nums text-[var(--tlkv-text)]">
                      {buyLines.length}
                    </p>
                  </div>
                  <div className="rounded-[12px] bg-[var(--tlkv-red-soft)]/70 px-3 py-2.5">
                    <p className="text-[10px] font-semibold tracking-wide text-[var(--tlkv-muted)] uppercase">
                      Tổng giá mua
                    </p>
                    <p className="mt-1 text-[15px] font-bold tabular-nums text-[var(--tlkv-red)]">
                      {formatDong(buyTotal)}
                    </p>
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-[12px] font-semibold text-[var(--tlkv-text)]">
                    Chi tiết hàng khách mang đến
                  </p>
                  {buyLines.length === 0 ? (
                    <p className="rounded-[12px] border border-dashed border-[var(--tlkv-line)] px-3 py-6 text-center text-[12px] text-[var(--tlkv-muted)]">
                      Chưa chọn hàng khách mang đến
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {buyLines.map((row) => {
                        const lineTotal = lineGoldDong(row);
                        return (
                          <li
                            key={row.key}
                            className="rounded-[12px] border border-[var(--tlkv-line)] bg-[var(--tlkv-bg)]/60 p-3"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex min-w-0 items-start gap-2">
                                <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-[var(--tlkv-muted)] shadow-sm">
                                  <Package size={14} />
                                </span>
                                <div className="min-w-0">
                                  <p className="truncate text-[13px] font-semibold text-[var(--tlkv-text)]">
                                    {row.name}
                                  </p>
                                  <p className="mt-0.5 text-[11px] text-[var(--tlkv-muted)]">
                                    <span className="font-mono">{row.sku}</span>
                                    {row.metalLabel ? ` · ${row.metalLabel}` : ""}
                                    {` · KL: ${formatChiVi(row.weightChi)} chỉ`}
                                    {` · SL: ${row.quantity}`}
                                  </p>
                                </div>
                              </div>
                              <div className="flex shrink-0 flex-col items-end gap-1">
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                                  <CheckCircle size={11} weight="fill" />
                                  Đã chọn
                                </span>
                                <p className="text-[13px] font-bold tabular-nums text-[var(--tlkv-text)]">
                                  {formatDong(lineTotal)}
                                </p>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setBuyLines((prev) => prev.filter((x) => x.key !== row.key))
                                  }
                                  className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--tlkv-muted)] hover:bg-white hover:text-[var(--tlkv-red)]"
                                  aria-label="Xóa dòng mua"
                                >
                                  <Trash size={13} />
                                </button>
                              </div>
                            </div>
                            <p className="mt-2 text-[11px]">
                              <span className="text-[var(--tlkv-muted)]">Đơn giá mua </span>
                              <span className="font-semibold tabular-nums text-[var(--tlkv-red)]">
                                {formatDong(row.unitPriceDong)}/chỉ
                              </span>
                            </p>
                            <div className="mt-2 grid grid-cols-3 gap-1.5">
                              <label className="block">
                                <span className="text-[10px] text-[var(--tlkv-muted)]">KL (chỉ)</span>
                                <input
                                  type="number"
                                  min={0.01}
                                  step={0.01}
                                  value={row.weightChi}
                                  onChange={(e) =>
                                    setBuyLines((prev) =>
                                      prev.map((x) =>
                                        x.key === row.key
                                          ? { ...x, weightChi: Number(e.target.value) || 0 }
                                          : x,
                                      ),
                                    )
                                  }
                                  className="mt-0.5 h-8 w-full rounded-lg border border-[var(--tlkv-line)] bg-white px-1.5 text-[12px] tabular-nums"
                                />
                              </label>
                              <label className="block">
                                <span className="text-[10px] text-[var(--tlkv-muted)]">Giá / chỉ</span>
                                <input
                                  type="number"
                                  min={0}
                                  step={1000}
                                  value={row.unitPriceDong}
                                  onChange={(e) =>
                                    setBuyLines((prev) =>
                                      prev.map((x) =>
                                        x.key === row.key
                                          ? {
                                              ...x,
                                              unitPriceDong: Math.round(
                                                Number(e.target.value) || 0,
                                              ),
                                            }
                                          : x,
                                      ),
                                    )
                                  }
                                  className="mt-0.5 h-8 w-full rounded-lg border border-[var(--tlkv-line)] bg-white px-1.5 text-[12px] tabular-nums"
                                />
                              </label>
                              <label className="block">
                                <span className="text-[10px] text-[var(--tlkv-muted)]">SL</span>
                                <input
                                  type="number"
                                  min={1}
                                  value={row.quantity}
                                  onChange={(e) =>
                                    setBuyLines((prev) =>
                                      prev.map((x) =>
                                        x.key === row.key
                                          ? {
                                              ...x,
                                              quantity: Math.max(
                                                1,
                                                Math.round(Number(e.target.value) || 1),
                                              ),
                                            }
                                          : x,
                                      ),
                                    )
                                  }
                                  className="mt-0.5 h-8 w-full rounded-lg border border-[var(--tlkv-line)] bg-white px-1.5 text-[12px] tabular-nums"
                                />
                              </label>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                <div className="rounded-[12px] bg-[var(--tlkv-red-soft)]/80 px-3 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-[var(--tlkv-text)]">Tổng mua</span>
                    <span className="text-[16px] font-bold tabular-nums text-[var(--tlkv-red)]">
                      {formatDong(buyTotal)}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-[var(--tlkv-muted)]">
                    <span>Số mặt hàng</span>
                    <span className="tabular-nums font-semibold text-[var(--tlkv-text)]">
                      {buyLines.length}
                    </span>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--tlkv-red-soft)] text-[var(--tlkv-red)]">
                        <Storefront size={16} weight="bold" />
                      </span>
                      <h3 className="text-[14px] font-bold tracking-wide text-[var(--tlkv-red)] uppercase">
                        Hàng cửa hàng
                      </h3>
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--tlkv-muted)]">
                      Danh sách sản phẩm cửa hàng giao cho khách
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-[var(--tlkv-red-soft)] px-2.5 py-1 text-[10px] font-semibold tracking-wide text-[var(--tlkv-red)] uppercase">
                    Phía bán ra
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-[12px] bg-[var(--tlkv-red-soft)]/70 px-3 py-2.5">
                    <p className="text-[10px] font-semibold tracking-wide text-[var(--tlkv-muted)] uppercase">
                      Số sản phẩm
                    </p>
                    <p className="mt-1 text-[20px] font-bold tabular-nums text-[var(--tlkv-text)]">
                      {sellLines.length}
                    </p>
                  </div>
                  <div className="rounded-[12px] bg-[var(--tlkv-red-soft)]/70 px-3 py-2.5">
                    <p className="text-[10px] font-semibold tracking-wide text-[var(--tlkv-muted)] uppercase">
                      Tổng giá bán
                    </p>
                    <p className="mt-1 text-[15px] font-bold tabular-nums text-[var(--tlkv-red)]">
                      {formatDong(sellTotal)}
                    </p>
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-[12px] font-semibold text-[var(--tlkv-text)]">
                    Chi tiết hàng cửa hàng
                  </p>
                  {sellLines.length === 0 ? (
                    <p className="rounded-[12px] border border-dashed border-[var(--tlkv-line)] px-3 py-6 text-center text-[12px] text-[var(--tlkv-muted)]">
                      Chưa chọn hàng cửa hàng
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {sellLines.map((row) => {
                        const lineTotal = Math.round(row.unitPriceDong * row.quantity);
                        return (
                          <li
                            key={row.key}
                            className="rounded-[12px] border border-[var(--tlkv-line)] bg-[var(--tlkv-bg)]/60 p-3"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex min-w-0 items-start gap-2">
                                <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-[var(--tlkv-muted)] shadow-sm">
                                  <Package size={14} />
                                </span>
                                <div className="min-w-0">
                                  <p className="truncate text-[13px] font-semibold text-[var(--tlkv-text)]">
                                    {row.name}
                                  </p>
                                  <p className="mt-0.5 text-[11px] text-[var(--tlkv-muted)]">
                                    <span className="font-mono">{row.sku}</span>
                                    {row.metalLabel ? ` · ${row.metalLabel}` : ""}
                                    {row.weightChi > 0
                                      ? ` · KL: ${formatChiVi(row.weightChi)} chỉ`
                                      : ""}
                                    {` · SL: ${row.quantity}`}
                                  </p>
                                </div>
                              </div>
                              <div className="flex shrink-0 flex-col items-end gap-1">
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                                  <CheckCircle size={11} weight="fill" />
                                  Đã chọn
                                </span>
                                <p className="text-[13px] font-bold tabular-nums text-[var(--tlkv-text)]">
                                  {formatDong(lineTotal)}
                                </p>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSellLines((prev) => prev.filter((x) => x.key !== row.key))
                                  }
                                  className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--tlkv-muted)] hover:bg-white hover:text-[var(--tlkv-red)]"
                                  aria-label="Xóa dòng bán"
                                >
                                  <Trash size={13} />
                                </button>
                              </div>
                            </div>
                            <p className="mt-2 text-[11px]">
                              <span className="text-[var(--tlkv-muted)]">Đơn giá bán </span>
                              <span className="font-semibold tabular-nums text-[var(--tlkv-red)]">
                                {formatDong(row.unitPriceDong)}/chiếc
                              </span>
                            </p>
                            <div className="mt-2 grid grid-cols-2 gap-1.5">
                              <label className="block">
                                <span className="text-[10px] text-[var(--tlkv-muted)]">
                                  Giá / chiếc
                                </span>
                                <input
                                  type="number"
                                  min={0}
                                  step={1000}
                                  value={row.unitPriceDong}
                                  onChange={(e) =>
                                    setSellLines((prev) =>
                                      prev.map((x) =>
                                        x.key === row.key
                                          ? {
                                              ...x,
                                              unitPriceDong: Math.round(
                                                Number(e.target.value) || 0,
                                              ),
                                            }
                                          : x,
                                      ),
                                    )
                                  }
                                  className="mt-0.5 h-8 w-full rounded-lg border border-[var(--tlkv-line)] bg-white px-1.5 text-[12px] tabular-nums"
                                />
                              </label>
                              <label className="block">
                                <span className="text-[10px] text-[var(--tlkv-muted)]">SL</span>
                                <input
                                  type="number"
                                  min={1}
                                  max={row.stockQty}
                                  value={row.quantity}
                                  onChange={(e) =>
                                    setSellLines((prev) =>
                                      prev.map((x) =>
                                        x.key === row.key
                                          ? {
                                              ...x,
                                              quantity: Math.min(
                                                row.stockQty,
                                                Math.max(
                                                  1,
                                                  Math.round(Number(e.target.value) || 1),
                                                ),
                                              ),
                                            }
                                          : x,
                                      ),
                                    )
                                  }
                                  className="mt-0.5 h-8 w-full rounded-lg border border-[var(--tlkv-line)] bg-white px-1.5 text-[12px] tabular-nums"
                                />
                              </label>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                <div className="rounded-[12px] bg-[var(--tlkv-red-soft)]/80 px-3 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-[var(--tlkv-text)]">Tổng bán</span>
                    <span className="text-[16px] font-bold tabular-nums text-[var(--tlkv-red)]">
                      {formatDong(sellTotal)}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-[var(--tlkv-muted)]">
                    <span>Số mặt hàng</span>
                    <span className="tabular-nums font-semibold text-[var(--tlkv-text)]">
                      {sellLines.length}
                    </span>
                  </div>
                </div>
              </>
            )}

            <div className="flex flex-wrap gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => setPickSide("buy")}
                className={`rounded-full px-2.5 py-1 font-semibold ${
                  pickSide === "buy"
                    ? "bg-[var(--tlkv-red)] text-white"
                    : "bg-[var(--tlkv-bg)] text-[var(--tlkv-muted)] hover:text-[var(--tlkv-text)]"
                }`}
              >
                Mua vào · {buyLines.length}
              </button>
              <button
                type="button"
                onClick={() => setPickSide("sell")}
                className={`rounded-full px-2.5 py-1 font-semibold ${
                  pickSide === "sell"
                    ? "bg-[var(--tlkv-red)] text-white"
                    : "bg-[var(--tlkv-bg)] text-[var(--tlkv-muted)] hover:text-[var(--tlkv-text)]"
                }`}
              >
                Bán ra · {sellLines.length}
              </button>
            </div>
          </div>

          <div className="border-t border-[var(--tlkv-line)] bg-white p-4">
            <p className="text-[14px] font-semibold tabular-nums text-[var(--tlkv-text)]">
              {netLabel}
            </p>
            <label className="mt-2 block text-[12px]">
              <span className="text-[var(--tlkv-muted)]">Ghi chú phiếu</span>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Không bắt buộc"
                className="mt-1 h-9 w-full rounded-lg border border-[var(--tlkv-line)] px-3"
              />
            </label>
            {error ? (
              <p className="mt-2 rounded-lg border border-[var(--tlkv-red)]/30 bg-[var(--tlkv-red-soft)] px-3 py-2 text-[12px] text-[var(--tlkv-red)]">
                {error}
              </p>
            ) : null}
            <button
              type="button"
              disabled={pending}
              onClick={() => void onSubmit()}
              className="mt-3 h-10 w-full rounded-lg bg-[var(--tlkv-red)] text-[13px] font-semibold text-white transition-transform active:scale-[0.98] disabled:opacity-60"
            >
              {pending ? "Đang xử lý…" : "Hoàn tất đổi"}
            </button>

            {lastResult ? (
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!printBuy}
                  onClick={() => printPurchaseDocument()}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-lg border border-[var(--tlkv-line)] px-3 text-[12px] font-semibold disabled:opacity-40"
                >
                  <Printer size={14} />
                  In Phiếu mua
                </button>
                <button
                  type="button"
                  disabled={!printInvoice}
                  onClick={() => printSalesInvoiceDocument()}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-lg border border-[var(--tlkv-line)] px-3 text-[12px] font-semibold disabled:opacity-40"
                >
                  <Printer size={14} />
                  In Đơn hàng
                </button>
              </div>
            ) : null}
          </div>
        </aside>
      </div>

      {printBuy ? (
        <div className="hidden print:block">
          <PurchaseVoucherDocument buy={printBuy} />
        </div>
      ) : null}
      {printInvoice ? (
        <div className="hidden">
          <InvoiceDocument invoice={printInvoice} showTemplateBackground={false} />
        </div>
      ) : null}
    </div>
  );
}
