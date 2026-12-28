"use client";

// START - Cursor - P23 - 25/12/2026
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle } from "@phosphor-icons/react";
import { formatDong } from "@/shared/lib/money";
import { Modal } from "@/shared/ui/Modal";
import {
  markDiscrepanciesSeen,
  refreshDiscrepancies,
  refreshUncheckedFundSessions, // ECO0692_ANHNT - P26 - 28/12/2026
  resolveDiscrepancy,
} from "./actions";
import { FundReportView } from "./FundReportView";
import { FundShiftView } from "./FundShiftView";
import { CLOSE_REASON_LABEL, formatSignedDong, formatWhen } from "./format"; // ECO0692_ANHNT - P26 - 28/12/2026
import { ErrorLine, NoticeLine, Pager, Panel, TabBar, TableSkeleton, inputClass } from "./ui";
import type {
  Discrepancy,
  DiscrepancyPage,
  DiscrepancyResolutionBasis, // ECO0692_ANHNT - P26 - 28/12/2026
  DiscrepancyResolutionType,
  FundAccountSummary,
  FundReport,
  FundSession,
  FundShift,
  Paged,
} from "./types";

type Tab = "open" | "history" | "unchecked" | "funds" | "legacy"; // ECO0692_ANHNT - P26 - 28/12/2026
const LIMIT = 10;

const RESOLUTION_LABEL: Record<DiscrepancyResolutionType, string> = {
  COUNTED_OK: "Đã đếm đủ tiền",
  MISSING_IN_OUT: "Do thu/chi chưa đủ",
  OTHER: "Lý do khác",
};

// START - ECO0692_ANHNT - P26 - 28/12/2026
const BASIS_LABEL: Record<DiscrepancyResolutionBasis, string> = {
  SYSTEM: "Số tiền tồn đúng",
  COUNTED: "Số tiền nhân viên nhập đúng",
};
// END - ECO0692_ANHNT - P26 - 28/12/2026

