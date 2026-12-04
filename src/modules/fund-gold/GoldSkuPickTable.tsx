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
  placeholder = "Tìm SKU / tên như Bán hàng…",
}: {
  rows: GoldSkuPickRow[];
  /** Single-select (Nạp/rút / CTCV đơn). Ignored when `multi`. */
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

  useEffect(() => {
    if (!onSearch) return;
    const t = window.setTimeout(() => onSearch(query), 280);
    return () => window.clearTimeout(t);
  }, [query, onSearch]);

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
      <div className="max-h-56 overflow-auto">
        <table className="w-full text-left text-[12px]">
          <thead className="sticky top-0 bg-white text-[11px] font-medium text-[var(--tlkv-muted)]">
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
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={multi ? 5 : 3}
                  className="px-2.5 py-6 text-center text-[var(--tlkv-muted)]"
                >
                  {emptyText}
                </td>
              </tr>
            ) : (
              rows.map((row) => {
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
