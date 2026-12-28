"use client";

import { useMemo, useState, useTransition } from "react";
import { DownloadSimple } from "@phosphor-icons/react";
import { formatViDateTime } from "@/shared/lib/datetime";
import { ResultAlert, type ResultAlertModel } from "@/shared/ui/ResultAlert";
import { listProcessingHistory } from "../processing-actions";
import { downloadProcessingHistoryExcel } from "../processing-history-export";
import {
  PROCESSING_STATUS_LABEL,
  type ProcessingHistoryRow,
  type ProcessingOrderStatus,
} from "../processing-types";

function fmtChi(v: number): string {
  return `${Number(v.toFixed(4))} chỉ`;
}

export function ProcessingHistoryWorkspace({
  initialItems,
  initialTotal,
  scope,
  title,
  excelFilePrefix,
}: {
  initialItems: ProcessingHistoryRow[];
  initialTotal: number;
  scope: "ADMIN" | "FACILITY";
  title: string;
  excelFilePrefix: string;
}) {
  const [items, setItems] = useState(initialItems);
  const [total, setTotal] = useState(initialTotal);
  const [statusFilter, setStatusFilter] = useState<"" | ProcessingOrderStatus>("");
  const [alert, setAlert] = useState<ResultAlertModel | null>(null);
  const [pending, startTransition] = useTransition();
  const [exporting, setExporting] = useState(false);

  const filtered = useMemo(
    () => items.filter((o) => !statusFilter || o.status === statusFilter),
    [items, statusFilter],
  );

  function reload() {
    startTransition(async () => {
      const res = await listProcessingHistory({
        status: statusFilter,
        limit: 500,
        offset: 0,
        scope,
      });
      if (!res.ok) {
        setAlert({ tone: "error", title: "Không tải được lịch sử", reason: res.message });
        return;
      }
      setItems(res.data.items);
      setTotal(res.data.total);
    });
  }

  async function exportExcel() {
    setExporting(true);
    try {
      const res = await listProcessingHistory({
        status: statusFilter,
        limit: 500,
        offset: 0,
        scope,
      });
      if (!res.ok) {
        setAlert({ tone: "error", title: "Không xuất được Excel", reason: res.message });
        return;
      }
      await downloadProcessingHistoryExcel(res.data.items, excelFilePrefix);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-4">
      {alert ? <ResultAlert alert={alert} onClose={() => setAlert(null)} /> : null}
      <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-[18px] font-semibold">{title}</h1>
            <p className="text-[12px] text-[var(--tlkv-muted)]">
              {total} phiếu · hiển thị {filtered.length}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as "" | ProcessingOrderStatus)}
              className="h-9 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            >
              <option value="">Tất cả trạng thái</option>
              <option value="AT_FACILITY">Đang ở xưởng</option>
              <option value="PENDING_INBOUND">Chờ nhập kho</option>
              <option value="CLOSED">Đã nhập trả</option>
              <option value="VOIDED">Đã hủy</option>
              <option value="OPEN">Đang gia công (cũ)</option>
            </select>
            <button
              type="button"
              disabled={pending}
              onClick={reload}
              className="h-9 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] font-medium"
            >
              Tải lại
            </button>
            <button
              type="button"
              disabled={exporting}
              onClick={() => void exportExcel()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--tlkv-red)] px-3 text-[13px] font-semibold text-white disabled:opacity-50"
            >
              <DownloadSimple size={16} /> Xuất Excel
            </button>
          </div>
        </div>

        <table className="mt-4 w-full text-left text-[13px]">
          <thead className="text-[12px] text-[var(--tlkv-muted)]">
            <tr className="border-b border-[var(--tlkv-line)]">
              <th className="py-2 font-medium">Mã phiếu</th>
              <th className="py-2 font-medium">Trạng thái</th>
              <th className="py-2 font-medium">Cơ sở xuất</th>
              <th className="py-2 font-medium">Cơ sở nhập</th>
              <th className="py-2 font-medium">Xuất</th>
              <th className="py-2 font-medium">Nhập trả</th>
              <th className="py-2 font-medium">Tiếp nhận xưởng</th>
              <th className="py-2 font-medium">Thời gian</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-6 text-[var(--tlkv-muted)]">
                  Chưa có dữ liệu.
                </td>
              </tr>
            ) : (
              filtered.map((o) => (
                <tr key={o.id} className="border-b border-[var(--tlkv-line)] last:border-b-0">
                  <td className="py-2 font-semibold text-[var(--tlkv-red)]">{o.gcNo}</td>
                  <td className="py-2">{PROCESSING_STATUS_LABEL[o.status]}</td>
                  <td className="py-2">{o.sourceBranchName ?? "-"}</td>
                  <td className="py-2">{o.targetBranchName ?? "-"}</td>
                  <td className="py-2 tabular-nums">
                    {o.totalOutQty} SP · {fmtChi(o.totalOutChi)}
                  </td>
                  <td className="py-2 tabular-nums">
                    {o.status === "CLOSED"
                      ? `${o.totalReturnQty} SP · ${fmtChi(o.totalReturnChi)}`
                      : "-"}
                  </td>
                  <td className="py-2 text-[12px]">
                    {o.facilityReceiverFullName ?? o.facilityReceiverEmail ?? "-"}
                  </td>
                  <td className="py-2 text-[12px] text-[var(--tlkv-muted)]">
                    {formatViDateTime(o.createdAt)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}