export function CashFundAdminPanel({
  canResolve,
  initialOpen,
  initialHistory,
  accounts,
  initialReport,
  initialShift,
  initialSessions,
  initialUnchecked, // ECO0692_ANHNT - P26 - 28/12/2026
  legacy,
}: {
  canResolve: boolean;
  initialOpen: DiscrepancyPage;
  initialHistory: DiscrepancyPage;
  accounts: FundAccountSummary[];
  initialReport: FundReport | null;
  initialShift: FundShift | null;
  initialSessions: Paged<FundSession>;
  initialUnchecked: Paged<FundSession>; // ECO0692_ANHNT - P26 - 28/12/2026
  legacy: ReactNode;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("open");
  // START - ECO0692_ANHNT - P26 - 28/12/2026
  const [uncheckedPage, setUncheckedPage] = useState(initialUnchecked);
  const [loadingUnchecked, startUnchecked] = useTransition();
  function loadUnchecked(offset = 0) {
    startUnchecked(async () => {
      const res = await refreshUncheckedFundSessions({ limit: LIMIT, offset });
      if (!res.ok) return setError(res.message);
      setUncheckedPage(res.data);
    });
  }
  // END - ECO0692_ANHNT - P26 - 28/12/2026
  const [openPage, setOpenPage] = useState(initialOpen);
  const [historyPage, setHistoryPage] = useState(initialHistory);
  const [hFrom, setHFrom] = useState("");
  const [hTo, setHTo] = useState("");
  const [hOwner, setHOwner] = useState("");
  const [selected, setSelected] = useState<Discrepancy | null>(null);
  const [resolving, setResolving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loadingOpen, startOpen] = useTransition();
  const [loadingHistory, startHistory] = useTransition();
  const [reportFundId, setReportFundId] = useState(
    accounts.find((a) => a.fundRole === "MAIN")?.id ?? accounts[0]?.id ?? "",
  );
  const markedRef = useRef(false);

  useEffect(() => {
    if (markedRef.current) return;
    markedRef.current = true;
    void markDiscrepanciesSeen().then((res) => {
      if (res.ok && res.data.marked > 0) router.refresh();
    });
  }, [router]);

  function loadOpen(offset = 0) {
    startOpen(async () => {
      const res = await refreshDiscrepancies({ status: "OPEN", limit: LIMIT, offset });
      if (!res.ok) return setError(res.message);
      setOpenPage(res.data);
      setSelected((cur) => (cur && res.data.items.some((d) => d.id === cur.id) ? cur : null));
    });
  }

  function loadHistory(offset = 0) {
    startHistory(async () => {
      const res = await refreshDiscrepancies({
        status: "RESOLVED",
        from: hFrom || null,
        to: hTo || null,
        ownerEmail: hOwner || null,
        limit: LIMIT,
        offset,
      });
      if (!res.ok) return setError(res.message);
      setHistoryPage(res.data);
    });
  }

  return (
    <div className="space-y-4">
      <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
        <h1 className="text-[20px] font-semibold tracking-tight">Quỹ tiền</h1>
        <div className="mt-4">
          <TabBar<Tab>
            active={tab}
            onChange={setTab}
            tabs={[
              { id: "open", label: "Kiểm tra lệch tồn", badge: openPage.total },
              { id: "history", label: "Lịch sử" },
              { id: "unchecked", label: "Chưa kiểm tồn", badge: uncheckedPage.total }, // ECO0692_ANHNT - P26 - 28/12/2026
              { id: "funds", label: "Quỹ chính/phụ" },
              { id: "legacy", label: "Sổ quỹ NV" },
            ]}
          />
        </div>
      </section>

      <ErrorLine message={error} />
      <NoticeLine message={notice} />

      <div hidden={tab !== "open"}>
        <Panel>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[15px] font-semibold">Phiên đang lệch</h2>
            {canResolve ? (
              <button
                type="button"
                disabled={!selected}
                onClick={() => setResolving(true)}
                className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white hover:bg-[var(--tlkv-red-hover)] active:scale-[0.98] disabled:opacity-40"
              >
                Giải quyết
              </button>
            ) : null}
          </div>
          {loadingOpen ? (
            <TableSkeleton />
          ) : openPage.items.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-12 text-[var(--tlkv-muted)]">
              <CheckCircle size={30} className="text-[var(--tlkv-green)]" />
              <p className="text-[13px]">Không còn phiên lệch.</p>
            </div>
          ) : (
            <DiscrepancyTable
              items={openPage.items}
              selectedId={selected?.id ?? null}
              onSelect={canResolve ? setSelected : undefined}
            />
          )}
          <Pager
            total={openPage.total}
            limit={openPage.limit || LIMIT}
            offset={openPage.offset}
            disabled={loadingOpen}
            onChange={loadOpen}
          />
        </Panel>
      </div>

      <div hidden={tab !== "history"}>
        <Panel>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="text-[15px] font-semibold">Lịch sử giải quyết</h2>
            <div className="flex flex-wrap items-end gap-2">
              <label className="grid gap-1 text-[12px] text-[var(--tlkv-muted)]">
                Từ ngày
                <input type="date" value={hFrom} onChange={(e) => setHFrom(e.target.value)} className={inputClass} />
              </label>
              <label className="grid gap-1 text-[12px] text-[var(--tlkv-muted)]">
                Đến ngày
                <input type="date" value={hTo} onChange={(e) => setHTo(e.target.value)} className={inputClass} />
              </label>
              <label className="grid gap-1 text-[12px] text-[var(--tlkv-muted)]">
                Nhân viên
                <select value={hOwner} onChange={(e) => setHOwner(e.target.value)} className={inputClass}>
                  <option value="">Tất cả</option>
                  {historyPage.owners.map((o) => (
                    <option key={o.email} value={o.email}>
                      {o.name || o.email}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                onClick={() => loadHistory(0)}
                className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium hover:bg-[var(--tlkv-bg)]"
              >
                Lọc
              </button>
            </div>
          </div>
          {loadingHistory ? (
            <TableSkeleton />
          ) : historyPage.items.length === 0 ? (
            <p className="py-10 text-center text-[13px] text-[var(--tlkv-muted)]">Chưa có lịch sử.</p>
          ) : (
            <DiscrepancyTable items={historyPage.items} showResolution />
          )}
          <Pager
            total={historyPage.total}
            limit={historyPage.limit || LIMIT}
            offset={historyPage.offset}
            disabled={loadingHistory}
            onChange={loadHistory}
          />
        </Panel>
      </div>

      {/* START - ECO0692_ANHNT - P26 - 28/12/2026 */}
      <div hidden={tab !== "unchecked"}>
        <Panel>
          <h2 className="text-[15px] font-semibold">Phiên quỹ tiền chính chưa kiểm tồn cuối</h2>
          {loadingUnchecked ? (
            <TableSkeleton />
          ) : uncheckedPage.items.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-12 text-[var(--tlkv-muted)]">
              <CheckCircle size={30} className="text-[var(--tlkv-green)]" />
              <p className="text-[13px]">Không có phiên.</p>
            </div>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-[13px]">
                <thead className="text-[12px] text-[var(--tlkv-muted)]">
                  <tr className="border-b border-[var(--tlkv-line)]">
                    <th className="py-2 pr-3 font-medium">Quỹ</th>
                    <th className="py-2 pr-3 font-medium">Người sở hữu</th>
                    <th className="py-2 pr-3 font-medium">Mở ca</th>
                    <th className="py-2 pr-3 font-medium">Kết thúc</th>
                    <th className="py-2 font-medium">Kiểm tồn cuối</th>
                  </tr>
                </thead>
                <tbody>
                  {uncheckedPage.items.map((s) => (
                    <tr key={s.id} className="border-b border-[var(--tlkv-line)] last:border-0">
                      <td className="py-2.5 pr-3 font-semibold">{s.qtAccountCode}</td>
                      <td className="py-2.5 pr-3">
                        {s.ownerName || s.ownerEmail}
                        <span className="block text-[12px] text-[var(--tlkv-muted)]">{s.ownerEmail}</span>
                      </td>
                      <td className="py-2.5 pr-3 tabular-nums">{formatWhen(s.openedAt)}</td>
                      <td className="py-2.5 pr-3 tabular-nums">
                        {CLOSE_REASON_LABEL[s.closeReason ?? ""] ?? s.closeReason ?? ""}
                        <span className="block text-[12px] text-[var(--tlkv-muted)]">{formatWhen(s.closedAt)}</span>
                      </td>
                      <td className="py-2.5">
                        <span className="rounded-md bg-[var(--tlkv-red-soft)] px-2 py-0.5 text-[12px] font-semibold text-[var(--tlkv-red)]">
                          Chưa kiểm tồn
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pager
            total={uncheckedPage.total}
            limit={uncheckedPage.limit || LIMIT}
            offset={uncheckedPage.offset}
            disabled={loadingUnchecked}
            onChange={loadUnchecked}
          />
        </Panel>
      </div>
      {/* END - ECO0692_ANHNT - P26 - 28/12/2026 */}

      <div hidden={tab !== "funds"} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {accounts.map((a) => {
            const active = a.id === reportFundId;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => setReportFundId(a.id)}
                className={`rounded-[12px] bg-white p-4 text-left shadow-[var(--tlkv-shadow)] ring-1 transition-colors ${
                  active ? "ring-[var(--tlkv-red)]" : "ring-transparent hover:ring-[var(--tlkv-line)]"
                }`}
              >
                <p className="text-[13px] font-semibold">{a.name}</p>
                <p className="text-[12px] text-[var(--tlkv-muted)]">{a.loginEmail}</p>
                <p className="mt-2 text-[18px] font-semibold tabular-nums">
                  {formatDong(a.cashBalanceDong + a.bankBalanceDong)}
                </p>
                <p className="text-[12px] text-[var(--tlkv-muted)] tabular-nums">
                  TM {formatDong(a.cashBalanceDong)} · NH {formatDong(a.bankBalanceDong)}
                </p>
                <p className="mt-2 text-[12.5px]">
                  {a.activeSession ? (
                    <>
                      <span className="font-semibold text-[var(--tlkv-red)]">Đang mở</span>
                      {` · ${a.activeSession.ownerName || a.activeSession.ownerEmail} từ ${formatWhen(a.activeSession.openedAt)}`}
                    </>
                  ) : (
                    <span className="text-[var(--tlkv-muted)]">Không có phiên</span>
                  )}
                </p>
              </button>
            );
          })}
        </div>
        {initialReport ? (
          <FundReportView key={reportFundId} initialReport={initialReport} qtAccountId={reportFundId} />
        ) : null}
        <FundShiftView initialShift={initialShift} initialSessions={initialSessions} />
      </div>

      <div hidden={tab !== "legacy"}>{legacy}</div>

      {resolving && selected ? (
        <ResolveModal
          item={selected}
          onClose={() => setResolving(false)}
          onDone={(code) => {
            setResolving(false);
            setSelected(null);
            setNotice(`Đã giải quyết ${code}.`);
            loadOpen(0);
            loadHistory(0);
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}

function DiscrepancyTable({
  items,
  selectedId = null,
  onSelect,
  showResolution,
}: {
  items: Discrepancy[];
  selectedId?: string | null;
  onSelect?: (d: Discrepancy) => void;
  showResolution?: boolean;
}) {
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full min-w-[760px] text-left text-[13px]">
        <thead className="text-[12px] text-[var(--tlkv-muted)]">
          <tr className="border-b border-[var(--tlkv-line)]">
            {onSelect ? <th className="w-8 py-2" /> : null}
            <th className="py-2 pr-3 font-medium">Mã</th>
            <th className="py-2 pr-3 font-medium">Thời gian đăng nhập</th>
            <th className="py-2 pr-3 font-medium">Người sở hữu</th>
            <th className="py-2 pr-3 text-right font-medium">Tiền mặt (tồn đầu / đếm)</th>
            <th className="py-2 pr-3 text-right font-medium">Ngân hàng (tồn đầu / đếm)</th>
            <th className="py-2 pr-3 text-right font-medium">Lệch</th>
            {showResolution ? <th className="py-2 font-medium">Giải quyết</th> : null}
          </tr>
        </thead>
        <tbody className="align-top">
          {items.map((d) => {
            const active = d.id === selectedId;
            return (
              <tr
                key={d.id}
                onClick={onSelect ? () => onSelect(d) : undefined}
                className={`border-b border-[var(--tlkv-line)] last:border-0 ${onSelect ? "cursor-pointer" : ""} ${
                  active ? "bg-[var(--tlkv-red-soft)]" : onSelect ? "hover:bg-[var(--tlkv-bg)]" : ""
                }`}
              >
                {onSelect ? (
                  <td className="py-2.5">
                    <input
                      type="radio"
                      name="fund-discrepancy"
                      checked={active}
                      onChange={() => onSelect(d)}
                      aria-label={`Chọn ${d.code}`}
                      className="accent-[var(--tlkv-red)]"
                    />
                  </td>
                ) : null}
                {/* START - ECO0692_ANHNT - P26 - 28/12/2026 */}
                <td className="py-2.5 pr-3 font-semibold whitespace-nowrap">
                  {d.code}
                  <span className="block text-[12px] font-normal text-[var(--tlkv-muted)]">
                    {d.phase === "CLOSING" ? "Đóng ca" : "Mở ca"}
                  </span>
                </td>
                {/* END - ECO0692_ANHNT - P26 - 28/12/2026 */}
                <td className="py-2.5 pr-3 whitespace-nowrap tabular-nums">
                  {formatWhen(d.sessionOpenedAt)}
                  <span className="block text-[12px] text-[var(--tlkv-muted)]">{d.loginEmail}</span>
                </td>
                <td className="py-2.5 pr-3">
                  {d.ownerName || d.ownerEmail}
                  <span className="block text-[12px] text-[var(--tlkv-muted)]">{d.ownerEmail}</span>
                </td>
                <td className="py-2.5 pr-3 text-right whitespace-nowrap tabular-nums">
                  {formatDong(d.expectedCashDong)}
                  <span className="block text-[12px] text-[var(--tlkv-muted)]">{formatDong(d.countedCashDong)}</span>
                </td>
                <td className="py-2.5 pr-3 text-right whitespace-nowrap tabular-nums">
                  {formatDong(d.expectedBankDong)}
                  <span className="block text-[12px] text-[var(--tlkv-muted)]">{formatDong(d.countedBankDong)}</span>
                </td>
                <td className="py-2.5 pr-3 text-right font-semibold whitespace-nowrap text-[var(--tlkv-red)] tabular-nums">
                  {d.diffCashDong !== 0 ? <span className="block">TM {formatSignedDong(d.diffCashDong)}</span> : null}
                  {d.diffBankDong !== 0 ? <span className="block">NH {formatSignedDong(d.diffBankDong)}</span> : null}
                </td>
                {showResolution ? (
                  <td className="py-2.5 text-[12.5px]">
                    <span className="font-semibold">
                      {d.resolutionType ? RESOLUTION_LABEL[d.resolutionType] : ""}
                    </span>
                    {d.resolutionBasis ? <span className="block">{BASIS_LABEL[d.resolutionBasis]}</span> : null} {/* ECO0692_ANHNT - P26 - 28/12/2026 */}
                    {d.resolutionReason ? <span className="block">{d.resolutionReason}</span> : null}
                    <span className="block text-[var(--tlkv-muted)]">
                      {d.resolvedByEmail} · {formatWhen(d.resolvedAt)}
                    </span>
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ResolveModal({
  item,
  onClose,
  onDone,
}: {
  item: Discrepancy;
  onClose: () => void;
  onDone: (code: string) => void;
}) {
  const [type, setType] = useState<DiscrepancyResolutionType>("COUNTED_OK");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const needReason = type !== "COUNTED_OK";
  // START - ECO0692_ANHNT - P26 - 28/12/2026
  const [basis, setBasis] = useState<DiscrepancyResolutionBasis | null>(null);
  const canSubmit = needReason ? reason.trim().length > 0 : basis !== null;
  const basisAmounts: Record<DiscrepancyResolutionBasis, { cash: number; bank: number }> = {
    SYSTEM: { cash: item.expectedCashDong, bank: item.expectedBankDong },
    COUNTED: { cash: item.countedCashDong, bank: item.countedBankDong },
  };
  // END - ECO0692_ANHNT - P26 - 28/12/2026

  function submit() {
    if (!canSubmit) return;
    setError(null);
    start(async () => {
      const res = await resolveDiscrepancy({ id: item.id, resolutionType: type, basis, reason }); // ECO0692_ANHNT - P26 - 28/12/2026
      if (!res.ok) return setError(res.message);
      onDone(res.data.code || item.code);
    });
  }

  return (
    <Modal
      title={`Giải quyết ${item.code}`}
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium hover:bg-[var(--tlkv-bg)]"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={!canSubmit || pending}
            onClick={submit}
            className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white hover:bg-[var(--tlkv-red-hover)] active:scale-[0.98] disabled:opacity-40"
          >
            {pending ? "Đang lưu..." : "Hoàn tất"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 rounded-lg bg-[var(--tlkv-bg)] px-4 py-3 text-[13px]">
          <div>
            <p className="text-[12px] text-[var(--tlkv-muted)]">Người sở hữu</p>
            <p className="font-semibold">{item.ownerName || item.ownerEmail}</p>
            <p className="text-[12px] text-[var(--tlkv-muted)] tabular-nums">{formatWhen(item.sessionOpenedAt)}</p>
          </div>
          <div className="text-right tabular-nums">
            <p className="text-[12px] text-[var(--tlkv-muted)]">Lệch</p>
            {item.diffCashDong !== 0 ? (
              <p className="font-semibold text-[var(--tlkv-red)]">TM {formatSignedDong(item.diffCashDong)} đ</p>
            ) : null}
            {item.diffBankDong !== 0 ? (
              <p className="font-semibold text-[var(--tlkv-red)]">NH {formatSignedDong(item.diffBankDong)} đ</p>
            ) : null}
          </div>
        </div>

        <fieldset className="grid gap-2">
          <legend className="mb-1 text-[13px] font-medium">Cách giải quyết</legend>
          {(Object.keys(RESOLUTION_LABEL) as DiscrepancyResolutionType[]).map((k) => (
            <label
              key={k}
              className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-[13px] ${
                type === k ? "border-[var(--tlkv-red)] bg-[var(--tlkv-red-soft)]" : "border-[var(--tlkv-line)]"
              }`}
            >
              <input
                type="radio"
                name="resolution"
                checked={type === k}
                onChange={() => setType(k)}
                className="accent-[var(--tlkv-red)]"
              />
              <span className="font-medium">{RESOLUTION_LABEL[k]}</span>
            </label>
          ))}
        </fieldset>

        {/* START - ECO0692_ANHNT - P26 - 28/12/2026 */}
        {type === "COUNTED_OK" ? (
          <fieldset className="grid gap-2 pl-6">
            <legend className="mb-1 text-[13px] font-medium">Số tiền đúng</legend>
            {(Object.keys(BASIS_LABEL) as DiscrepancyResolutionBasis[]).map((b) => (
              <label
                key={b}
                className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-[13px] ${
                  basis === b ? "border-[var(--tlkv-red)] bg-[var(--tlkv-red-soft)]" : "border-[var(--tlkv-line)]"
                }`}
              >
                <input
                  type="radio"
                  name="resolution-basis"
                  checked={basis === b}
                  onChange={() => setBasis(b)}
                  className="accent-[var(--tlkv-red)]"
                />
                <span className="font-medium">{BASIS_LABEL[b]}</span>
                <span className="ml-auto text-right text-[12px] text-[var(--tlkv-muted)] tabular-nums">
                  <span className="block">TM {formatDong(basisAmounts[b].cash)}</span>
                  <span className="block">NH {formatDong(basisAmounts[b].bank)}</span>
                </span>
              </label>
            ))}
          </fieldset>
        ) : null}
        {/* END - ECO0692_ANHNT - P26 - 28/12/2026 */}

        {needReason ? (
          <div className="grid gap-2">
            <label htmlFor="resolve-reason" className="text-[13px] font-medium">
              Lý do
            </label>
            <textarea
              id="resolve-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              className="rounded-lg border border-[var(--tlkv-line)] px-3 py-2 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
            />
            {!reason.trim() ? (
              <p className="text-[12.5px] text-[var(--tlkv-red)]">Bắt buộc nhập lý do.</p>
            ) : null}
          </div>
        ) : null}

        <ErrorLine message={error} />
      </div>
    </Modal>
  );
}
// END - Cursor - P23 - 25/12/2026
