"use client";

import { useEffect, useMemo, useState } from "react";
import { MagnifyingGlass } from "@phosphor-icons/react";
// START - ECO0692_ANHNT - fund-gold-same-as-inventory - 25/12/2026
import { useMspSkuIdSearch } from "@/modules/label-print/use-msp-sku-search";
import { PRODUCT_CLASS_OPTIONS } from "@/shared/lib/metal-class";
import type { ProductTypeOption } from "@/modules/inventory/types";

const PAGE_SIZE = 10;
const GOLD_CLASS_OPTIONS = PRODUCT_CLASS_OPTIONS.filter((o) => o.value !== "ACCESSORY");
// END - ECO0692_ANHNT - fund-gold-same-as-inventory - 25/12/2026

export type GoldSkuPickRow = {
  skuId: string;
  skuCode: string;
  skuName: string;
  quantity?: number;
  storeQuantity?: number;
  // START - ECO0692_ANHNT - fund-gold-same-as-inventory - 25/12/2026
  brandName?: string | null;
  category?: string;
  productTypeId?: string | null;
  metalClass?: string | null;
  // END - ECO0692_ANHNT - fund-gold-same-as-inventory - 25/12/2026
};

export type GoldSkuPickLine = {
  skuId: string;
  skuCode: string;
  skuName: string;
  quantity: number;
  maxQty?: number;
};

/**
 * Reading this as: TLKV Quỹ vàng admin picker (dense product UI), not landing.
 * VARIANCE 3 / MOTION 2 / DENSITY 8 — keep admin tokens; multi = checkbox + SL từng dòng.
 */
