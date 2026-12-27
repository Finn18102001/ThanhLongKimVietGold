"use client";

import { useState } from "react";
import { formatDong } from "@/shared/lib/money";
import { ResultAlert, type ResultAlertModel } from "@/shared/ui/ResultAlert";
import { rejectGoldFundCashRequest } from "./actions";
import type { GoldFundPendingYc } from "./query";

export function GoldFundPendingYcPanel({
  initial,
  canMutate,
}: {
  initial: GoldFundPendingYc[];
  canMutate: boolean;
}) {
  const [rows, setRows] = useState(initial);
  const [reasonById, setReasonById] = useState<Record<string, string>>({});
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [alert, setAlert] = useState<ResultAlertModel | null>(null);

  if (rows.length === 0) return null;

  async function onCancel(row: GoldFundPendingYc) {
    const reason = (reasonById[row.id] ?? "").trim();
    if (!reason) {
      setAlert({
        tone: "error",
        title: "Thiếu lý do",
        reason: "Hủy yêu cầu bắt buộc nhập lý do.",
      });
      return;
    }
    setPendingId(row.id);
    const result = await rejectGoldFundCashRequest({ requestId: row.id, reason });
    setPendingId(null);
    if (!result.ok) {
      setAlert({
        tone: "error",
        title: "Không hủy được",
        reason: result.message,
      });
      return;
    }
    setRows((prev) => prev.filter((item) => item.id !== row.id));
    setAlert({
      tone: "success",
      title: "Đã hủy yêu cầu",
      reason: `${result.data.code} đã hủy.`,
    });
  }

  return (
    <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
      <h2 className="text-[15px] font-semibold">Yêu cầu thu / chi đang chờ</h2>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-left text-[13px]">
          <thead className="text-[12px] text-[var(--tlkv-muted)]">
            <tr className="border-b border-[var(--tlkv-line)]">
              <th className="py-2 pr-2 font-medium">Mã YC</th>
              <th className="py-2 pr-2 font-medium">Loại</th>
              <th className="py-2 pr-2 font-medium">Chứng từ</th>
              <th className="py-2 pr-2 font-medium">Khách hàng</th>
              <th className="py-2 pr-2 text-right font-medium">Số tiền</th>
              <th className="py-2 font-medium">Lý do hủy</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-[var(--tlkv-line)] last:border-b-0">
                <td className="py-2 pr-2 font-semibold text-[var(--tlkv-red)]">{row.code}</td>
                <td className="py-2 pr-2">{row.kind === "CHI" ? "Chi" : "Thu"}</td>
                <td className="py-2 pr-2">{row.sourceCode || "—"}</td>
                <td className="py-2 pr-2">{row.customerName || ""}</td>
                <td className="py-2 pr-2 text-right tabular-nums">{formatDong(row.amountDong)}</td>
                <td className="py-2">
                  {canMutate && row.canReject ? (
                    <div className="flex min-w-[220px] items-center gap-1.5">
                      <input
                        value={reasonById[row.id] ?? ""}
                        onChange={(event) =>
                          setReasonById((prev) => ({ ...prev, [row.id]: event.target.value }))
                        }
                        placeholder="Lý do hủy"
                        className="h-9 min-w-0 flex-1 rounded-lg border border-[var(--tlkv-line)] px-2 text-[12px] outline-none focus:border-[var(--tlkv-red)]"
                      />
                      <button
                        type="button"
                        disabled={pendingId === row.id}
                        onClick={() => void onCancel(row)}
                        className="h-9 shrink-0 rounded-lg bg-[var(--tlkv-red)] px-2.5 text-[12px] font-semibold text-white disabled:opacity-40"
                      >
                        Hủy YC
                      </button>
                    </div>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {alert ? (
        <ResultAlert alert={alert} onClose={() => setAlert(null)}>
          <button
            type="button"
            onClick={() => setAlert(null)}
            className={`h-10 rounded-lg px-4 text-[13px] font-semibold text-white ${
              alert.tone === "success" ? "bg-[var(--tlkv-green)]" : "bg-[var(--tlkv-red)]"
            }`}
          >
            Đã hiểu
          </button>
        </ResultAlert>
      ) : null}
    </section>
  );
}
