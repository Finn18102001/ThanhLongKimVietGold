"use client";

import { useMemo } from "react";
import { formatDong } from "@/shared/lib/money";
import type {
  CashRequestListPage,
  CashTransferListPage,
  EmployeeCashAccount,
  EmployeeCashLedgerPage,
} from "./types";

function startOfLocalDay(d = new Date()): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
}

// START - Cursor - P23 - 25/12/2026
/**
 * NV Quỹ tiền (QT không phải quỹ chính/phụ): chỉ Ca/Lịch sử.
 * Xác nhận YC vẫn ở Bán hàng / Mua vào (CashRequestCards).
 */
export function CashFundClerkWorkspace({
  account,
  initialLedger,
}: {
  account: EmployeeCashAccount | null;
  initialRequests: CashRequestListPage;
  initialTransfers: CashTransferListPage;
  initialLedger: EmployeeCashLedgerPage;
  canAct: boolean;
  canTransfer: boolean;
  queueKind?: "THU" | "CHI" | "BOTH";
}) {
// END - Cursor - P23 - 25/12/2026
  const shift = useMemo(() => {
    const dayStart = startOfLocalDay().getTime();
    const today = initialLedger.items
      .filter((r) => new Date(r.occurredAt).getTime() >= dayStart)
      .slice()
      .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
    if (today.length === 0) {
      const bal = account?.balanceDong ?? 0;
      return {
        openingDong: bal,
        closingDong: bal,
        inDong: 0,
        outDong: 0,
        rows: [] as typeof today,
      };
    }
    const openingDong = today[0].balanceBeforeDong;
    const closingDong = today[today.length - 1].balanceAfterDong;
    const inDong = today.filter((r) => r.direction === "IN").reduce((s, r) => s + r.amountDong, 0);
    const outDong = today.filter((r) => r.direction === "OUT").reduce((s, r) => s + r.amountDong, 0);
    return { openingDong, closingDong, inDong, outDong, rows: today };
  }, [initialLedger.items, account?.balanceDong]);

  return (
    <div className="space-y-4">
      <div className="rounded-[12px] bg-white p-4 shadow-[var(--tlkv-shadow)]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-[20px] font-semibold tracking-tight">Quỹ tiền</h1>
            {/* START - Cursor - P10-04 - 04/12/2026 */}
            <p className="mt-1 text-[13px] text-[var(--tlkv-muted)]">
              {account
                ? `${account.code} · ${account.name} · xác nhận YC ghi CASH/BANK cửa hàng (P10-04)`
                : "Chưa gắn tài khoản Quỹ tiền NV."}
            </p>
            {/* END - Cursor - P10-04 - 04/12/2026 */}
          </div>
        </div>
        {/* START - Cursor - P23 - 25/12/2026 */}
        <div className="mt-4 flex flex-wrap gap-2">
          <span className="flex h-9 items-center rounded-lg bg-[var(--tlkv-red)] px-3 text-[13px] font-semibold text-white">
            Ca/Lịch sử
          </span>
        </div>
        {/* END - Cursor - P23 - 25/12/2026 */}
      </div>

      <section className="rounded-[12px] bg-white p-4 shadow-[var(--tlkv-shadow)]">
        <h2 className="text-[15px] font-semibold">Ca làm việc hôm nay</h2>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: "Đầu ca", value: shift.openingDong },
            { label: "Thu trong ca", value: shift.inDong },
            { label: "Chi trong ca", value: shift.outDong },
            { label: "Cuối ca", value: shift.closingDong },
          ].map((kpi) => (
            <div key={kpi.label} className="rounded-lg border border-[var(--tlkv-line)] p-3">
              <p className="text-[11px] text-[var(--tlkv-muted)]">{kpi.label}</p>
              <p className="mt-1 text-[15px] font-semibold tabular-nums">{formatDong(kpi.value)}</p>
            </div>
          ))}
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-[13px]">
            <thead className="text-[12px] text-[var(--tlkv-muted)]">
              <tr className="border-b border-[var(--tlkv-line)]">
                <th className="py-2 pr-3 font-medium">Thời điểm</th>
                <th className="py-2 pr-3 font-medium">Loại</th>
                <th className="py-2 pr-3 font-medium">±</th>
                <th className="py-2 pr-3 font-medium">Số tiền</th>
                <th className="py-2 font-medium">Sau</th>
              </tr>
            </thead>
            <tbody>
              {shift.rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-[var(--tlkv-muted)]">
                    Chưa có biến động trong ngày.
                  </td>
                </tr>
              ) : (
                shift.rows.map((r) => (
                  <tr key={r.id} className="border-b border-[var(--tlkv-line)]">
                    <td className="py-2 pr-3 text-[12px]">
                      {new Date(r.occurredAt).toLocaleString("vi-VN", { hour12: false })}
                    </td>
                    <td className="py-2 pr-3">{r.txnType}</td>
                    <td className="py-2 pr-3">{r.direction}</td>
                    <td className="py-2 pr-3 tabular-nums">{formatDong(r.amountDong)}</td>
                    <td className="py-2 tabular-nums">{formatDong(r.balanceAfterDong)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
