"use client";

// START - Cursor - P24 - 26/12/2026
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle } from "@phosphor-icons/react";
import {
  markGoldFundDiscrepanciesSeen,
  refreshGoldFundDiscrepancies,
  refreshGoldFundSessions, // ECO0692_ANHNT - P26 - 28/12/2026
} from "./actions";
import { formatSignedQty, formatWhen, GROUP_LABEL } from "./format"; // ECO0692_ANHNT - P26 - 28/12/2026
// START - ECO0692_ANHNT - P26 - 28/12/2026
import {
  GOLD_BASIS_LABEL,
  GOLD_PHASE_LABEL,
  GOLD_RESOLUTION_LABEL,
  GoldDiscrepancyResolveModal,
} from "./GoldDiscrepancyResolveModal";
import type { GoldDiscrepancy, GoldDiscrepancyPage, GoldFundSessionPage, GoldFundSessionRow } from "./types";

type Tab = "open" | "history" | "sessions" | "ledger";

const CLOSE_REASON_LABEL: Record<string, string> = {
  shift_close: "Đóng ca",
  logout: "Đăng xuất",
  relogin: "Đăng nhập lại",
  auth_session_ended: "Hết phiên",
  auto_end_of_day: "Hết giờ làm",
  main_closed: "Quỹ chính đóng",
};
// END - ECO0692_ANHNT - P26 - 28/12/2026

const LIMIT = 10;

