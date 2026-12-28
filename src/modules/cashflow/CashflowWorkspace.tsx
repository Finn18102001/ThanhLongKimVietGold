"use client";

import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react"; // Cursor - cashflow-obligations-stuck-loading - 22/12/2026
import Link from "next/link";
import {
  ArrowsLeftRight,
  Bank,
  FileXls,
  MagnifyingGlass,
  Minus,
  Money,
  Plus,
  Wallet,
} from "@phosphor-icons/react";
import { downloadCsv } from "@/shared/lib/csv";
import { formatDong } from "@/shared/lib/money";
import { DongInput } from "@/shared/ui/DongInput";
import {
  depositCash,
  exportCashLedger,
  fetchCapitalSnapshot,
  fetchCashflowOverview,
  fetchCashLedger,
  fetchCashObligations,
  fetchCashPeriodSummary,
  transferCash,
  withdrawCash,
} from "./actions";
import { CashObligationsTab } from "./CashObligationsTab";
import type {
  CapitalSnapshot,
  CashAccountCard,
  CashflowOverview,
  CashLedgerPage,
  CashObligationRow,
  CashPeriodSummary,
  CashTxnType,
} from "./types";
import { TXN_TYPE_LABEL } from "./types";
import { BranchScopeSelect } from "@/modules/branch/components/BranchScopeSelect";

type ModalKind = "deposit" | "withdraw" | "transfer" | null;

const TXN_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "", label: "Tất cả loại" },
  { value: "SALE_PAYMENT", label: "Thu bán hàng" },
  { value: "SALE_VOID_REFUND", label: "Hủy HĐ — hoàn tiền" },
  { value: "PURCHASE_PAYMENT", label: "Chi mua hàng" },
  { value: "PURCHASE_VOID_RECLAIM", label: "Hủy mua — hoàn tiền đã trả" },
  { value: "RECEIVABLE_COLLECTION", label: "Thu công nợ" },
  { value: "PAYABLE_PAYMENT", label: "Chi trả nợ" },
  { value: "OTHER_INCOME", label: "Thu khác" },
  { value: "OTHER_EXPENSE", label: "Chi khác" },
  { value: "TRANSFER", label: "Chuyển quỹ" },
];

function txnTone(type: CashTxnType): string {
  if (
    type === "SALE_PAYMENT" ||
    type === "RECEIVABLE_COLLECTION" ||
    type === "OTHER_INCOME" ||
    type === "PURCHASE_VOID_RECLAIM"
  ) {
    return "bg-[var(--tlkv-green-soft)] text-[var(--tlkv-green)]";
  }
  if (
    type === "PURCHASE_PAYMENT" ||
    type === "PAYABLE_PAYMENT" ||
    type === "OTHER_EXPENSE" ||
    type === "SALE_VOID_REFUND"
  ) {
    return "bg-[var(--tlkv-red-soft)] text-[var(--tlkv-red)]";
  }
  return "bg-[var(--tlkv-violet-soft)] text-[var(--tlkv-violet)]";
}

const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;

type CashflowTab = "ledger" | "obligations";