export function GoldSkuPickTable({
  rows,
  productTypes = [], // ECO0692_ANHNT - fund-gold-same-as-inventory - 25/12/2026
  selectedSkuId,
  onSelect,
  multi = false,
  selectedLines = [],
  onChangeLines,
  onSearch,
  disabled = false,
  qtyLabel = "Tồn",
  emptyText = "Không có SKU phù hợp.",
  searching = false,
  placeholder = "Tìm mã hàng, MSP, tên sản phẩm...",
}: {
  rows: GoldSkuPickRow[];
  productTypes?: ProductTypeOption[]; // ECO0692_ANHNT - fund-gold-same-as-inventory - 25/12/2026
  /** Single-select (CTCV đơn). Ignored when `multi`. */
  selectedSkuId?: string;
  onSelect?: (skuId: string) => void;
  /** Multi: tick nhiều SKU + SL từng dòng (Phân bổ / thu hồi). */
  multi?: boolean;
  selectedLines?: GoldSkuPickLine[];
  onChangeLines?: (lines: GoldSkuPickLine[]) => void;
  onSearch?: (query: string) => void;
  disabled?: boolean;
  qtyLabel?: string;
  emptyText?: string;
  searching?: boolean;
  placeholder?: string;
}) {
  const [query, setQuery] = useState("");
  // START - ECO0692_ANHNT - fund-gold-same-as-inventory - 25/12/2026
  const mspSkuIds = useMspSkuIdSearch(onSearch ? "" : query, 300);
  const [brand, setBrand] = useState("");
  const [category, setCategory] = useState("");
  const [productTypeId, setProductTypeId] = useState("");
  const [metalClass, setMetalClass] = useState("");
  const [stockMode, setStockMode] = useState<"ALL" | "IN_STOCK">("IN_STOCK");
  const [page, setPage] = useState(0);
  // END - ECO0692_ANHNT - fund-gold-same-as-inventory - 25/12/2026

  useEffect(() => {
    if (!onSearch) return;
    const t = window.setTimeout(() => onSearch(query), 280);
    return () => window.clearTimeout(t);
  }, [query, onSearch]);

  // START - ECO0692_ANHNT - fund-gold-same-as-inventory - 25/12/2026
  const brands = useMemo(
    () =>
      (Array.from(new Set(rows.map((r) => r.brandName).filter(Boolean))) as string[]).sort((a, b) =>
        a.localeCompare(b, "vi"),
      ),
    [rows],
  );
  const categories = useMemo(
    () =>
      (Array.from(new Set(rows.map((r) => r.category).filter(Boolean))) as string[]).sort((a, b) =>
        a.localeCompare(b, "vi"),
      ),
    [rows],
  );

  const filteredRows = useMemo(() => {
    if (onSearch) return rows;
    const q = query.trim().toLowerCase();
    return rows.filter((row) => {
      const avail =
        row.quantity != null
          ? row.quantity
          : row.storeQuantity != null
            ? row.storeQuantity
            : 0;
      if (stockMode === "IN_STOCK" && avail <= 0) return false;
      if (brand && row.brandName !== brand) return false;
      if (category && row.category !== category) return false;
      if (productTypeId && row.productTypeId !== productTypeId) return false;
      if (metalClass && (row.metalClass ?? "") !== metalClass) return false;
      if (!q) return true;
      return (
        row.skuCode.toLowerCase().includes(q) ||
        row.skuName.toLowerCase().includes(q) ||
        (row.brandName ?? "").toLowerCase().includes(q) ||
        (row.category ?? "").toLowerCase().includes(q) ||
        Boolean(mspSkuIds?.includes(row.skuId))
      );
    });
  }, [rows, onSearch, query, mspSkuIds, stockMode, brand, category, productTypeId, metalClass]);

  const pageCount = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const visibleRows = onSearch
    ? filteredRows
    : filteredRows.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  // END - ECO0692_ANHNT - fund-gold-same-as-inventory - 25/12/2026

  const lineById = new Map(selectedLines.map((l) => [l.skuId, l]));

  function toggleMulti(row: GoldSkuPickRow) {
    if (!onChangeLines || disabled) return;
    const existing = lineById.get(row.skuId);
    if (existing) {
      onChangeLines(selectedLines.filter((l) => l.skuId !== row.skuId));
      return;
    }
    const maxQty =
      row.quantity != null
        ? row.quantity
        : row.storeQuantity != null
          ? row.storeQuantity
          : undefined;
    onChangeLines([
      ...selectedLines,
      {
        skuId: row.skuId,
        skuCode: row.skuCode,
        skuName: row.skuName,
        quantity: 1,
        maxQty,
      },
    ]);
  }

  function setLineQty(skuId: string, raw: string) {
    if (!onChangeLines) return;
    const digits = raw.replace(/[^\d]/g, "");
    const qty = digits === "" ? 0 : Math.trunc(Number(digits));
    onChangeLines(
      selectedLines.map((l) => {
        if (l.skuId !== skuId) return l;
        const capped =
          l.maxQty != null && Number.isFinite(l.maxQty) && qty > l.maxQty
            ? l.maxQty
            : qty;
        return { ...l, quantity: Math.max(0, capped) };
      }),
    );
  }

  return (
    <div
      className={`overflow-hidden rounded-lg border border-[var(--tlkv-line)] ${
        disabled ? "opacity-50" : ""
      }`}
    >
      <div className="space-y-2 border-b border-[var(--tlkv-line)] bg-[var(--tlkv-bg)] px-2.5 py-2">
        <div className="flex items-center gap-2">
          <MagnifyingGlass size={14} className="shrink-0 text-[var(--tlkv-muted)]" />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
            disabled={disabled}
            placeholder={placeholder}
            className="h-8 w-full bg-transparent text-[13px] outline-none placeholder:text-[var(--tlkv-muted)]"
          />
          {searching ? (
            <span className="shrink-0 text-[11px] text-[var(--tlkv-muted)]">Đang tìm…</span>
          ) : null}
        </div>
        {/* START - ECO0692_ANHNT - fund-gold-same-as-inventory - 25/12/2026 */}
        {!onSearch ? (
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-5">
            <select
              value={stockMode}
              onChange={(e) => {
                setStockMode(e.target.value as "ALL" | "IN_STOCK");
                setPage(0);
              }}
              disabled={disabled}
              className="h-8 rounded border border-[var(--tlkv-line)] bg-white px-2 text-[12px]"
            >
              <option value="IN_STOCK">Còn hàng (&gt;0)</option>
              <option value="ALL">Tất cả tồn</option>
            </select>
            <select
              value={brand}
              onChange={(e) => {
                setBrand(e.target.value);
                setPage(0);
              }}
              disabled={disabled}
              className="h-8 rounded border border-[var(--tlkv-line)] bg-white px-2 text-[12px]"
            >
              <option value="">Tất cả thương hiệu</option>
              {brands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(0);
              }}
              disabled={disabled}
              className="h-8 rounded border border-[var(--tlkv-line)] bg-white px-2 text-[12px]"
            >
              <option value="">Tất cả danh mục</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={productTypeId}
              onChange={(e) => {
                setProductTypeId(e.target.value);
                setPage(0);
              }}
              disabled={disabled}
              className="h-8 rounded border border-[var(--tlkv-line)] bg-white px-2 text-[12px]"
            >
              <option value="">Tất cả loại SP</option>
              {productTypes.map((pt) => (
                <option key={pt.id} value={pt.id}>
                  {pt.name}
                </option>
              ))}
            </select>
            <select
              value={metalClass}
              onChange={(e) => {
                setMetalClass(e.target.value);
                setPage(0);
              }}
              disabled={disabled}
              className="h-8 rounded border border-[var(--tlkv-line)] bg-white px-2 text-[12px]"
            >
              <option value="">Tất cả nhóm</option>
              {GOLD_CLASS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        {/* END - ECO0692_ANHNT - fund-gold-same-as-inventory - 25/12/2026 */}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[12px]">
          <thead className="bg-white text-[11px] font-medium text-[var(--tlkv-muted)]">
            <tr className="border-b border-[var(--tlkv-line)]">
              {multi ? <th className="w-8 px-2 py-1.5 font-medium" /> : null}
              <th className="px-2.5 py-1.5 font-medium">SKU</th>
              <th className="px-2.5 py-1.5 font-medium">Tên</th>
              <th className="px-2.5 py-1.5 text-right font-medium">{qtyLabel}</th>
              {multi ? (
                <th className="w-[72px] px-2 py-1.5 text-right font-medium">SL cấp</th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {visibleRows.length === 0 ? (
              <tr>
                <td
                  colSpan={multi ? 5 : 3}
                  className="px-2.5 py-6 text-center text-[var(--tlkv-muted)]"
                >
                  {emptyText}
                </td>
              </tr>
            ) : (
              visibleRows.map((row) => {
                const picked = lineById.get(row.skuId);
                const active = multi
                  ? Boolean(picked)
                  : row.skuId === selectedSkuId;
                const avail =
                  row.quantity != null
                    ? row.quantity
                    : row.storeQuantity != null
                      ? row.storeQuantity
                      : null;
                return (
                  <tr
                    key={row.skuId}
                    className={`border-b border-[var(--tlkv-line)] last:border-b-0 ${
                      active
                        ? "bg-[var(--tlkv-red-soft)] text-[var(--tlkv-red)]"
                        : "hover:bg-[var(--tlkv-bg)]"
                    } ${multi ? "" : "cursor-pointer"}`}
                    onClick={() => {
                      if (disabled) return;
                      if (multi) toggleMulti(row);
                      else onSelect?.(row.skuId);
                    }}
                  >
                    {multi ? (
                      <td className="px-2 py-2" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={Boolean(picked)}
                          disabled={disabled}
                          onChange={() => toggleMulti(row)}
                          className="h-3.5 w-3.5 accent-[var(--tlkv-red)]"
                          aria-label={`Chọn ${row.skuCode}`}
                        />
                      </td>
                    ) : null}
                    <td className="px-2.5 py-2 font-semibold tabular-nums">{row.skuCode}</td>
                    <td className="px-2.5 py-2">{row.skuName}</td>
                    <td className="px-2.5 py-2 text-right tabular-nums">
                      {avail != null ? avail.toLocaleString("vi-VN") : "-"}
                    </td>
                    {multi ? (
                      <td
                        className="px-2 py-1.5 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          inputMode="numeric"
                          disabled={disabled || !picked}
                          value={picked ? String(picked.quantity || "") : ""}
                          onChange={(e) => setLineQty(row.skuId, e.target.value)}
                          placeholder={picked ? "1" : "—"}
                          className="h-7 w-14 rounded border border-[var(--tlkv-line)] bg-white px-1.5 text-right text-[12px] tabular-nums text-[var(--tlkv-text)] outline-none focus:border-[var(--tlkv-red)] disabled:bg-[var(--tlkv-bg)] disabled:opacity-50"
                          aria-label={`Số lượng ${row.skuCode}`}
                        />
                      </td>
                    ) : null}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      {/* START - ECO0692_ANHNT - fund-gold-same-as-inventory - 25/12/2026 */}
      {!onSearch ? (
        <div className="flex items-center justify-between border-t border-[var(--tlkv-line)] bg-white px-2.5 py-2 text-[11.5px] text-[var(--tlkv-muted)]">
          <span>
            Hiển thị {filteredRows.length === 0 ? 0 : safePage * PAGE_SIZE + 1} -{" "}
            {Math.min((safePage + 1) * PAGE_SIZE, filteredRows.length)} trong {filteredRows.length}
          </span>
          <div className="flex items-center gap-1.5">
            <span>
              Trang {safePage + 1} / {pageCount}
            </span>
            <button
              type="button"
              disabled={disabled || safePage === 0}
              onClick={() => setPage(safePage - 1)}
              className="h-7 rounded border border-[var(--tlkv-line)] px-2 disabled:opacity-40"
            >
              Trước
            </button>
            <button
              type="button"
              disabled={disabled || safePage + 1 >= pageCount}
              onClick={() => setPage(safePage + 1)}
              className="h-7 rounded border border-[var(--tlkv-line)] px-2 disabled:opacity-40"
            >
              Sau
            </button>
          </div>
        </div>
      ) : null}
      {/* END - ECO0692_ANHNT - fund-gold-same-as-inventory - 25/12/2026 */}
      {multi && selectedLines.length > 0 ? (
        <p className="border-t border-[var(--tlkv-line)] bg-[var(--tlkv-bg)] px-2.5 py-1.5 text-[11.5px] text-[var(--tlkv-muted)]">
          Đã chọn{" "}
          <span className="font-semibold text-[var(--tlkv-text)]">
            {selectedLines.length}
          </span>{" "}
          SKU · tổng SL{" "}
          <span className="font-semibold text-[var(--tlkv-text)]">
            {selectedLines.reduce((s, l) => s + Math.max(0, l.quantity), 0)}
          </span>
        </p>
      ) : null}
      {!multi && selectedSkuId ? (
        <p className="border-t border-[var(--tlkv-line)] bg-[var(--tlkv-bg)] px-2.5 py-1.5 text-[11.5px] text-[var(--tlkv-muted)]">
          Đã chọn:{" "}
          <span className="font-medium text-[var(--tlkv-text)]">
            {rows.find((r) => r.skuId === selectedSkuId)?.skuCode ??
              rows.find((r) => r.skuId === selectedSkuId)?.skuName ??
              selectedSkuId}
          </span>
        </p>
      ) : null}
    </div>
  );
}
