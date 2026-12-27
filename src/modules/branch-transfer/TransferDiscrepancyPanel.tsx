"use client";

import { useState, useTransition } from "react";
import { formatActionError } from "@/shared/lib/action-result";
import { formatViDateTime } from "@/shared/lib/datetime";
import { ResultAlert, type ResultAlertModel } from "@/shared/ui/ResultAlert";
import { resolveTransferDiscrepancy } from "./actions";
import type { TransferDiscrepancy } from "./types";

export function TransferDiscrepancyPanel({
  items,
  canResolve,
}: {
  items: TransferDiscrepancy[];
  canResolve: boolean;
}) {
  const [rows, setRows] = useState(items);
  const [reason, setReason] = useState("");
  const [alert, setAlert] = useState<ResultAlertModel | null>(null);
  const [pending, startTransition] = useTransition();

  function resolve(id: string, resolution: "FOUND" | "RETURN_SENDER" | "WRITE_OFF") {
    startTransition(async () => {
      const result = await resolveTransferDiscrepancy({ id, resolution, reason });
      if (!result.ok) {
        setAlert({
          tone: "error",
          title: "Không giải quyết được phiếu lệch",
          reason: formatActionError(result.message, "Không giải quyết được phiếu lệch"),
        });
        return;
      }
      setRows((prev) => prev.map((row) => (row.id === id ? { ...row, status: "RESOLVED", resolution } : row)));
      setAlert({ tone: "success", title: "Đã giải quyết phiếu lệch", reason: resolution });
    });
  }

  return (
    <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
      <h2 className="text-[15px] font-semibold">Kiểm tra lệch</h2>
      {alert ? <ResultAlert alert={alert} onClose={() => setAlert(null)} /> : null}
      {canResolve ? (
        <label className="mt-3 block text-[13px]">
          Lý do
          <input
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3"
          />
        </label>
      ) : null}
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-[13px]">
          <thead className="text-[12px] text-[var(--tlkv-muted)]">
            <tr className="border-b border-[var(--tlkv-line)]">
              <th className="py-2 pr-3 font-medium">Phiếu lệch</th>
              <th className="py-2 pr-3 font-medium">Luân chuyển</th>
              <th className="py-2 pr-3 font-medium">MSP</th>
              <th className="py-2 pr-3 font-medium">Từ → đến</th>
              <th className="py-2 pr-3 font-medium">Trạng thái</th>
              <th className="py-2 font-medium">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-[var(--tlkv-muted)]">
                  Không có phiếu lệch.
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id} className="border-b border-[var(--tlkv-line)]">
                  <td className="py-2 pr-3 font-mono text-[12px]">{row.code}</td>
                  <td className="py-2 pr-3">{row.docNo}</td>
                  <td className="py-2 pr-3">{row.msp ?? `SL ${row.quantity}`}</td>
                  <td className="py-2 pr-3">
                    {row.fromBranchName} → {row.toBranchName}
                  </td>
                  <td className="py-2 pr-3">
                    {row.status === "OPEN" ? "Đang kiểm tra lệch" : row.resolution ?? row.status}
                    <span className="block text-[12px] text-[var(--tlkv-muted)]">{formatViDateTime(row.createdAt)}</span>
                  </td>
                  <td className="py-2">
                    {canResolve && row.status === "OPEN" ? (
                      <div className="flex flex-wrap gap-1">
                        <button type="button" disabled={pending} className="h-8 rounded-md border px-2 text-[12px]" onClick={() => resolve(row.id, "FOUND")}>
                          Đã tìm thấy
                        </button>
                        <button type="button" disabled={pending} className="h-8 rounded-md border px-2 text-[12px]" onClick={() => resolve(row.id, "RETURN_SENDER")}>
                          Hoàn cơ sở gửi
                        </button>
                        <button type="button" disabled={pending} className="h-8 rounded-md border px-2 text-[12px]" onClick={() => resolve(row.id, "WRITE_OFF")}>
                          Xuất hủy
                        </button>
                      </div>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