export function GoldFundAdminPanel({
  canResolve,
  initialOpen,
  initialHistory,
  initialSessions, // ECO0692_ANHNT - P26 - 28/12/2026
  children,
}: {
  canResolve: boolean;
  initialOpen: GoldDiscrepancyPage;
  initialHistory: GoldDiscrepancyPage;
  initialSessions: GoldFundSessionPage; // ECO0692_ANHNT - P26 - 28/12/2026
  children: ReactNode;
}) {
  const router = useRouter();
  // START - ECO0692_ANHNT - P26 - 28/12/2026
  const [tab, setTab] = useState<Tab>("open");
  const [sessionPage, setSessionPage] = useState(initialSessions);
  const [uncheckedOnly, setUncheckedOnly] = useState(false);
  // END - ECO0692_ANHNT - P26 - 28/12/2026
  const [openPage, setOpenPage] = useState(initialOpen);
  const [historyPage, setHistoryPage] = useState(initialHistory);
  const [selected, setSelected] = useState<GoldDiscrepancy | null>(null);
  const [resolving, setResolving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, startLoad] = useTransition();
  const markedRef = useRef(false);

  useEffect(() => {
    if (markedRef.current) return;
    markedRef.current = true;
    void markGoldFundDiscrepanciesSeen().then((res) => {
      if (res.ok) router.refresh();
    });
  }, [router]);

  function load(status: "OPEN" | "RESOLVED", offset = 0) {
    startLoad(async () => {
      const res = await refreshGoldFundDiscrepancies({ status, limit: LIMIT, offset });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      if (status === "OPEN") setOpenPage(res.data);
      else setHistoryPage(res.data);
    });
  }

  // START - ECO0692_ANHNT - P26 - 28/12/2026
  function loadSessions(onlyUnchecked: boolean, offset = 0) {
    startLoad(async () => {
      const res = await refreshGoldFundSessions({ uncheckedOnly: onlyUnchecked, limit: LIMIT, offset });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setSessionPage(res.data);
    });
  }

  function onResolved(code: string) {
    setNotice(`Đã giải quyết ${code}.`);
    setResolving(false);
    setSelected(null);
    load("OPEN", 0);
    load("RESOLVED", 0);
    router.refresh();
  }
  // END - ECO0692_ANHNT - P26 - 28/12/2026

  const page = tab === "history" ? historyPage : openPage;
  const pageStatus = tab === "history" ? "RESOLVED" : "OPEN"; // ECO0692_ANHNT - P26 - 28/12/2026

  return (
    <div className="space-y-4">
      <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
        <h1 className="text-[20px] font-semibold tracking-tight">Quỹ vàng</h1>
        <div className="mt-4 flex flex-wrap gap-1">
          {(
            [
              ["open", "Kiểm tra lệch tồn"],
              ["history", "Lịch sử"],
              ["sessions", "Phiên làm việc"], // ECO0692_ANHNT - P26 - 28/12/2026
              ["ledger", "Sổ quỹ NV"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`h-8 rounded-md px-2.5 text-[12px] font-semibold ${
                tab === id ? "bg-[var(--tlkv-red)] text-white" : "text-[var(--tlkv-muted)] hover:bg-[var(--tlkv-bg)]"
              }`}
            >
              {label}
              {id === "open" && openPage.total > 0 ? ` (${openPage.total})` : ""}
            </button>
          ))}
        </div>
      </section>

      {error ? <p className="text-[13px] text-[var(--tlkv-red)]">{error}</p> : null}
      {notice ? <p className="text-[13px] text-[var(--tlkv-green)]">{notice}</p> : null}

      {tab === "ledger" ? children : null}

      {/* START - ECO0692_ANHNT - P26 - 28/12/2026 */}
      {tab === "sessions" ? (
        <SessionsSection
          page={sessionPage}
          loading={loading}
          uncheckedOnly={uncheckedOnly}
          onToggleUnchecked={(v) => {
            setUncheckedOnly(v);
            loadSessions(v, 0);
          }}
          onPage={(offset) => loadSessions(uncheckedOnly, offset)}
        />
      ) : null}
      {/* END - ECO0692_ANHNT - P26 - 28/12/2026 */}

      {tab === "open" || tab === "history" ? (
        <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[15px] font-semibold">
              {tab === "open" ? "Phiên đang lệch" : "Lịch sử giải quyết"}
            </h2>
            {tab === "open" && canResolve ? (
              <button
                type="button"
                disabled={!selected}
                onClick={() => setResolving(true)}
                className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white disabled:opacity-40"
              >
                Giải quyết
              </button>
            ) : null}
          </div>
          {loading ? (
            <p className="py-10 text-center text-[13px] text-[var(--tlkv-muted)]">Đang tải...</p>
          ) : page.items.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-12 text-[var(--tlkv-muted)]">
              <CheckCircle size={30} className="text-[var(--tlkv-green)]" />
              <p className="text-[13px]">{tab === "open" ? "Không còn phiên lệch." : "Chưa có lịch sử."}</p>
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              {/* START - ECO0692_ANHNT - P26 - 28/12/2026 */}
              <table className="w-full min-w-[880px] text-left text-[13px]">
                <thead className="text-[12px] text-[var(--tlkv-muted)]">
                  <tr className="border-b border-[var(--tlkv-line)]">
                    <th className="py-2 pr-3 font-medium">Phiếu</th>
                    <th className="py-2 pr-3 font-medium">Ca</th>
                    <th className="py-2 pr-3 font-medium">Người sở hữu</th>
                    <th className="py-2 pr-3 font-medium">Lệch TS</th>
                    <th className="py-2 pr-3 font-medium">Lệch TT</th>
                    <th className="py-2 pr-3 font-medium">Lệch khác</th>
                    <th className="py-2 pr-3 font-medium">Thời điểm</th>
                    {tab === "history" ? <th className="py-2 font-medium">Giải quyết</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {page.items.map((row) => (
                    <tr
                      key={row.id}
                      onClick={() => tab === "open" && canResolve && setSelected(row)}
                      className={`border-b border-[var(--tlkv-line)] align-top ${
                        selected?.id === row.id ? "bg-[var(--tlkv-red-soft)]" : ""
                      } ${tab === "open" && canResolve ? "cursor-pointer" : ""}`}
                    >
                      <td className="py-2 pr-3 font-medium">{row.code}</td>
                      <td className="py-2 pr-3">{GOLD_PHASE_LABEL[row.phase]}</td>
                      <td className="py-2 pr-3">{row.ownerName || row.ownerEmail}</td>
                      <td className="py-2 pr-3 tabular-nums">{formatSignedQty(row.diffJewelry)}</td>
                      <td className="py-2 pr-3 tabular-nums">{formatSignedQty(row.diffInvestment)}</td>
                      <td className="py-2 pr-3 tabular-nums">{formatSignedQty(row.diffOther)}</td>
                      <td className="py-2 pr-3">{formatWhen(row.createdAt)}</td>
                      {tab === "history" ? (
                        <td className="py-2 text-[12.5px]">
                          {row.resolutionType ? (
                            <span className="block font-medium">{GOLD_RESOLUTION_LABEL[row.resolutionType]}</span>
                          ) : null}
                          {row.resolutionBasis ? (
                            <span className="block">{GOLD_BASIS_LABEL[row.resolutionBasis]}</span>
                          ) : null}
                          {row.resolutionReason ? (
                            <span className="block text-[var(--tlkv-muted)]">{row.resolutionReason}</span>
                          ) : null}
                          {row.lines.length > 0 ? (
                            <ul className="mt-1 space-y-0.5 tabular-nums">
                              {row.lines.map((l) => (
                                <li key={l.skuId}>
                                  {l.skuCode} ({GROUP_LABEL[l.group]}) {formatSignedQty(l.quantity)}
                                </li>
                              ))}
                            </ul>
                          ) : null}
                          {row.resolvedByEmail ? (
                            <span className="mt-1 block text-[var(--tlkv-muted)]">
                              {row.resolvedByEmail}
                              {row.resolvedAt ? ` · ${formatWhen(row.resolvedAt)}` : ""}
                            </span>
                          ) : null}
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
              <Pager page={page} onPage={(offset) => load(pageStatus, offset)} />
              {/* END - ECO0692_ANHNT - P26 - 28/12/2026 */}
            </div>
          )}
        </section>
      ) : null}

      {/* START - ECO0692_ANHNT - P26 - 28/12/2026 */}
      {resolving && selected ? (
        <GoldDiscrepancyResolveModal item={selected} onClose={() => setResolving(false)} onDone={onResolved} />
      ) : null}
      {/* END - ECO0692_ANHNT - P26 - 28/12/2026 */}
    </div>
  );
}

// START - ECO0692_ANHNT - P26 - 28/12/2026
function Pager({
  page,
  onPage,
}: {
  page: { total: number; limit: number; offset: number };
  onPage: (offset: number) => void;
}) {
  if (page.total <= page.limit) return null;
  const from = page.offset + 1;
  const to = Math.min(page.offset + page.limit, page.total);
  return (
    <div className="mt-3 flex items-center justify-end gap-2 text-[12.5px] text-[var(--tlkv-muted)]">
      <span className="tabular-nums">
        {from}–{to} / {page.total}
      </span>
      <button
        type="button"
        disabled={page.offset === 0}
        onClick={() => onPage(Math.max(0, page.offset - page.limit))}
        className="h-8 rounded-lg border border-[var(--tlkv-line)] px-3 font-medium disabled:opacity-40"
      >
        Trước
      </button>
      <button
        type="button"
        disabled={to >= page.total}
        onClick={() => onPage(page.offset + page.limit)}
        className="h-8 rounded-lg border border-[var(--tlkv-line)] px-3 font-medium disabled:opacity-40"
      >
        Sau
      </button>
    </div>
  );
}

function diffText(j: number | null, i: number | null, o: number | null): string {
  if (j == null && i == null && o == null) return "-";
  const parts = [
    j ? `TS ${formatSignedQty(j)}` : null,
    i ? `TT ${formatSignedQty(i)}` : null,
    o ? `Khác ${formatSignedQty(o)}` : null,
  ].filter(Boolean);
  return parts.length === 0 ? "Khớp" : parts.join(" · ");
}

function closeLabel(row: GoldFundSessionRow): string {
  if (row.status === "ACTIVE") return "Đang mở";
  return CLOSE_REASON_LABEL[row.closeReason ?? ""] ?? row.closeReason ?? "-";
}

function SessionsSection({
  page,
  loading,
  uncheckedOnly,
  onToggleUnchecked,
  onPage,
}: {
  page: GoldFundSessionPage;
  loading: boolean;
  uncheckedOnly: boolean;
  onToggleUnchecked: (v: boolean) => void;
  onPage: (offset: number) => void;
}) {
  return (
    <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold">Phiên quỹ vàng chính</h2>
        <label className="flex items-center gap-2 text-[13px] font-medium">
          <input
            type="checkbox"
            checked={uncheckedOnly}
            onChange={(e) => onToggleUnchecked(e.target.checked)}
            className="accent-[var(--tlkv-red)]"
          />
          Chưa kiểm tồn
        </label>
      </div>
      {loading ? (
        <p className="py-10 text-center text-[13px] text-[var(--tlkv-muted)]">Đang tải...</p>
      ) : page.items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-12 text-[var(--tlkv-muted)]">
          <CheckCircle size={30} className="text-[var(--tlkv-green)]" />
          <p className="text-[13px]">Không có phiên.</p>
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[880px] text-left text-[13px]">
            <thead className="text-[12px] text-[var(--tlkv-muted)]">
              <tr className="border-b border-[var(--tlkv-line)]">
                <th className="py-2 pr-3 font-medium">Quỹ</th>
                <th className="py-2 pr-3 font-medium">Người sở hữu</th>
                <th className="py-2 pr-3 font-medium">Mở ca</th>
                <th className="py-2 pr-3 font-medium">Lệch mở ca</th>
                <th className="py-2 pr-3 font-medium">Kết thúc</th>
                <th className="py-2 pr-3 font-medium">Lệch đóng ca</th>
                <th className="py-2 font-medium">Kiểm tồn cuối</th>
              </tr>
            </thead>
            <tbody>
              {page.items.map((row) => (
                <tr key={row.id} className="border-b border-[var(--tlkv-line)]">
                  <td className="py-2 pr-3 font-medium">{row.accountCode}</td>
                  <td className="py-2 pr-3">{row.ownerName || row.ownerEmail}</td>
                  <td className="py-2 pr-3">{formatWhen(row.openedAt)}</td>
                  <td className="py-2 pr-3 tabular-nums">
                    {diffText(row.openDiffJewelry, row.openDiffInvestment, row.openDiffOther)}
                  </td>
                  <td className="py-2 pr-3">
                    <span className="block">{closeLabel(row)}</span>
                    {row.closedAt ? (
                      <span className="block text-[12px] text-[var(--tlkv-muted)]">{formatWhen(row.closedAt)}</span>
                    ) : null}
                  </td>
                  <td className="py-2 pr-3 tabular-nums">
                    {row.closeCheck === "CHECKED"
                      ? diffText(row.closeDiffJewelry, row.closeDiffInvestment, row.closeDiffOther)
                      : "-"}
                  </td>
                  <td className="py-2">
                    {row.closeCheck === "UNCHECKED" ? (
                      <span className="rounded-md bg-[var(--tlkv-red-soft)] px-2 py-0.5 text-[12px] font-semibold text-[var(--tlkv-red)]">
                        Chưa kiểm tồn
                      </span>
                    ) : row.closeCheck === "CHECKED" ? (
                      <span className="text-[12.5px] font-medium text-[var(--tlkv-green)]">Đã kiểm tồn</span>
                    ) : (
                      "-"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager page={page} onPage={onPage} />
        </div>
      )}
    </section>
  );
}
// END - ECO0692_ANHNT - P26 - 28/12/2026
// END - Cursor - P24 - 26/12/2026
