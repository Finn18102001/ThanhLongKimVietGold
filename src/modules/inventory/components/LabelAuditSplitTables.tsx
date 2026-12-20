"use client";

// START - Cursor - label-audit-split - 20/12/2026
import { useState } from "react";
import { X } from "@phosphor-icons/react";
import {
  LINE_STATUS_LABEL,
  formatWeightChi,
  type StockCountLine,
  type StockCountLineStatus,
} from "../count-types";

const PAGE_SIZES = [10, 20, 50] as const;
type PageSize = (typeof PAGE_SIZES)[number];

export function LineBadge({ status }: { status: StockCountLineStatus }) {
  const tone =
    status === "MATCH"
      ? "text-[var(--tlkv-green)]"
      : status === "EXCESS"
        ? "text-[var(--tlkv-amber)]"
        : status === "LACK"
          ? "text-[var(--tlkv-red)]"
          : "text-[var(--tlkv-muted)]";
  return <span className={`text-[12px] font-semibold ${tone}`}>{LINE_STATUS_LABEL[status]}</span>;
}

/** Kiểm kê tem: 2 bảng song song (chưa quét | đã quét). Thứ tự đã quét = mới quét trước. */
export function LabelAuditSplitTables({
  unscanned,
  scanned,
  canEdit,
  onSaveActual,
  onUnmark,
}: {
  unscanned: StockCountLine[];
  scanned: StockCountLine[];
  canEdit: boolean;
  onSaveActual: (line: StockCountLine, value: number) => void;
  onUnmark: (skuId: string) => void;
}) {
  return (
    <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
      <AuditTable
        title="Chưa quét"
        rows={unscanned}
        emptyText="Đã quét hết các mã trong bộ lọc."
        canEdit={canEdit}
        onSaveActual={onSaveActual}
      />
      <AuditTable
        title="Đã quét (đã in tem)"
        rows={scanned}
        emptyText="Chưa quét mã nào."
        canEdit={canEdit}
        onSaveActual={onSaveActual}
        onUnmark={onUnmark}
        highlight
        resetOnGrow
      />
    </div>
  );
}

