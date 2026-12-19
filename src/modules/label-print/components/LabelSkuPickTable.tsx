"use client";

import { useEffect, useMemo, useState } from "react";
import { MagnifyingGlass } from "@phosphor-icons/react";
import { metalClassLabel } from "@/shared/lib/metal-class";
import type { LabelSkuOption } from "../types";

const PAGE_SIZES = [8, 15, 30] as const;

/**
 * In tem «Thông tin in» — chọn SKU bằng bảng + search/filter (thay dropdown).
 * Chỉ chọn hàng; mint MSP / in vẫn ở LabelPrintWorkspace.
 */
export function LabelSkuPickTable({
  rows,
  selectedSkuId,
  onSelect,
  emptyText = "Không có SKU khớp bộ lọc.",
}: {
  rows: LabelSkuOption[];
  selectedSkuId: string;
  onSelect: (skuId: string) => void;
  emptyText?: string;
}) {
  const [query, setQuery] = useState("");
  const [brandFilter, setBrandFilter] = useState("");
  const [pageSize, setPageSize] = useState<(typeof PAGE_SIZES)[number]>(8);
  const [page, setPage] = useState(0);

  const brands = useMemo(
    () =>
      Array.from(
        new Set(rows.map((row) => row.brandName).filter((name): name is string => Boolean(name))),
      ).sort((a, b) => a.localeCompare(b, "vi")),
    [rows],
  );
  const hasNoBrand = useMemo(() => rows.some((row) => !row.brandName), [rows]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (selectedSkuId && row.skuId === selectedSkuId) return true;
      if (brandFilter === "__none__" && row.brandName) return false;
      if (brandFilter && brandFilter !== "__none__" && row.brandName !== brandFilter) return false;
      if (!q) return true;
      const hay = [
        row.sku,
        row.name,
        row.brandName ?? "",
        row.category ?? "",
        metalClassLabel(row.metalClass),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [rows, query, brandFilter, selectedSkuId]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = filtered.slice(safePage * pageSize, safePage * pageSize + pageSize);

  useEffect(() => {
    setPage(0);
  }, [query, brandFilter, pageSize, rows]);

  const selected = rows.find((row) => row.skuId === selectedSkuId) ?? null;

  return (
    <div className="sm:col-span-2">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <p className="text-[12px] text-[var(--tlkv-muted)]">Sản phẩm (SKU)</p>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:max-w-none sm:flex-1 sm:justify-end">
          <label className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <MagnifyingGlass
              size={14}
              className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[var(--tlkv-faint)]"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm mã, tên, thương hiệu, danh mục…"
              className="h-9 w-full rounded-lg border border-[var(--tlkv-line)] bg-white pr-3 pl-8 text-[12px] outline-none focus:border-[var(--tlkv-red)]"
            />
          </label>
          <select
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
            aria-label="Lọc thương hiệu"
            className="h-9 rounded-lg border border-[var(--tlkv-line)] px-2.5 text-[12px] text-[var(--tlkv-text)]"
          >
            <option value="">Tất cả thương hiệu</option>
            {brands.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
            {hasNoBrand ? <option value="__none__">Không thương hiệu</option> : null}
          </select>
        </div>
      </div>

      <div className="mt-2 overflow-hidden rounded-lg border border-[var(--tlkv-line)]">
        {/* START - Cursor - label-print-ui-cleanup - 19/12/2026 */}
        <div className="max-h-64 overflow-y-auto overflow-x-hidden">
          <table className="w-full table-fixed text-left text-[12px]">
            <thead className="sticky top-0 z-[1] bg-[var(--tlkv-bg)] text-[11px] font-medium text-[var(--tlkv-muted)]">
              <tr className="border-b border-[var(--tlkv-line)]">
                <th className="w-[26%] px-2 py-2 font-medium">Mã hàng</th>
                <th className="w-[26%] px-2 py-2 font-medium">Tên</th>
                <th className="w-[19%] px-2 py-2 font-medium">Thương hiệu</th>
                <th className="w-[19%] px-2 py-2 font-medium">Danh mục</th>
                <th className="w-[10%] px-2 py-2 text-right font-medium">Tồn</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-2.5 py-6 text-center text-[var(--tlkv-muted)]">
                    {emptyText}
                  </td>
                </tr>
              ) : (
                pageRows.map((row) => {
                  const active = row.skuId === selectedSkuId;
                  return (
                    <tr
                      key={row.skuId}
                      onClick={() => onSelect(row.skuId)}
                      className={`cursor-pointer border-b border-[var(--tlkv-line)] last:border-b-0 ${
                        active
                          ? "bg-[var(--tlkv-red-soft)] text-[var(--tlkv-red)]"
                          : "hover:bg-[var(--tlkv-bg)]"
                      }`}
                    >
                      <td className="truncate px-2 py-2 font-semibold tabular-nums" title={row.sku}>
                        {row.sku}
                      </td>
                      <td className="truncate px-2 py-2 text-[var(--tlkv-text)]" title={row.name}>
                        {row.name}
                      </td>
                      <td
                        className="truncate px-2 py-2 text-[var(--tlkv-muted)]"
                        title={row.brandName || ""}
                      >
                        {row.brandName || "-"}
                      </td>
                      <td
                        className="truncate px-2 py-2 text-[var(--tlkv-muted)]"
                        title={row.category || ""}
                      >
                        {row.category || "-"}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums text-[var(--tlkv-text)]">
                        {row.stockQty.toLocaleString("vi-VN")}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {/* END - Cursor - label-print-ui-cleanup - 19/12/2026 */}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--tlkv-line)] bg-[var(--tlkv-bg)] px-2.5 py-1.5 text-[11.5px] text-[var(--tlkv-muted)]">
          <p>
            {selected ? (
              <>
                Đã chọn:{" "}
                <span className="font-medium text-[var(--tlkv-text)]">
                  {selected.sku} · {selected.name}
                </span>
                <button
                  type="button"
                  onClick={() => onSelect("")}
                  className="ml-2 font-medium text-[var(--tlkv-red)] hover:underline"
                >
                  Bỏ chọn
                </button>
              </>
            ) : (
              "Chưa chọn sản phẩm"
            )}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <span>
              {filtered.length === 0
                ? "0"
                : `${safePage * pageSize + 1}–${Math.min((safePage + 1) * pageSize, filtered.length)}`}{" "}
              / {filtered.length}
            </span>
            <select
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value) as (typeof PAGE_SIZES)[number])}
              aria-label="Số dòng mỗi trang"
              className="h-7 rounded-md border border-[var(--tlkv-line)] bg-white px-1.5 text-[11px]"
            >
              {PAGE_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size}/trang
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={safePage <= 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="h-7 rounded-md border border-[var(--tlkv-line)] bg-white px-2 font-medium disabled:opacity-40"
            >
              Trước
            </button>
            <button
              type="button"
              disabled={safePage >= pageCount - 1}
              onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
              className="h-7 rounded-md border border-[var(--tlkv-line)] bg-white px-2 font-medium disabled:opacity-40"
            >
              Sau
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
