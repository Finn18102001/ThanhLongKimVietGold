"use client";

import { useEffect, useMemo, useState } from "react";
import { MagnifyingGlass } from "@phosphor-icons/react";
import type { StockRow } from "../types";

const PAGE_SIZES = [5, 10, 20] as const;

/**
 * Catalog SKU picker for receive «Sản phẩm có sẵn»: table + filter + pagination.
 * Selection only — receive business rules stay in ReceiveForm.
 */
export function CatalogSkuPicker({
  rows,
  value,
  onChange,
  name = "sku_id",
  required = true,
}: {
  rows: StockRow[];
  value: string;
  onChange: (skuId: string) => void;
  name?: string;
  required?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [pageSize, setPageSize] = useState<(typeof PAGE_SIZES)[number]>(10);
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) => {
      const hay = [row.sku, row.name, row.brandName ?? "", row.category ?? ""]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [rows, query]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const offset = (safePage - 1) * pageSize;
  const pageRows = filtered.slice(offset, offset + pageSize);
  const fromRow = filtered.length === 0 ? 0 : offset + 1;
  const toRow = Math.min(offset + pageRows.length, filtered.length);

  useEffect(() => {
    setPage(1);
  }, [query, pageSize]);

  useEffect(() => {
    if (value && filtered.some((row) => row.skuId === value)) return;
    const next = filtered[0]?.skuId ?? "";
    if (next !== value) onChange(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only re-pick when filter result or value changes
  }, [filtered, value]);

  return (
    <div className="sm:col-span-2">
      <input type="hidden" name={name} value={value} required={required || undefined} />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm font-medium">Mã hàng</p>
        <label className="relative w-full max-w-sm">
          <MagnifyingGlass
            size={14}
            className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[var(--tlkv-faint)]"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Lọc mã, tên, thương hiệu…"
            className="h-9 w-full rounded-lg border border-[var(--tlkv-line)] bg-white pr-3 pl-8 text-[12px] outline-none focus:border-[var(--tlkv-red)]"
          />
        </label>
      </div>

      <div className="mt-2 overflow-x-auto rounded-lg border border-[var(--tlkv-line)]">
        <table className="min-w-full text-left text-[12px]">
          <thead className="bg-[var(--tlkv-bg)] text-[11px] text-[var(--tlkv-muted)]">
            <tr>
              <th className="px-3 py-2 font-medium">Mã hàng</th>
              <th className="px-3 py-2 font-medium">Tên</th>
              <th className="px-3 py-2 font-medium">Thương hiệu</th>
              <th className="px-3 py-2 font-medium tabular-nums">Tồn</th>
            </tr>
          </thead>
          <tbody>
            {pageRows.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-3 py-6 text-center text-[var(--tlkv-muted)]">
                  Không có mã hàng khớp bộ lọc.
                </td>
              </tr>
            ) : (
              pageRows.map((row) => {
                const active = row.skuId === value;
                return (
                  <tr
                    key={row.skuId}
                    onClick={() => onChange(row.skuId)}
                    className={`cursor-pointer border-t border-[var(--tlkv-line)] ${
                      active
                        ? "bg-[var(--tlkv-red-soft)]/50"
                        : "hover:bg-[var(--tlkv-bg)]"
                    }`}
                  >
                    <td className="px-3 py-2 font-semibold tabular-nums">{row.sku}</td>
                    <td className="px-3 py-2">{row.name}</td>
                    <td className="px-3 py-2 text-[var(--tlkv-muted)]">
                      {row.brandName || "—"}
                    </td>
                    <td className="px-3 py-2 tabular-nums">{row.quantity}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--tlkv-muted)]">
        <p>
          {filtered.length === 0
            ? "0 sản phẩm"
            : `${fromRow}-${toRow} / ${filtered.length} sản phẩm`}
          {value ? (
            <span className="ml-2 text-[var(--tlkv-text)]">
              · Đã chọn:{" "}
              <span className="font-semibold">
                {rows.find((r) => r.skuId === value)?.sku ?? "—"}
              </span>
            </span>
          ) : null}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={pageSize}
            onChange={(e) => setPageSize(Number(e.target.value) as (typeof PAGE_SIZES)[number])}
            aria-label="Số dòng mỗi trang"
            className="h-8 rounded-md border border-[var(--tlkv-line)] bg-white px-2 text-[12px]"
          >
            {PAGE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size}/trang
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="h-8 rounded-md border border-[var(--tlkv-line)] px-2.5 disabled:opacity-40"
          >
            Trước
          </button>
          <span className="tabular-nums">
            {safePage}/{pageCount}
          </span>
          <button
            type="button"
            disabled={safePage >= pageCount}
            onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
            className="h-8 rounded-md border border-[var(--tlkv-line)] px-2.5 disabled:opacity-40"
          >
            Sau
          </button>
        </div>
      </div>
    </div>
  );
}
