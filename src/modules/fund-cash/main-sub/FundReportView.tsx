"use client";

// START - Cursor - P23 - 25/12/2026
import { useEffect, useRef, useState, useTransition } from "react";
import { formatDong } from "@/shared/lib/money";
import { refreshFundReport } from "./actions";
import { formatWhen, todayIsoDate, txnLabel } from "./format";
import { ErrorLine, Pager, Panel, TableSkeleton, inputClass } from "./ui";
import type { FundReport } from "./types";

const LIMIT = 20;

export function FundReportView({
  initialReport,
  qtAccountId = null,
}: {
  initialReport: FundReport;
  qtAccountId?: string | null;
}) {
  const [report, setReport] = useState(initialReport);
  const [from, setFrom] = useState(initialReport.from || todayIsoDate());
  const [to, setTo] = useState(initialReport.to || todayIsoDate());
  const [error, setError] = useState<string | null>(null);
  const [loading, start] = useTransition();
  const [seed, setSeed] = useState(initialReport);
  if (seed !== initialReport) {
    setSeed(initialReport);
    if (qtAccountId == null || qtAccountId === initialReport.qtAccount.id) {
      setReport(initialReport);
      setFrom(initialReport.from || todayIsoDate());
      setTo(initialReport.to || todayIsoDate());
    }
  }

  function load(offset = 0, range = { from, to }) {
    setError(null);
    start(async () => {
      const res = await refreshFundReport({
        qtAccountId: qtAccountId ?? report.qtAccount.id,
        from: range.from || null,
        to: range.to || null,
        limit: LIMIT,
        offset,
      });
      if (!res.ok) return setError(res.message);
      setReport(res.data);
    });
  }

  const mismatch = qtAccountId != null && qtAccountId !== initialReport.qtAccount.id;
  const fetchedRef = useRef(false);
  useEffect(() => {
    if (!mismatch || fetchedRef.current) return;
    fetchedRef.current = true;
    load(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mismatch]);

  const s = report.summary;
  const totalIn = s.inCashDong + s.inBankDong;
  const totalOut = s.outCashDong + s.outBankDong;
  const multiDay = report.days.length > 1;

  return (
    <div className={`space-y-4 ${loading ? "opacity-70" : ""}`}>
      <ErrorLine message={error} />

      <Panel>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-semibold">{report.qtAccount.name}</h2>
            <p className="text-[12.5px] text-[var(--tlkv-muted)]">Số dư hiện tại</p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="grid gap-1 text-[12px] text-[var(--tlkv-muted)]">
              Từ ngày
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputClass} />
            </label>
            <label className="grid gap-1 text-[12px] text-[var(--tlkv-muted)]">
              Đến ngày
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputClass} />
            </label>
            <button
              type="button"
              onClick={() => load(0)}
              className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white hover:bg-[var(--tlkv-red-hover)] active:scale-[0.98]"
            >
              Xem
            </button>
            <button
              type="button"
              onClick={() => {
                const t = todayIsoDate();
                setFrom(t);
                setTo(t);
                load(0, { from: t, to: t });
              }}
              className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium hover:bg-[var(--tlkv-bg)]"
            >
              Hôm nay
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Stat label="Tiền mặt" value={report.balance.cashDong} />
          <Stat label="Ngân hàng" value={report.balance.bankDong} />
          <Stat label="Tổng" value={report.balance.totalDong} strong />
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          <FlowCard
            title="Tổng thu"
            tone="in"
            total={totalIn}
            cash={s.inCashDong}
            bank={s.inBankDong}
            count={s.inCount}
          />
          <FlowCard
            title="Tổng chi"
            tone="out"
            total={totalOut}
            cash={s.outCashDong}
            bank={s.outBankDong}
            count={s.outCount}
          />
        </div>

        {multiDay ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[480px] text-[13px]">
              <thead className="text-[12px] text-[var(--tlkv-muted)]">
                <tr className="border-b border-[var(--tlkv-line)]">
                  <th className="py-2 pr-3 text-left font-medium">Ngày</th>
                  <th className="py-2 pr-3 text-right font-medium">Thu</th>
                  <th className="py-2 text-right font-medium">Chi</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {report.days.map((d) => (
                  <tr key={d.date} className="border-b border-[var(--tlkv-line)] last:border-0">
                    <td className="py-2 pr-3">{d.date.split("-").reverse().join("/")}</td>
                    <td className="py-2 pr-3 text-right text-[var(--tlkv-green)]">{formatDong(d.inDong)}</td>
                    <td className="py-2 text-right text-[var(--tlkv-red)]">{formatDong(d.outDong)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Panel>

      <Panel>
        <h2 className="text-[15px] font-semibold">Chi tiết thu chi</h2>
        {loading ? (
          <TableSkeleton />
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-[13px]">
              <thead className="text-[12px] text-[var(--tlkv-muted)]">
                <tr className="border-b border-[var(--tlkv-line)]">
                  <th className="py-2 pr-3 font-medium">Thời điểm</th>
                  <th className="py-2 pr-3 font-medium">Loại</th>
                  <th className="py-2 pr-3 font-medium">TM/NH</th>
                  <th className="py-2 pr-3 text-right font-medium">Số tiền</th>
                  <th className="py-2 pr-3 font-medium">Chứng từ</th>
                  <th className="py-2 pr-3 font-medium">Nội dung</th>
                  <th className="py-2 font-medium">Người sở hữu</th>
                </tr>
              </thead>
              <tbody>
                {report.rows.map((r) => (
                  <tr key={r.id} className="border-b border-[var(--tlkv-line)] last:border-0">
                    <td className="py-2.5 pr-3 whitespace-nowrap tabular-nums">{formatWhen(r.occurredAt)}</td>
                    <td className="py-2.5 pr-3">{txnLabel(r.txnType)}</td>
                    <td className="py-2.5 pr-3">{r.moneyKind === "BANK" ? "Ngân hàng" : "Tiền mặt"}</td>
                    <td
                      className={`py-2.5 pr-3 text-right font-semibold tabular-nums ${
                        r.direction === "IN" ? "text-[var(--tlkv-green)]" : "text-[var(--tlkv-red)]"
                      }`}
                    >
                      {r.direction === "IN" ? "+" : "-"}
                      {formatDong(r.amountDong)}
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">{r.referenceCode ?? ""}</td>
                    <td className="py-2.5 pr-3">{r.content}</td>
                    <td className="py-2.5 text-[12px] text-[var(--tlkv-muted)]">{r.ownerEmail ?? r.actorEmail}</td>
                  </tr>
                ))}
                {report.rows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-[var(--tlkv-muted)]">
                      Không có thu chi trong khoảng ngày.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        )}
        <Pager
          total={report.total}
          limit={report.limit || LIMIT}
          offset={report.offset}
          disabled={loading}
          onChange={(o) => load(o)}
        />
      </Panel>
    </div>
  );
}

function Stat({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className={`rounded-lg border px-4 py-3 ${strong ? "border-[var(--tlkv-red)]" : "border-[var(--tlkv-line)]"}`}>
      <p className="text-[12px] text-[var(--tlkv-muted)]">{label}</p>
      <p className={`mt-1 font-semibold tabular-nums ${strong ? "text-[20px]" : "text-[17px]"}`}>{formatDong(value)}</p>
    </div>
  );
}

function FlowCard({
  title,
  tone,
  total,
  cash,
  bank,
  count,
}: {
  title: string;
  tone: "in" | "out";
  total: number;
  cash: number;
  bank: number;
  count: number;
}) {
  const color = tone === "in" ? "text-[var(--tlkv-green)]" : "text-[var(--tlkv-red)]";
  return (
    <div className="rounded-lg bg-[var(--tlkv-bg)] px-4 py-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[13px] font-semibold">{title}</p>
        <p className="text-[12px] text-[var(--tlkv-muted)] tabular-nums">{count} giao dịch</p>
      </div>
      <p className={`mt-1 text-[20px] font-semibold tabular-nums ${color}`}>{formatDong(total)}</p>
      <div className="mt-2 grid grid-cols-2 gap-2 text-[12.5px] tabular-nums">
        <p>
          <span className="text-[var(--tlkv-muted)]">Tiền mặt </span>
          {formatDong(cash)}
        </p>
        <p>
          <span className="text-[var(--tlkv-muted)]">Ngân hàng </span>
          {formatDong(bank)}
        </p>
      </div>
    </div>
  );
}
// END - Cursor - P23 - 25/12/2026
