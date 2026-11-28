"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { formatDong } from "@/shared/lib/money";
import { formatActionError } from "@/shared/lib/action-result";
import {
  confirmCashFundAdjRequest,
  listCashFundAdjRequests,
  rejectCashFundAdjRequest,
} from "./actions";
import { formatMoneyKind } from "./money-kind";
import type { FundAdjRequestRow } from "./types";

const OP_LABEL: Record<string, string> = {
  CAPITAL_IN: "Nạp vốn Quỹ Admin",
  CAPITAL_OUT: "Rút vốn Quỹ Admin",
  ALLOCATE_IN: "Cộng tiền NV",
  ALLOCATE_OUT: "Thu hồi tiền NV",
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
  /** Tăng sau khi Admin tạo yêu cầu để card load lại. */
  refreshToken?: number;
}) {
  const [items, setItems] = useState<FundAdjRequestRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const reload = useCallback(() => {
    startTransition(async () => {
      setError(null);
      const res = await listCashFundAdjRequests({ status: "PENDING" });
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
      const res = await confirmCashFundAdjRequest({ requestId: row.id });
      if (!res.ok) {
        setError(formatActionError(res.message, "Không xác nhận được."));
        return;
      }
      setNotice(`Đã xác nhận ${res.data.code}. Số dư đã cập nhật.`);
      reload();
      onConfirmed?.();
    });
  }

  function onReject(row: FundAdjRequestRow) {
    startTransition(async () => {
      setError(null);
      setNotice(null);
      const res = await rejectCashFundAdjRequest({
        requestId: row.id,
        reason: "Từ chối từ card Quỹ tiền",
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
            Admin tạo yêu cầu. Chủ tài khoản Quỹ tiền xác nhận mới ghi sổ.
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
      {error ? <p className="mt-2 text-[13px] text-[var(--tlkv-red)]">{error}</p> : null}
      {notice ? (
        <p className="mt-2 rounded-lg bg-white/80 px-3 py-2 text-[13px]">{notice}</p>
      ) : null}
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
                  TK: {row.cashAccountCode ?? "—"}
                  {row.cashAccountName ? ` · ${row.cashAccountName}` : ""}
                </p>
              </div>
              <p className="text-[15px] font-semibold tabular-nums text-[var(--tlkv-red)]">
                {row.amountDong != null ? formatDong(row.amountDong) : "—"}
                {row.moneyKind ? ` · ${formatMoneyKind(row.moneyKind)}` : ""}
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
