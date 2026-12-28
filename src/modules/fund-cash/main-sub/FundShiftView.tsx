"use client";

// START - Cursor - P23 - 25/12/2026
import { useState, useTransition } from "react";
import { ArrowsClockwise, Clock, UserCircle } from "@phosphor-icons/react";
import { formatDong } from "@/shared/lib/money";
import { refreshFundSessions, refreshFundShift } from "./actions";
import { CLOSE_REASON_LABEL, formatSignedDong, formatWhen, txnLabel } from "./format";
import { ErrorLine, Pager, Panel, TableSkeleton, inputClass } from "./ui";
import type { FundSession, FundShift, Paged, ShiftKpi } from "./types";

const SHIFT_LIMIT = 20;
const SESSION_LIMIT = 10;

export function FundShiftView({
  initialShift,
  initialSessions,
  qtAccountId = null,
}: {
  initialShift: FundShift | null;
  initialSessions: Paged<FundSession>;
  qtAccountId?: string | null;
}) {
  const [shift, setShift] = useState<FundShift | null>(initialShift);
  const [sessions, setSessions] = useState(initialSessions);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loadingShift, startShift] = useTransition();
  const [loadingSessions, startSessions] = useTransition();

  const session = shift?.session ?? null;

  function loadShift(sessionId: string | null, offset = 0) {
    setError(null);
    startShift(async () => {
      const res = await refreshFundShift({ sessionId, limit: SHIFT_LIMIT, offset });
      if (!res.ok) return setError(res.message);
      setShift(res.data);
    });
  }

  function loadSessions(offset = 0) {
    setError(null);
    startSessions(async () => {
      const res = await refreshFundSessions({
        qtAccountId,
        from: from || null,
        to: to || null,
        limit: SESSION_LIMIT,
        offset,
      });
      if (!res.ok) return setError(res.message);
      setSessions(res.data);
    });
  }

  return (
    <div className="space-y-4">
      <ErrorLine message={error} />

      <Panel>
        {session ? (
          <>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex min-w-0 items-start gap-3">
                <UserCircle size={40} weight="fill" className="shrink-0 text-[var(--tlkv-red)]" />
                <div className="min-w-0">
                  <p className="text-[12px] text-[var(--tlkv-muted)]">Người sở hữu phiên</p>
                  <p className="truncate text-[18px] font-semibold tracking-tight">
                    {session.ownerName || session.ownerEmail}
                  </p>
                  <p className="truncate text-[12.5px] text-[var(--tlkv-muted)]">
                    {session.ownerEmail} · đăng nhập {session.loginEmail}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-1 text-[12px] font-semibold ${
                    session.status === "ACTIVE"
                      ? "bg-[var(--tlkv-red-soft)] text-[var(--tlkv-red)]"
                      : "bg-[var(--tlkv-bg)] text-[var(--tlkv-muted)]"
                  }`}
                >
                  {session.status === "ACTIVE" ? "Đang mở" : "Đã đóng"}
                </span>
                <button
                  type="button"
                  onClick={() => loadShift(session.id, shift?.offset ?? 0)}
                  aria-label="Làm mới ca"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--tlkv-line)] hover:bg-[var(--tlkv-bg)]"
                >
                  <ArrowsClockwise size={15} className={loadingShift ? "animate-spin" : ""} />
                </button>
              </div>
            </div>

            <p className="mt-3 flex items-center gap-1.5 text-[13px]">
              <Clock size={15} className="text-[var(--tlkv-muted)]" />
              <span className="tabular-nums">
                {formatWhen(session.openedAt)}
                {" đến "}
                {session.closedAt ? formatWhen(session.closedAt) : "nay"}
              </span>
              {session.closeReason ? (
                <span className="text-[var(--tlkv-muted)]">
                  ({CLOSE_REASON_LABEL[session.closeReason] ?? session.closeReason})
                </span>
              ) : null}
            </p>

            {shift?.kpi ? <ShiftKpiTable cash={shift.kpi.cash} bank={shift.kpi.bank} /> : null}
          </>
        ) : (
          <p className="py-8 text-center text-[13px] text-[var(--tlkv-muted)]">Chưa có phiên làm việc.</p>
        )}
      </Panel>

      {session ? (
        <Panel>
          <h2 className="text-[15px] font-semibold">Biến động trong ca</h2>
          {loadingShift ? (
            <TableSkeleton />
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-[13px]">
                <thead className="text-[12px] text-[var(--tlkv-muted)]">
                  <tr className="border-b border-[var(--tlkv-line)]">
                    <th className="py-2 pr-3 font-medium">Thời điểm</th>
                    <th className="py-2 pr-3 font-medium">Loại</th>
                    <th className="py-2 pr-3 font-medium">TM/NH</th>
                    <th className="py-2 pr-3 text-right font-medium">Số tiền</th>
                    <th className="py-2 pr-3 text-right font-medium">Sau</th>
                    <th className="py-2 pr-3 font-medium">Chứng từ</th>
                    <th className="py-2 pr-3 font-medium">Nội dung</th>
                    <th className="py-2 font-medium">Người sở hữu</th>
                  </tr>
                </thead>
                <tbody>
                  {(shift?.rows ?? []).map((r) => (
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
                      <td className="py-2.5 pr-3 text-right tabular-nums">
                        {r.balanceAfterDong == null ? "" : formatDong(r.balanceAfterDong)}
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">{r.referenceCode ?? ""}</td>
                      <td className="py-2.5 pr-3">{r.content}</td>
                      <td className="py-2.5 text-[12px] text-[var(--tlkv-muted)]">{r.ownerEmail ?? r.actorEmail}</td>
                    </tr>
                  ))}
                  {(shift?.rows.length ?? 0) === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-[var(--tlkv-muted)]">
                        Chưa có biến động trong ca.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          )}
          {shift ? (
            <Pager
              total={shift.total}
              limit={shift.limit}
              offset={shift.offset}
              disabled={loadingShift}
              onChange={(o) => loadShift(session.id, o)}
            />
          ) : null}
        </Panel>
      ) : null}

      <Panel>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-[15px] font-semibold">Lịch sử phiên</h2>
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
              onClick={() => loadSessions(0)}
              className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium hover:bg-[var(--tlkv-bg)]"
            >
              Lọc
            </button>
          </div>
        </div>
        {loadingSessions ? (
          <TableSkeleton />
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-[13px]">
              <thead className="text-[12px] text-[var(--tlkv-muted)]">
                <tr className="border-b border-[var(--tlkv-line)]">
                  <th className="py-2 pr-3 font-medium">Quỹ</th>
                  <th className="py-2 pr-3 font-medium">Thời gian</th>
                  <th className="py-2 pr-3 font-medium">Người sở hữu</th>
                  <th className="py-2 pr-3 text-right font-medium">Tồn đầu TM</th>
                  <th className="py-2 pr-3 text-right font-medium">Tồn đầu NH</th>
                  <th className="py-2 pr-3 text-right font-medium">Lệch</th>
                  <th className="py-2 font-medium">Kết thúc</th>
                </tr>
              </thead>
              <tbody>
                {sessions.items.map((s) => {
                  const active = s.id === session?.id;
                  const diff = [
                    s.diffCashDong !== 0 ? `TM ${formatSignedDong(s.diffCashDong)}` : "",
                    s.diffBankDong !== 0 ? `NH ${formatSignedDong(s.diffBankDong)}` : "",
                  ]
                    .filter(Boolean)
                    .join(", ");
                  return (
                    <tr
                      key={s.id}
                      onClick={() => loadShift(s.id, 0)}
                      className={`cursor-pointer border-b border-[var(--tlkv-line)] last:border-0 ${
                        active ? "bg-[var(--tlkv-red-soft)]" : "hover:bg-[var(--tlkv-bg)]"
                      }`}
                    >
                      <td className="py-2.5 pr-3 whitespace-nowrap">{s.qtAccountName}</td>
                      <td className="py-2.5 pr-3 whitespace-nowrap tabular-nums">
                        {formatWhen(s.openedAt)}
                        {" đến "}
                        {s.closedAt ? formatWhen(s.closedAt) : "nay"}
                      </td>
                      <td className="py-2.5 pr-3">{s.ownerName || s.ownerEmail}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{formatDong(s.openingCashDong)}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums">{formatDong(s.openingBankDong)}</td>
                      <td
                        className={`py-2.5 pr-3 text-right tabular-nums ${diff ? "font-semibold text-[var(--tlkv-red)]" : ""}`}
                      >
                        {diff || (s.fundRole === "MAIN" ? "Khớp" : "")}
                      </td>
                      <td className="py-2.5 text-[12.5px] text-[var(--tlkv-muted)]">
                        {s.status === "ACTIVE" ? "Đang mở" : (CLOSE_REASON_LABEL[s.closeReason ?? ""] ?? s.closeReason)}
                        {s.closeCheck === "UNCHECKED" ? ( // ECO0692_ANHNT - P26 - 28/12/2026
                          <span className="block font-semibold text-[var(--tlkv-red)]">Chưa kiểm tồn</span> // ECO0692_ANHNT - P26 - 28/12/2026
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
                {sessions.items.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-[var(--tlkv-muted)]">
                      Chưa có phiên.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        )}
        <Pager
          total={sessions.total}
          limit={sessions.limit || SESSION_LIMIT}
          offset={sessions.offset}
          disabled={loadingSessions}
          onChange={loadSessions}
        />
      </Panel>
    </div>
  );
}

function ShiftKpiTable({ cash, bank }: { cash: ShiftKpi; bank: ShiftKpi }) {
  const total: ShiftKpi = {
    accountCode: "",
    openingDong: cash.openingDong + bank.openingDong,
    inDong: cash.inDong + bank.inDong,
    outDong: cash.outDong + bank.outDong,
    transferInDong: cash.transferInDong + bank.transferInDong,
    transferOutDong: cash.transferOutDong + bank.transferOutDong,
    closingDong: cash.closingDong + bank.closingDong,
  };
  const rows: { label: string; k: ShiftKpi; strong?: boolean }[] = [
    { label: "Tiền mặt", k: cash },
    { label: "Ngân hàng", k: bank },
    { label: "Tổng", k: total, strong: true },
  ];
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full min-w-[720px] text-[13px]">
        <thead className="text-[12px] text-[var(--tlkv-muted)]">
          <tr className="border-b border-[var(--tlkv-line)]">
            <th className="py-2 pr-3 text-left font-medium" />
            <th className="py-2 pr-3 text-right font-medium">Tồn đầu ca</th>
            <th className="py-2 pr-3 text-right font-medium">Thu trong ca</th>
            <th className="py-2 pr-3 text-right font-medium">Chi trong ca</th>
            <th className="py-2 pr-3 text-right font-medium">Chuyển quỹ vào</th>
            <th className="py-2 pr-3 text-right font-medium">Chuyển quỹ ra</th>
            <th className="py-2 text-right font-medium">Tồn cuối ca</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {rows.map(({ label, k, strong }) => (
            <tr
              key={label}
              className={`border-b border-[var(--tlkv-line)] last:border-0 ${strong ? "font-semibold" : ""}`}
            >
              <td className="py-2.5 pr-3 text-left">{label}</td>
              <td className="py-2.5 pr-3 text-right">{formatDong(k.openingDong)}</td>
              <td className="py-2.5 pr-3 text-right text-[var(--tlkv-green)]">{formatDong(k.inDong)}</td>
              <td className="py-2.5 pr-3 text-right text-[var(--tlkv-red)]">{formatDong(k.outDong)}</td>
              <td className="py-2.5 pr-3 text-right">{formatDong(k.transferInDong)}</td>
              <td className="py-2.5 pr-3 text-right">{formatDong(k.transferOutDong)}</td>
              <td className="py-2.5 text-right text-[15px] font-semibold">{formatDong(k.closingDong)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
// END - Cursor - P23 - 25/12/2026