function AuditTable({
  title,
  rows,
  emptyText,
  canEdit,
  onSaveActual,
  onUnmark,
  highlight = false,
  resetOnGrow = false,
}: {
  title: string;
  rows: StockCountLine[];
  emptyText: string;
  canEdit: boolean;
  onSaveActual: (line: StockCountLine, value: number) => void;
  onUnmark?: (skuId: string) => void;
  highlight?: boolean;
  resetOnGrow?: boolean;
}) {
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState<PageSize>(10);
  const [seenCount, setSeenCount] = useState(rows.length);
  if (seenCount !== rows.length) {
    setSeenCount(rows.length);
    if (resetOnGrow && rows.length > seenCount) setPage(0);
  }

  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = rows.slice(safePage * pageSize, safePage * pageSize + pageSize);
  const from = rows.length === 0 ? 0 : safePage * pageSize + 1;
  const to = Math.min((safePage + 1) * pageSize, rows.length);

  return (
    <div
      className={`flex min-w-0 flex-col overflow-hidden rounded-[12px] border ${
        highlight ? "border-[var(--tlkv-red)]/40" : "border-[var(--tlkv-line)]"
      }`}
    >
      <div
        className={`flex items-center justify-between gap-2 border-b border-[var(--tlkv-line)] px-3 py-2.5 ${
          highlight ? "bg-[var(--tlkv-red-soft)]" : "bg-[var(--tlkv-bg)]"
        }`}
      >
        <h3
          className={`text-[13px] font-semibold ${
            highlight ? "text-[var(--tlkv-red)]" : "text-[var(--tlkv-text)]"
          }`}
        >
          {title}
        </h3>
        <span
          className={`rounded-full bg-white px-2.5 py-0.5 text-[12px] font-semibold tabular-nums ${
            highlight ? "text-[var(--tlkv-red)]" : "text-[var(--tlkv-text)]"
          }`}
        >
          {rows.length.toLocaleString("vi-VN")}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] table-fixed text-left text-[12.5px]">
          <thead className="text-[11.5px] text-[var(--tlkv-muted)]">
            <tr className="border-b border-[var(--tlkv-line)]">
              <th className="w-[22%] px-3 py-2 font-medium">Mã hàng</th>
              <th className="w-[32%] px-3 py-2 font-medium">Tên sản phẩm</th>
              <th className="w-[11%] px-3 py-2 text-right font-medium">Tồn HT</th>
              <th className="w-[15%] px-3 py-2 font-medium">Thực tế</th>
              <th className="w-[20%] px-3 py-2 font-medium">Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {pageRows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-8 text-center text-[var(--tlkv-muted)]">
                  {emptyText}
                </td>
              </tr>
            ) : (
              pageRows.map((line) => (
                <tr
                  key={line.id}
                  className="border-b border-[var(--tlkv-line)] last:border-b-0 hover:bg-[var(--tlkv-bg)]/60"
                >
                  <td className="truncate px-3 py-2 font-semibold text-[var(--tlkv-red)]" title={line.sku}>
                    {line.sku}
                  </td>
                  <td className="px-3 py-2">
                    <p className="truncate font-medium" title={line.name}>
                      {line.name}
                    </p>
                    <p className="truncate text-[11px] text-[var(--tlkv-muted)]">
                      {line.brandName || "Không brand"} · {formatWeightChi(line.weightChi)}
                    </p>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{line.systemQty}</td>
                  <td className="px-3 py-2">
                    {canEdit ? (
                      <input
                        type="number"
                        min={0}
                        key={`${line.id}-${line.actualQty ?? "empty"}`}
                        defaultValue={line.actualQty ?? ""}
                        onBlur={(event) => {
                          const value = Number(event.target.value);
                          if (event.target.value.trim() === "" || Number.isNaN(value) || value < 0) return;
                          if (line.actualQty != null && value === line.actualQty) return;
                          onSaveActual(line, value);
                        }}
                        aria-label={`Thực tế ${line.sku}`}
                        className="h-8 w-full max-w-[72px] rounded-md border border-[var(--tlkv-line)] px-2 tabular-nums outline-none focus:border-[var(--tlkv-red)]"
                      />
                    ) : (
                      <span className="tabular-nums">{line.actualQty ?? "-"}</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-col items-start gap-1">
                      <LineBadge status={line.lineStatus} />
                      {onUnmark ? (
                        <button
                          type="button"
                          onClick={() => onUnmark(line.skuId)}
                          className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-[var(--tlkv-red)]/40 bg-white px-2 py-1 text-[11.5px] font-semibold text-[var(--tlkv-red)] transition-colors hover:border-[var(--tlkv-red)] hover:bg-[var(--tlkv-red-soft)] active:scale-[0.98]"
                        >
                          <X size={12} weight="bold" />
                          Bỏ đánh dấu
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-[var(--tlkv-line)] px-3 py-2 text-[12px] text-[var(--tlkv-muted)]">
        <span className="tabular-nums">
          {from}-{to} / {rows.length}
        </span>
        <div className="flex items-center gap-1.5">
          <select
            value={pageSize}
            onChange={(event) => {
              setPageSize(Number(event.target.value) as PageSize);
              setPage(0);
            }}
            aria-label={`Số dòng mỗi trang (${title})`}
            className="h-8 rounded-lg border border-[var(--tlkv-line)] bg-white px-2"
          >
            {PAGE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size}/trang
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={safePage === 0}
            onClick={() => setPage(safePage - 1)}
            className="h-8 rounded-lg border border-[var(--tlkv-line)] bg-white px-2 disabled:opacity-40"
          >
            Trước
          </button>
          <span className="tabular-nums">
            {safePage + 1}/{pageCount}
          </span>
          <button
            type="button"
            disabled={safePage + 1 >= pageCount}
            onClick={() => setPage(safePage + 1)}
            className="h-8 rounded-lg border border-[var(--tlkv-line)] bg-white px-2 disabled:opacity-40"
          >
            Sau
          </button>
        </div>
      </div>
    </div>
  );
}
// END - Cursor - label-audit-split - 20/12/2026