export function CashflowWorkspace({
  initialOverview,
  initialLedger,
  initialCapital,
  initialPeriod,
  initialFrom,
  initialTo,
  initialLoadWarnings = [],
  canMutate = true,
  canSeeAllBranches = false,
  initialAllBranches = false,
}: {
  initialOverview: CashflowOverview;
  initialLedger: CashLedgerPage;
  initialCapital: CapitalSnapshot;
  initialPeriod: CashPeriodSummary;
  initialFrom: string;
  initialTo: string;
  /** Partial load failures — empty KPI must not silently look like “zero business”. */
  initialLoadWarnings?: string[];
  canMutate?: boolean;
  canSeeAllBranches?: boolean;
  initialAllBranches?: boolean;
}) {
  const [overview, setOverview] = useState(initialOverview);
  const [ledger, setLedger] = useState(initialLedger);
  const [capital, setCapital] = useState(initialCapital);
  const [period, setPeriod] = useState(initialPeriod);
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  const [accountId, setAccountId] = useState("");
  const [txnType, setTxnType] = useState("");
  const [direction, setDirection] = useState("");
  const [q, setQ] = useState("");
  const [pageSize, setPageSize] = useState(initialLedger.limit || 50);
  const [offset, setOffset] = useState(initialLedger.offset || 0);
  const [error, setError] = useState<string | null>(
    initialLoadWarnings.length > 0 ? initialLoadWarnings.join(" ") : null,
  );
  const [pending, startTransition] = useTransition();
  const [modal, setModal] = useState<ModalKind>(null);
  const [tab, setTab] = useState<CashflowTab>("ledger");
  const [allBranches, setAllBranches] = useState(initialAllBranches);
  // START - ECO0692_ANHNT - perf-cashflow-invoice - 16/12/2026
  const [obligations, setObligations] = useState<CashObligationRow[] | null>(null);
  const [obligationsLoading, setObligationsLoading] = useState(false);

  // START - Cursor - cashflow-obligations-stuck-loading - 22/12/2026
  const obligationsRequested = useRef(false);

  useEffect(() => {
    obligationsRequested.current = false;
    setObligations(null);
  }, [allBranches]);

  useEffect(() => {
    if (tab !== "obligations" || obligationsRequested.current) return;
    obligationsRequested.current = true;
    setObligationsLoading(true);
    fetchCashObligations(allBranches)
      .then((rows) => setObligations(rows))
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Không tải được công nợ.");
        setObligations([]);
      })
      .finally(() => setObligationsLoading(false));
  }, [tab, allBranches]);
  // END - Cursor - cashflow-obligations-stuck-loading - 22/12/2026
  // END - ECO0692_ANHNT - perf-cashflow-invoice - 16/12/2026

  // START - Cursor - P23 - 25/12/2026
  const accounts = useMemo(
    () =>
      overview.accounts.length > 0
        ? overview.accounts
        : ([overview.cash, overview.bank].filter(Boolean) as CashAccountCard[]),
    [overview.accounts, overview.cash, overview.bank],
  );
  const filteredPeriod = accountId
    ? (period.accounts.find((a) => a.accountId === accountId) ?? null)
    : null;
  // END - Cursor - P23 - 25/12/2026

  const currentPage = Math.floor(offset / pageSize) + 1;
  const pageCount = Math.max(1, Math.ceil(ledger.total / pageSize));

  function ledgerFilters(nextOffset = offset, nextLimit = pageSize) {
    return {
      from,
      to,
      accountId: accountId || null,
      txnType: txnType || null,
      direction: direction || null,
      q: q || null,
      limit: nextLimit,
      offset: nextOffset,
      allBranches,
    };
  }

  function refreshAll(nextFrom = from, nextTo = to, nextOffset = 0, nextAll = allBranches) {
    startTransition(async () => {
      try {
        const [nextOverview, nextLedger, nextCapital, nextPeriod] = await Promise.all([
          fetchCashflowOverview(nextAll),
          fetchCashLedger({
            ...ledgerFilters(nextOffset, pageSize),
            from: nextFrom,
            to: nextTo,
            allBranches: nextAll,
          }),
          fetchCapitalSnapshot(nextAll),
          fetchCashPeriodSummary(nextFrom, nextTo, nextAll),
        ]);
        setOverview(nextOverview);
        setLedger(nextLedger);
        setCapital(nextCapital);
        setPeriod(nextPeriod);
        setOffset(nextOffset);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Không tải được dòng tiền");
      }
    });
  }

  function loadLedgerPage(nextOffset: number, nextLimit = pageSize) {
    startTransition(async () => {
      try {
        const nextLedger = await fetchCashLedger(ledgerFilters(nextOffset, nextLimit));
        setLedger(nextLedger);
        setOffset(nextOffset);
        setPageSize(nextLimit);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Không tải được lịch sử");
      }
    });
  }

  function exportExcel() {
    startTransition(async () => {
      try {
        const [exported, periodExport] = await Promise.all([
          exportCashLedger({
            from,
            to,
            accountId: accountId || null,
            txnType: txnType || null,
            direction: direction || null,
            q: q || null,
            allBranches,
          }),
          fetchCashPeriodSummary(from, to, allBranches),
        ]);

        const blank = ["", "", "", "", "", "", "", "", "", "", "", ""];
        const summaryBlock: Array<Array<string | number>> = [
          [`Tóm tắt ${from} → ${to}`, "", "", "", "", "", "", "", "", "", "", ""],
          [
            "Tài khoản",
            "Loại",
            "Tồn đầu ngày",
            "Tổng thu",
            "Tổng chi",
            "Tồn cuối ngày",
            "",
            "",
            "",
            "",
            "",
            "",
          ],
        ];
        for (const row of [periodExport.cash, periodExport.bank]) {
          if (!row) continue;
          summaryBlock.push([
            `${row.accountName} (${row.accountCode})`,
            row.accountType === "CASH" ? "Tiền mặt" : "Chuyển khoản",
            row.openingDong,
            row.inDong,
            row.outDong,
            row.closingDong,
            "",
            "",
            "",
            "",
            "",
            "",
          ]);
        }
        summaryBlock.push([
          "Tổng hợp",
          "Tiền mặt + CK",
          periodExport.total.openingDong,
          periodExport.total.inDong,
          periodExport.total.outDong,
          periodExport.total.closingDong,
          "",
          "",
          "",
          "",
          "",
          "",
        ]);
        summaryBlock.push(blank);

        downloadCsv(
          `dong-tien-${from}_${to}.csv`,
          [
            "Thời gian",
            "Loại giao dịch",
            "Hướng",
            "Số tiền",
            "Số dư sau",
            "Nội dung",
            "Tài khoản",
            "Mã TK",
            "Tham chiếu",
            "Người thực hiện",
            "Tên khách hàng",
            "CCCD",
            "Cơ sở",
          ],
          [
            ...summaryBlock,
            ...exported.items.map((row) => [
              formatDateTime(row.occurredAt),
              TXN_TYPE_LABEL[row.txnType] ?? row.txnType,
              row.direction === "IN" ? "Thu" : "Chi",
              row.amountDong,
              row.balanceAfterDong,
              row.content,
              row.accountName,
              row.accountCode,
              row.referenceCode ?? "",
              row.actorEmail,
              row.customerName ?? "",
              row.customerCitizenId ?? "",
              row.branchName ?? "",
            ]),
          ],
        );
        setPeriod(periodExport);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Không xuất được Excel");
      }
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight">Quản lý dòng tiền</h1>
          <p className="mt-1 text-[13px] text-[var(--tlkv-muted)]">
            Theo dõi tiền mặt, ngân hàng, thu/chi và vốn hàng hóa. Số liệu lấy từ giao dịch thực tế.
          </p>
        </div>
        {canMutate ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setModal("deposit")}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[var(--tlkv-red)] px-3 text-[13px] font-semibold text-white"
            >
              <Plus size={14} weight="bold" />
              Nạp tiền
            </button>
            <button
              type="button"
              onClick={() => setModal("withdraw")}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[13px] font-semibold"
            >
              <Minus size={14} weight="bold" />
              Rút tiền
            </button>
            <button
              type="button"
              onClick={() => setModal("transfer")}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[13px] font-semibold"
            >
              <ArrowsLeftRight size={14} weight="bold" />
              Chuyển tiền
            </button>
          </div>
        ) : (
          <p className="rounded-lg bg-[var(--tlkv-bg)] px-3 py-2 text-[12px] text-[var(--tlkv-muted)]">
            Tài khoản chỉ xem — không nạp/rút/chuyển quỹ.
          </p>
        )}
      </div>

      {error ? <p className="text-[13px] text-[var(--tlkv-red)]">{error}</p> : null}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--tlkv-line)] bg-white px-4 py-3 shadow-[var(--tlkv-shadow)]">
        <div>
          <p className="text-[13px] font-semibold">Quỹ tiền nhân viên</p>
          <p className="mt-0.5 text-[12px] text-[var(--tlkv-muted)]">
            CRUD tài khoản, nạp/phân bổ ±, sổ biến động, CTCT và hàng đợi YC thu/chi — tại màn Quỹ tiền
            NV (không quản lý tại sổ CASH/BANK bên dưới).
          </p>
        </div>
        <Link
          href="/fund-cash"
          className="inline-flex h-9 shrink-0 items-center rounded-lg bg-[var(--tlkv-red)] px-3 text-[13px] font-semibold text-white"
        >
          Quản lý Quỹ tiền NV
        </Link>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: "ledger", label: "Sổ quỹ" },
            { id: "obligations", label: "Đơn cần thu / chi" },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`h-9 rounded-full px-4 text-[13px] font-medium active:scale-[0.98] ${
              tab === item.id
                ? "bg-[var(--tlkv-red)] text-white"
                : "bg-white shadow-[var(--tlkv-shadow)] hover:bg-[var(--tlkv-red-soft)]"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* START - ECO0692_ANHNT - perf-cashflow-invoice - 16/12/2026 */}
      {tab === "obligations" ? (
        obligationsLoading || obligations == null ? (
          <div className="rounded-[12px] bg-white p-5 text-[13px] text-[var(--tlkv-muted)] shadow-[var(--tlkv-shadow)]">
            Đang tải công nợ...
          </div>
        ) : (
          <CashObligationsTab rows={obligations} />
        )
      ) : null}
      {/* END - ECO0692_ANHNT - perf-cashflow-invoice - 16/12/2026 */}

      {tab === "ledger" ? (
      <>
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        {overview.cash ? (
          <AccountCard
            account={overview.cash}
            icon="cash"
            period={period.cash}
            periodLabel={`${period.from} → ${period.to}`}
          />
        ) : null}
        {overview.bank ? (
          <AccountCard
            account={overview.bank}
            icon="bank"
            period={period.bank}
            periodLabel={`${period.from} → ${period.to}`}
          />
        ) : null}
        <article className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[13px] text-[var(--tlkv-muted)]">Tổng hợp (TM + CK)</p>
              <p className="mt-2 text-[26px] font-bold tracking-tight text-[var(--tlkv-red)]">
                {formatDong(period.total.closingDong || overview.availableDong)}
              </p>
              <p className="mt-1 text-[11px] text-[var(--tlkv-muted)]">
                Tồn cuối khoảng {period.from} → {period.to}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--tlkv-red-soft)] text-[var(--tlkv-red)]">
              <Wallet size={20} weight="bold" />
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 text-[12px] sm:grid-cols-4">
            <Stat label="Tồn đầu" value={formatDong(period.total.openingDong)} />
            <Stat label="Tổng thu" value={formatDong(period.total.inDong)} tone="in" />
            <Stat label="Tổng chi" value={formatDong(period.total.outDong)} tone="out" />
            <Stat label="Tồn cuối" value={formatDong(period.total.closingDong)} />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-[var(--tlkv-line)] pt-3 text-[12px]">
            <Stat label="Phải thu" value={formatDong(overview.receivableDong)} />
            <Stat label="Phải chi" value={formatDong(overview.payableDong)} />
          </div>
        </article>
      </section>

      <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-[15px] font-semibold">Lịch sử giao dịch</h2>
          <div className="flex flex-wrap gap-2">
            {canSeeAllBranches ? (
              <BranchScopeSelect
                allBranches={allBranches}
                onChange={(next) => {
                  setAllBranches(next);
                  setAccountId("");
                  refreshAll(from, to, 0, next);
                }}
              />
            ) : null}
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            />
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            />
            <select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            >
              <option value="">Tất cả tài khoản</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <select
              value={txnType}
              onChange={(e) => setTxnType(e.target.value)}
              className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            >
              {TXN_OPTIONS.map((opt) => (
                <option key={opt.value || "all"} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              value={direction}
              onChange={(e) => setDirection(e.target.value)}
              className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            >
              <option value="">Thu / Chi</option>
              <option value="IN">Thu</option>
              <option value="OUT">Chi</option>
            </select>
            <label className="relative">
              <MagnifyingGlass
                size={16}
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--tlkv-faint)]"
              />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Tìm nội dung, mã, nhân viên..."
                className="h-10 w-[220px] rounded-lg border border-[var(--tlkv-line)] pr-3 pl-9 text-[13px]"
              />
            </label>
            <button
              type="button"
              disabled={pending}
              onClick={() => refreshAll(from, to, 0)}
              className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white disabled:opacity-60"
            >
              Lọc
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => exportExcel()}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[13px] font-semibold disabled:opacity-60"
            >
              <FileXls size={14} />
              Xuất Excel
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {/* START - Cursor - P23 - 25/12/2026 */}
          <MiniKpi label="Tồn đầu (theo lọc TK)" value={formatDong(
            filteredPeriod ? filteredPeriod.openingDong : period.total.openingDong,
          )} />
          <MiniKpi label="Tổng thu" value={formatDong(ledger.sumInDong)} />
          <MiniKpi label="Tổng chi" value={formatDong(ledger.sumOutDong)} />
          <MiniKpi label="Tồn cuối (theo lọc TK)" value={formatDong(
            filteredPeriod ? filteredPeriod.closingDong : period.total.closingDong,
          )} />
          {/* END - Cursor - P23 - 25/12/2026 */}
        </div>

        <div className={`mt-4 overflow-x-auto ${pending ? "opacity-60" : ""}`}>
          <table className="w-full min-w-[1180px] text-left text-[13px]">
            <thead className="text-[12px] text-[var(--tlkv-muted)]">
              <tr className="border-b border-[var(--tlkv-line)]">
                <th className="py-2 pr-4 font-medium whitespace-nowrap">Thời gian</th>
                <th className="py-2 pr-4 font-medium whitespace-nowrap">Loại giao dịch</th>
                <th className="py-2 pr-4 font-medium">Nội dung</th>
                <th className="py-2 pr-4 font-medium whitespace-nowrap">Tài khoản</th>
                <th className="py-2 pr-4 text-right font-medium whitespace-nowrap">Thu</th>
                <th className="py-2 pr-4 text-right font-medium whitespace-nowrap">Chi</th>
                <th className="min-w-[132px] py-2 pr-5 text-right font-medium whitespace-nowrap">
                  Số dư sau
                </th>
                <th className="min-w-[112px] py-2 pr-5 font-medium whitespace-nowrap">Tham chiếu</th>
                <th className="min-w-[140px] py-2 font-medium whitespace-nowrap">Nhân viên</th>
              </tr>
            </thead>
            <tbody>
              {ledger.items.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-[var(--tlkv-muted)]">
                    Chưa có giao dịch trong khoảng lọc.
                  </td>
                </tr>
              ) : (
                ledger.items.map((row) => (
                  <tr key={row.id} className="border-b border-[var(--tlkv-line)]">
                    <td className="py-2.5 pr-4 whitespace-nowrap tabular-nums">
                      {formatDateTime(row.occurredAt)}
                    </td>
                    <td className="py-2.5 pr-4 whitespace-nowrap">
                      <span
                        className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ${txnTone(row.txnType)}`}
                      >
                        {TXN_TYPE_LABEL[row.txnType] ?? row.txnType}
                      </span>
                    </td>
                    <td className="max-w-[240px] py-2.5 pr-4">{row.content}</td>
                    <td className="py-2.5 pr-4 whitespace-nowrap">{row.accountName}</td>
                    <td className="py-2.5 pr-4 text-right tabular-nums whitespace-nowrap text-[var(--tlkv-green)]">
                      {row.direction === "IN" && row.txnType !== "TRANSFER"
                        ? `+${formatDong(row.amountDong)}`
                        : row.direction === "IN"
                          ? formatDong(row.amountDong)
                          : ""}
                    </td>
                    <td className="py-2.5 pr-4 text-right tabular-nums whitespace-nowrap text-[var(--tlkv-red)]">
                      {row.direction === "OUT" ? `-${formatDong(row.amountDong)}` : ""}
                    </td>
                    <td className="min-w-[132px] py-2.5 pr-5 text-right tabular-nums font-medium whitespace-nowrap">
                      {formatDong(row.balanceAfterDong)}
                    </td>
                    <td className="min-w-[112px] py-2.5 pr-5 font-mono text-[12px] whitespace-nowrap">
                      {row.referenceCode ?? "-"}
                    </td>
                    <td className="min-w-[140px] py-2.5 whitespace-nowrap">
                      {row.actorEmail.split("@")[0] ?? row.actorEmail}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-[12px] text-[var(--tlkv-muted)]">
          <p>
            Trang {currentPage}/{pageCount} · {ledger.total} giao dịch. Chuyển tiền nội bộ không tính
            vào tổng thu/chi.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5">
              <span>Số dòng/trang</span>
              <select
                value={pageSize}
                disabled={pending}
                onChange={(e) => loadLedgerPage(0, Number(e.target.value))}
                className="h-8 rounded-lg border border-[var(--tlkv-line)] px-2 text-[12px]"
              >
                {PAGE_SIZE_OPTIONS.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              disabled={pending || currentPage <= 1}
              onClick={() => loadLedgerPage(Math.max(0, offset - pageSize))}
              className="h-8 rounded-lg border border-[var(--tlkv-line)] px-2 disabled:opacity-40"
            >
              Trước
            </button>
            <button
              type="button"
              disabled={pending || currentPage >= pageCount}
              onClick={() => loadLedgerPage(offset + pageSize)}
              className="h-8 rounded-lg border border-[var(--tlkv-line)] px-2 disabled:opacity-40"
            >
              Sau
            </button>
          </div>
        </div>
      </section>

      <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
        <h2 className="text-[15px] font-semibold">Vốn hàng hóa</h2>
        <p className="mt-1 text-[13px] text-[var(--tlkv-muted)]">
          Tổng vốn tồn kho theo giá vốn nhập thực tế (không dùng giá bán).
        </p>
        <p className="mt-3 text-[22px] font-bold">{formatDong(capital.totalDong)}</p>
        <div className="mt-4 space-y-3">
          {capital.groups.length === 0 ? (
            <p className="text-[13px] text-[var(--tlkv-muted)]">Chưa có tồn kho có giá vốn.</p>
          ) : (
            capital.groups.map((group) => (
              <div key={group.groupName}>
                <div className="mb-1 flex items-center justify-between text-[13px]">
                  <span>{group.groupName}</span>
                  <span className="tabular-nums font-medium">
                    {formatDong(group.capitalDong)} ({group.sharePercent}%)
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[var(--tlkv-bg)]">
                  <div
                    className="h-full rounded-full bg-[var(--tlkv-red)]"
                    style={{ width: `${Math.min(100, Math.max(0, group.sharePercent))}%` }}
                  />
                </div>
              </div>
            ))
          )}
        </div>
      </section>
      </>
      ) : null}

      {modal ? (
        <CashActionModal
          kind={modal}
          accounts={accounts}
          onClose={() => setModal(null)}
          onDone={() => {
            setModal(null);
            refreshAll();
          }}
          onError={setError}
        />
      ) : null}
    </div>
  );
}

