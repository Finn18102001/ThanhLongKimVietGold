"use client";

import { useEffect, useState } from "react";
import { MagnifyingGlass } from "@phosphor-icons/react";

export type GoldSkuPickRow = {
  skuId: string;
  skuCode: string;
  skuName: string;
  quantity?: number;
  storeQuantity?: number;
};

/**
 * Reading this as: TLKV Quỹ vàng SKU picker - dense table + remote search
 * like Bán hàng catalog (not landing redesign).
 * VARIANCE 3 / MOTION 2 / DENSITY 8 - preserve admin tokens.
 */
export function GoldSkuPickTable({
  rows,
  selectedSkuId,
  onSelect,
  onSearch,
  disabled = false,
  qtyLabel = "Tồn",
  emptyText = "Không có SKU phù hợp.",
  searching = false,
  placeholder = "Tìm SKU / tên như Bán hàng…",
}: {
  rows: GoldSkuPickRow[];
  selectedSkuId: string;
  onSelect: (skuId: string) => void;
  /** Debounced remote search - same catalog scope as POS Bán hàng. */
  onSearch?: (query: string) => void;
  disabled?: boolean;
  qtyLabel?: string;
  emptyText?: string;
  searching?: boolean;
  placeholder?: string;
}) {
  const [query, setQuery] = useState("");

  // START - TLKV - debounce remote SKU search - 30/11/2026
  useEffect(() => {
    if (!onSearch) return;
    const t = window.setTimeout(() => onSearch(query), 280);
    return () => window.clearTimeout(t);
  }, [query, onSearch]);
  // END - TLKV - debounce remote SKU search - 30/11/2026

  return (
    <div
      className={`overflow-hidden rounded-lg border border-[var(--tlkv-line)] ${
        disabled ? "opacity-50" : ""
      }`}
    >
      <div className="flex items-center gap-2 border-b border-[var(--tlkv-line)] bg-[var(--tlkv-bg)] px-2.5 py-2">
        <MagnifyingGlass size={14} className="shrink-0 text-[var(--tlkv-muted)]" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          disabled={disabled}
          placeholder={placeholder}
          className="h-8 w-full bg-transparent text-[13px] outline-none placeholder:text-[var(--tlkv-muted)]"
        />
        {searching ? (
          <span className="shrink-0 text-[11px] text-[var(--tlkv-muted)]">Đang tìm…</span>
        ) : null}
      </div>
      <div className="max-h-52 overflow-auto">
        <table className="w-full text-left text-[12px]">
          <thead className="sticky top-0 bg-white text-[11px] font-medium text-[var(--tlkv-muted)]">
            <tr className="border-b border-[var(--tlkv-line)]">
              <th className="px-2.5 py-1.5 font-medium">SKU</th>
              <th className="px-2.5 py-1.5 font-medium">Tên</th>
              <th className="px-2.5 py-1.5 text-right font-medium">{qtyLabel}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={3} className="px-2.5 py-6 text-center text-[var(--tlkv-muted)]">
                  {emptyText}
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const active = row.skuId === selectedSkuId;
                const qty =
                  row.quantity != null
                    ? row.quantity
                    : row.storeQuantity != null
                      ? row.storeQuantity
                      : null;
                return (
                  <tr
                    key={row.skuId}
                    className={`cursor-pointer border-b border-[var(--tlkv-line)] last:border-b-0 ${
                      active
                        ? "bg-[var(--tlkv-red-soft)] text-[var(--tlkv-red)]"
                        : "hover:bg-[var(--tlkv-bg)]"
                    }`}
                    onClick={() => {
                      if (!disabled) onSelect(row.skuId);
                    }}
                  >
                    <td className="px-2.5 py-2 font-semibold tabular-nums">{row.skuCode}</td>
                    <td className="px-2.5 py-2">{row.skuName}</td>
                    <td className="px-2.5 py-2 text-right tabular-nums">
                      {qty != null ? qty.toLocaleString("vi-VN") : "-"}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      {selectedSkuId ? (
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
