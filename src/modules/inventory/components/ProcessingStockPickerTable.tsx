"use client";

import { useMemo, useState } from "react";
import { Plus } from "@phosphor-icons/react";
import { useMspSkuIdSearch } from "@/modules/label-print/use-msp-sku-search";
import { PRODUCT_CLASS_OPTIONS } from "@/shared/lib/metal-class";
import {
  formatInventoryChi,
  inventoryUnitWeightChi,
} from "../stock-weight";
import { filterStockRows } from "../stock-filter";
import type { ProductTypeOption, StockRow } from "../types";

const PAGE_SIZE = 10;

const PROCESSING_CLASS_OPTIONS = PRODUCT_CLASS_OPTIONS.filter((o) => o.value !== "ACCESSORY");

export function ProcessingStockPickerTable({
  rows,
  productTypes,
  onlyInStock,
  onPick,
  title,
  loading,
}: {
  rows: StockRow[];
  productTypes: ProductTypeOption[];
  onlyInStock: boolean;
  onPick: (skuId: string) => void;
  title?: string;
  loading?: boolean;
}) {
  const [query, setQuery] = useState("");
  const mspSkuIds = useMspSkuIdSearch(query, 300);
  const [brand, setBrand] = useState("");
  const [category, setCategory] = useState("");
  const [productTypeId, setProductTypeId] = useState("");
  const [metalClass, setMetalClass] = useState("");
  const [page, setPage] = useState(0);

  const baseRows = useMemo(
    () => (onlyInStock ? rows.filter((r) => r.quantity > 0) : rows),
    [rows, onlyInStock],
  );

  const brands = useMemo(
    () =>
      (Array.from(new Set(baseRows.map((r) => r.brandName).filter(Boolean))) as string[]).sort(
        (a, b) => a.localeCompare(b, "vi"),
      ),
    [baseRows],
  );

  const categories = useMemo(
    () =>
      Array.from(new Set(baseRows.map((r) => r.category).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, "vi"),
      ),
    [baseRows],
  );

  const filtered = useMemo(
    () =>
      filterStockRows(baseRows, {
        query,
        mspSkuIds,
        tab: onlyInStock ? "IN_STOCK" : "ALL",
        brand,
        category,
        productTypeId,
        metalClass,
      }),
    [baseRows, query, mspSkuIds, onlyInStock, brand, category, productTypeId, metalClass],
  );

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  return (
    <div className="space-y-3">
      {title ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[13px] font-semibold text-[var(--tlkv-text)]">{title}</p>
          {loading ? (
            <span className="text-[12px] text-[var(--tlkv-muted)]">Đang tải...</span>
          ) : (
            <span className="text-[12px] text-[var(--tlkv-muted)]">{rows.length} mã</span>
          )}
        </div>
      ) : null}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(0);
          }}
          placeholder="Tìm mã hàng, MSP, tên sản phẩm..."
          className="h-9 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
        />
        <select
          value={brand}
          onChange={(e) => {
            setBrand(e.target.value);
            setPage(0);
          }}
          className="h-9 rounded-lg border border-[var(--tlkv-line)] px-2.5 text-[13px]"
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
          className="h-9 rounded-lg border border-[var(--tlkv-line)] px-2.5 text-[13px]"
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
          className="h-9 rounded-lg border border-[var(--tlkv-line)] px-2.5 text-[13px]"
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
          className="h-9 rounded-lg border border-[var(--tlkv-line)] px-2.5 text-[13px]"
        >
          <option value="">Tất cả nhóm</option>
          {PROCESSING_CLASS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto rounded-lg border border-[var(--tlkv-line)]">
        <table className="w-full text-left text-[13px]">
          <thead className="bg-[var(--tlkv-bg)] text-[12px] text-[var(--tlkv-muted)]">
            <tr>
              <th className="px-3 py-2 font-medium">Mã hàng</th>
              <th className="px-3 py-2 font-medium">Tên sản phẩm</th>
              <th className="px-3 py-2 font-medium">Thương hiệu</th>
              <th className="px-3 py-2 font-medium">Danh mục</th>
              <th className="px-3 py-2 font-medium">Định lượng</th>
              <th className="px-3 py-2 font-medium">Tồn bán được</th>
              <th className="px-3 py-2 text-right font-medium">Chọn</th>
            </tr>
          </thead>
          <tbody>
            {pageRows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-[var(--tlkv-muted)]">
                  {loading ? "Đang tải..." : "Không có sản phẩm phù hợp."}
                </td>
              </tr>
            ) : (
              pageRows.map((s) => (
                <tr key={s.skuId} className="border-t border-[var(--tlkv-line)]">
                  <td className="px-3 py-2 font-semibold text-[var(--tlkv-red)]">{s.sku}</td>
                  <td className="px-3 py-2">{s.name}</td>
                  <td className="px-3 py-2 text-[var(--tlkv-muted)]">{s.brandName ?? "—"}</td>
                  <td className="px-3 py-2 text-[var(--tlkv-muted)]">{s.category}</td>
                  <td className="px-3 py-2 tabular-nums">
                    {formatInventoryChi(inventoryUnitWeightChi(s))}
                  </td>
                  <td className="px-3 py-2 tabular-nums">{s.quantity}</td>
                  <td className="px-3 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => onPick(s.skuId)}
                      className="inline-flex h-7 items-center gap-1 rounded border border-[var(--tlkv-line)] px-2 text-[12px] hover:bg-[var(--tlkv-bg)]"
                    >
                      <Plus size={12} /> Thêm
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-[12px] text-[var(--tlkv-muted)]">
        <p>
          Hiển thị {filtered.length === 0 ? 0 : safePage * PAGE_SIZE + 1} -{" "}
          {Math.min((safePage + 1) * PAGE_SIZE, filtered.length)} trong {filtered.length}
        </p>
        <div className="flex items-center gap-2">
          <span>
            Trang {safePage + 1} / {pageCount}
          </span>
          <button
            type="button"
            disabled={safePage === 0}
            onClick={() => setPage(safePage - 1)}
            className="h-8 rounded-lg border border-[var(--tlkv-line)] px-2.5 disabled:opacity-40"
          >
            Trước
          </button>
          <button
            type="button"
            disabled={safePage + 1 >= pageCount}
            onClick={() => setPage(safePage + 1)}
            className="h-8 rounded-lg border border-[var(--tlkv-line)] px-2.5 disabled:opacity-40"
          >
            Sau
          </button>
        </div>
      </div>
    </div>
  );
}