function AccountCard({
  account,
  icon,
  period,
  periodLabel,
}: {
  account: CashAccountCard;
  icon: "cash" | "bank";
  period?: import("./types").CashPeriodAccountKpi | null;
  periodLabel?: string;
}) {
  const Icon = icon === "cash" ? Money : Bank;
  const kindLabel = account.accountType === "CASH" ? "Tiền mặt" : "Chuyển khoản";
  return (
    <article className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-[var(--tlkv-bg)] px-2 py-0.5 text-[11px] font-semibold tracking-wide text-[var(--tlkv-muted)]">
              {kindLabel}
            </span>
            <span className="font-mono text-[11px] text-[var(--tlkv-faint)]">{account.code}</span>
          </div>
          <p className="mt-2 text-[15px] font-semibold">{account.name}</p>
          <p className="mt-2 text-[26px] font-bold tracking-tight">
            {formatDong(period?.closingDong ?? account.balanceDong)}
          </p>
          {periodLabel ? (
            <p className="mt-1 text-[11px] text-[var(--tlkv-muted)]">Tồn cuối · {periodLabel}</p>
          ) : null}
        </div>
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--tlkv-amber-soft)] text-[var(--tlkv-amber)]">
          <Icon size={20} weight="bold" />
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 text-[12px] sm:grid-cols-4">
        <Stat label="Tồn đầu" value={formatDong(period?.openingDong ?? 0)} />
        <Stat
          label="Tổng thu"
          value={`+${formatDong(period?.inDong ?? account.inTodayDong)}`}
          tone="in"
        />
        <Stat
          label="Tổng chi"
          value={`-${formatDong(period?.outDong ?? account.outTodayDong)}`}
          tone="out"
        />
        <Stat label="Tồn cuối" value={formatDong(period?.closingDong ?? account.balanceDong)} />
      </div>
    </article>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "in" | "out";
}) {
  return (
    <div>
      <p className="text-[var(--tlkv-muted)]">{label}</p>
      <p
        className={`mt-0.5 font-semibold tabular-nums ${
          tone === "in"
            ? "text-[var(--tlkv-green)]"
            : tone === "out"
              ? "text-[var(--tlkv-red)]"
              : ""
        }`}
      >
        {value}
      </p>
    </div>
  );
}

function MiniKpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-[var(--tlkv-bg)] px-4 py-3">
      <p className="text-[12px] text-[var(--tlkv-muted)]">{label}</p>
      <p className="mt-1 text-[18px] font-bold tabular-nums">{value}</p>
    </div>
  );
}

function formatDateTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function CashActionModal({
  kind,
  accounts,
  onClose,
  onDone,
  onError,
}: {
  kind: Exclude<ModalKind, null>;
  accounts: CashAccountCard[];
  onClose: () => void;
  onDone: () => void;
  onError: (msg: string | null) => void;
}) {
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [fromId, setFromId] = useState(accounts[0]?.id ?? "");
  const [toId, setToId] = useState(accounts[1]?.id ?? accounts[0]?.id ?? "");
  const [amountText, setAmountText] = useState("");
  const [content, setContent] = useState("");
  const [txnType, setTxnType] = useState<string>(
    kind === "deposit" ? "OTHER_INCOME" : kind === "withdraw" ? "OTHER_EXPENSE" : "",
  );
  const [saving, setSaving] = useState(false);

  const amountDong = amountText ? Number(amountText) : 0;
  const title =
    kind === "deposit" ? "Nạp tiền" : kind === "withdraw" ? "Rút tiền" : "Chuyển tiền";
  const depositTypeOptions = [
    { value: "OTHER_INCOME", label: TXN_TYPE_LABEL.OTHER_INCOME },
    { value: "RECEIVABLE_COLLECTION", label: TXN_TYPE_LABEL.RECEIVABLE_COLLECTION },
  ] as const;
  const withdrawTypeOptions = [
    { value: "OTHER_EXPENSE", label: TXN_TYPE_LABEL.OTHER_EXPENSE },
    { value: "PAYABLE_PAYMENT", label: TXN_TYPE_LABEL.PAYABLE_PAYMENT },
  ] as const;

  const previewAccount =
    kind === "transfer"
      ? accounts.find((a) => a.id === fromId)
      : accounts.find((a) => a.id === accountId);
  const previewTo = accounts.find((a) => a.id === toId);
  const afterFrom =
    previewAccount == null
      ? 0
      : kind === "deposit"
        ? previewAccount.balanceDong + amountDong
        : previewAccount.balanceDong - amountDong;
  const afterTo = previewTo == null ? 0 : previewTo.balanceDong + amountDong;

  async function submit() {
    if (amountDong <= 0) {
      onError("Số tiền phải lớn hơn 0");
      return;
    }
    setSaving(true);
    try {
      if (kind === "deposit") {
        await depositCash({
          accountId,
          amountDong,
          content: content || (txnType === "RECEIVABLE_COLLECTION" ? "Thu công nợ" : "Thu khác"),
          txnType: txnType as "OTHER_INCOME" | "RECEIVABLE_COLLECTION",
        });
      } else if (kind === "withdraw") {
        await withdrawCash({
          accountId,
          amountDong,
          content: content || (txnType === "PAYABLE_PAYMENT" ? "Chi trả nợ" : "Chi khác"),
          txnType: txnType as "OTHER_EXPENSE" | "PAYABLE_PAYMENT",
        });
      } else {
        await transferCash({
          fromAccountId: fromId,
          toAccountId: toId,
          amountDong,
          content: content || "Chuyển tiền nội bộ",
        });
      }
      onError(null);
      onDone();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Không thực hiện được giao dịch");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-[12px] bg-white p-5 shadow-xl">
        <h3 className="text-[16px] font-semibold">{title}</h3>
        <div className="mt-4 space-y-3">
          {kind === "transfer" ? (
            <>
              <Field label="Từ tài khoản">
                <select
                  value={fromId}
                  onChange={(e) => setFromId(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({formatDong(a.balanceDong)})
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Đến tài khoản">
                <select
                  value={toId}
                  onChange={(e) => setToId(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({formatDong(a.balanceDong)})
                    </option>
                  ))}
                </select>
              </Field>
            </>
          ) : (
            <Field label="Tài khoản">
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({formatDong(a.balanceDong)})
                  </option>
                ))}
              </select>
            </Field>
          )}
          {kind === "deposit" || kind === "withdraw" ? (
            <Field label="Loại giao dịch">
              <select
                value={txnType}
                onChange={(e) => setTxnType(e.target.value)}
                className="h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
              >
                {(kind === "deposit" ? depositTypeOptions : withdrawTypeOptions).map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
          <Field label="Số tiền (đ)">
            <DongInput
              value={amountText}
              onValueChange={setAmountText}
              placeholder="0"
              className="h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            />
          </Field>
          <Field label="Nội dung">
            <input
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Mô tả giao dịch"
              className="h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            />
          </Field>
          <div className="rounded-lg bg-[var(--tlkv-bg)] px-3 py-2 text-[12px]">
            <p className="font-medium">Số dư sau giao dịch</p>
            {kind === "transfer" ? (
              <div className="mt-1 space-y-1">
                <p>
                  {previewAccount?.name}: {formatDong(Math.max(0, afterFrom))}
                </p>
                <p>
                  {previewTo?.name}: {formatDong(afterTo)}
                </p>
              </div>
            ) : (
              <p className="mt-1">{formatDong(Math.max(0, afterFrom))}</p>
            )}
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px]"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void submit()}
            className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white disabled:opacity-60"
          >
            {saving ? "Đang xử lý..." : "Xác nhận"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12px] font-medium text-[var(--tlkv-muted)]">{label}</span>
      {children}
    </label>
  );
}
