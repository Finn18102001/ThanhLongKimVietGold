"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { formatActionError } from "@/shared/lib/action-result";
import {
  confirmGoldFundAdjRequest,
  listGoldFundAdjRequests,
  rejectGoldFundAdjRequest,
} from "./actions";
import { mapGoldFundAdjError } from "./fundAdjErrors";
import type { FundAdjRequestRow } from "./types";

const OP_LABEL: Record<string, string> = {
  // CAPITAL_* chỉ còn lịch sử / auto khi confirm cấp — UI không tạo mới (P10-04 Q2-B).
  CAPITAL_IN: "Nạp vàng Admin (tự động)",
  CAPITAL_OUT: "Rút vàng Admin (lịch sử)",
  ALLOCATE_IN: "Cấp vàng NV",
  ALLOCATE_OUT: "Thu hồi vàng NV",
};

function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("vi-VN", { hour12: false });
}

export function FundAdjRequestCards({
  onConfirmed,
  refreshToken = 0,
}: {
  onConfirmed?: () => void;
  refreshToken?: number;
}) {
  const [items, setItems] = useState<FundAdjRequestRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const reload = useCallback(() => {
    startTransition(async () => {
      setError(null);
      const res = await listGoldFundAdjRequests({ status: "PENDING" });
      if (!res.ok) {
        setError(formatActionError(res.message, "Không tải yêu cầu +/-."));
        return;
      }
      setItems(res.data.items);
    });
  }, []);

  useEffect(() => {
    reload();
  }, [reload, refreshToken]);

  function onConfirm(row: FundAdjRequestRow) {
    startTransition(async () => {
      setError(null);
      setNotice(null);
      const res = await confirmGoldFundAdjRequest({ requestId: row.id });
      if (!res.ok) {
        // START - Cursor - P10-04 - 04/12/2026
        const msg = mapGoldFundAdjError(
          formatActionError(res.message, "Không xác nhận được."),
        );
        setError(msg);
        // Scroll banner vào view — raw EMP_* dễ bị bỏ sót trên card dài.
        requestAnimationFrame(() => {
          document.getElementById("fund-gold-adj-feedback")?.scrollIntoView({
            behavior: "smooth",
            block: "nearest",
          });
        });
        // END - Cursor - P10-04 - 04/12/2026
        return;
      }
      setNotice(`Đã xác nhận ${res.data.code}. Tồn quỹ vàng đã cập nhật.`);
      reload();
      onConfirmed?.();
    });
  }

  function onReject(row: FundAdjRequestRow) {
    startTransition(async () => {
      setError(null);
      setNotice(null);
      const res = await rejectGoldFundAdjRequest({
        requestId: row.id,
        reason: "Từ chối từ card Quỹ vàng",
      });
      if (!res.ok) {
        setError(formatActionError(res.message, "Không từ chối được."));
        return;
      }
      setNotice(`Đã từ chối ${res.data.code}.`);
      reload();
    });
  }

  if (!items.length && !error && !notice) {
    return null;
  }

  return (
    <section className="rounded-[12px] border border-[var(--tlkv-amber)] bg-[var(--tlkv-amber-soft)] p-4 shadow-[var(--tlkv-shadow)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[14px] font-semibold text-[var(--tlkv-amber)]">
            Yêu cầu +/- chờ xác nhận
          </h2>
          <p className="mt-1 text-[12px] text-[var(--tlkv-muted)]">
            Admin tạo yêu cầu. Chủ tài khoản Quỹ vàng xác nhận mới ghi sổ.
          </p>
        </div>
        <button
          type="button"
          onClick={reload}
          disabled={pending}
          className="h-9 rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[12px] font-medium disabled:opacity-40"
        >
          Làm mới
        </button>
      </div>
      {/* START - Cursor - P10-04 - 04/12/2026 */}
      <div id="fund-gold-adj-feedback" className="mt-2 space-y-2">
        {error ? (
          <p
            role="alert"
            className="rounded-lg border border-[var(--tlkv-red)] bg-white px-3 py-2 text-[13px] font-medium text-[var(--tlkv-red)]"
          >
            {error}
          </p>
        ) : null}
        {notice ? (
          <p className="rounded-lg border border-emerald-200 bg-white px-3 py-2 text-[13px] text-emerald-900">
            {notice}
          </p>
        ) : null}
      </div>
      {/* END - Cursor - P10-04 - 04/12/2026 */}
      <ul className="mt-3 space-y-3">
        {items.map((row) => (
          <li
            key={row.id}
            className="rounded-[10px] border border-[var(--tlkv-line)] bg-white p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-[13px] font-semibold">
                  {row.code} · {OP_LABEL[row.opType] ?? row.opType}
                </p>
                <p className="mt-1 text-[12px] text-[var(--tlkv-muted)]">
                  TK: {row.goldAccountCode ?? "—"}
                  {row.goldAccountName ? ` · ${row.goldAccountName}` : ""}
                </p>
              </div>
              <p className="text-[15px] font-semibold tabular-nums text-[var(--tlkv-red)]">
                {/* START - Cursor - fund-gold-batch-yc - 26/12/2026 */}
                SL {row.quantity ?? "—"}
                {(row.lines?.length ?? 0) > 1
                  ? ` · ${row.lines?.length} SKU`
                  : row.skuCode
                    ? ` · ${row.skuCode}`
                    : row.lines?.[0]?.skuCode
                      ? ` · ${row.lines[0].skuCode}`
                      : ""}
                {/* END - Cursor - fund-gold-batch-yc - 26/12/2026 */}
              </p>
            </div>
            <dl className="mt-3 grid gap-1 text-[12px] text-[var(--tlkv-muted)] sm:grid-cols-2">
              <div>
                <dt className="inline">Nội dung: </dt>
                <dd className="inline text-[var(--tlkv-ink)]">{row.content}</dd>
              </div>
              <div>
                <dt className="inline">Người tạo: </dt>
                <dd className="inline text-[var(--tlkv-ink)]">{row.createdByEmail}</dd>
              </div>
              <div>
                <dt className="inline">Thời điểm: </dt>
                <dd className="inline text-[var(--tlkv-ink)]">{formatWhen(row.createdAt)}</dd>
              </div>
              {row.reason ? (
                <div>
                  <dt className="inline">Lý do: </dt>
                  <dd className="inline text-[var(--tlkv-ink)]">{row.reason}</dd>
                </div>
              ) : null}
            </dl>
            {/* START - Cursor - fund-gold-batch-yc - 26/12/2026 */}
            {(row.lines?.length ?? 0) > 0 ? (
              <ul className="mt-3 max-h-48 space-y-1 overflow-y-auto text-[12px]">
                {row.lines?.map((line) => (
                  <li key={line.skuId} className="flex justify-between gap-3 tabular-nums">
                    <span className="min-w-0 truncate">
                      {line.skuCode ?? line.skuId}
                      {line.skuName ? ` · ${line.skuName}` : ""}
                    </span>
                    <span className="shrink-0 font-semibold">SL {line.quantity}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            {/* END - Cursor - fund-gold-batch-yc - 26/12/2026 */}
            {row.canConfirm ? (
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => onConfirm(row)}
                  className="h-9 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white disabled:opacity-40"
                >
                  Xác nhận
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => onReject(row)}
                  className="h-9 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium disabled:opacity-40"
                >
                  Từ chối
                </button>
              </div>
            ) : (
              <p className="mt-3 text-[12px] text-[var(--tlkv-muted)]">
                Đang chờ chủ tài khoản xác nhận.
              </p>
            )}
          </li>
        ))}
      </ul>
      {!items.length ? (
        <p className="mt-3 text-[13px] text-[var(--tlkv-muted)]">Không có yêu cầu chờ.</p>
      ) : null}
    </section>
  );
}
