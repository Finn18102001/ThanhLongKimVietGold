"use client";

// START - Cursor - P23 - 25/12/2026
import { useState } from "react";
import { formatDong } from "@/shared/lib/money";
import { FundReportView } from "./FundReportView";
import { FundShiftView } from "./FundShiftView";
import { FundTransferView } from "./FundTransferView";
import { TabBar } from "./ui";
import type {
  CashFundState,
  FundAccountSummary,
  FundReport,
  FundSession,
  FundShift,
  FundTransfer,
  Paged,
} from "./types";

type Tab = "shift" | "transfer" | "report";

export function CashFundMainSubWorkspace({
  state,
  accounts,
  shift,
  sessions,
  transfers,
  pendingIncoming,
  report,
}: {
  state: CashFundState;
  accounts: FundAccountSummary[];
  shift: FundShift | null;
  sessions: Paged<FundSession>;
  transfers: Paged<FundTransfer>;
  pendingIncoming: number;
  report: FundReport;
}) {
  const [tab, setTab] = useState<Tab>("shift");
  const cash = state.storeCash?.balanceDong ?? 0;
  const bank = state.storeBank?.balanceDong ?? 0;
  const owner = state.mySession ?? state.mainSession;

  return (
    <div className="space-y-4">
      <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-[20px] font-semibold tracking-tight">{state.qtAccount?.name ?? "Quỹ tiền"}</h1>
            <p className="mt-1 text-[13px] text-[var(--tlkv-muted)]">
              {state.role === "MAIN" ? "Quỹ chính" : "Quỹ phụ"}
              {owner ? ` · Người sở hữu: ${owner.ownerName || owner.ownerEmail}` : ""}
            </p>
          </div>
          <dl className="grid grid-cols-3 gap-5 text-right tabular-nums">
            <div>
              <dt className="text-[12px] text-[var(--tlkv-muted)]">Tiền mặt</dt>
              <dd className="text-[15px] font-semibold">{formatDong(cash)}</dd>
            </div>
            <div>
              <dt className="text-[12px] text-[var(--tlkv-muted)]">Ngân hàng</dt>
              <dd className="text-[15px] font-semibold">{formatDong(bank)}</dd>
            </div>
            <div>
              <dt className="text-[12px] text-[var(--tlkv-muted)]">Tổng</dt>
              <dd className="text-[17px] font-semibold text-[var(--tlkv-red)]">{formatDong(cash + bank)}</dd>
            </div>
          </dl>
        </div>
        <div className="mt-4">
          <TabBar<Tab>
            active={tab}
            onChange={setTab}
            tabs={[
              { id: "shift", label: "Ca/Lịch sử" },
              { id: "transfer", label: "Chuyển tiền", badge: pendingIncoming },
              { id: "report", label: "Báo cáo" },
            ]}
          />
        </div>
      </section>

      <div hidden={tab !== "shift"}>
        <FundShiftView initialShift={shift} initialSessions={sessions} />
      </div>
      <div hidden={tab !== "transfer"}>
        {state.qtAccount ? (
          <FundTransferView myAccountId={state.qtAccount.id} accounts={accounts} initialTransfers={transfers} />
        ) : null}
      </div>
      <div hidden={tab !== "report"}>
        <FundReportView initialReport={report} />
      </div>
    </div>
  );
}
// END - Cursor - P23 - 25/12/2026
