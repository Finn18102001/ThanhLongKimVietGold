"use client";

// START - ECO0692_ANHNT - P26 - 28/12/2026
import { useCallback, useEffect, useState, useTransition, type ReactNode } from "react";
import { Bank, Money } from "@phosphor-icons/react";
import { closeCashFundShift, loadCashFundClosingState } from "./actions";
import { BalanceCell, CountField } from "./CashFundOpeningGate";

type Loaded = { accountName: string; cashDong: number; bankDong: number };

export function CashFundClosingStep({
  stepLabel,
  secondaryAction,
  onClosed,
}: {
  stepLabel: string;
  secondaryAction: ReactNode;
  onClosed: (discrepancyCode: string | null) => void;
}) {
  const [data, setData] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cash, setCash] = useState<number | null>(null);
  const [bank, setBank] = useState<number | null>(null);
  const [pending, start] = useTransition();

  const load = useCallback(() => {
    start(async () => {
      const res = await loadCashFundClosingState();
      if (!res.ok) {
        setLoadError(res.message);
        return;
      }
      setLoadError(null);
      setData(res.data);
    });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const expectedCash = data?.cashDong ?? 0;
  const expectedBank = data?.bankDong ?? 0;
  const ready = data != null && cash != null && bank != null;

  function submit() {
    if (!ready || !data) return;
    setError(null);
    start(async () => {
      const res = await closeCashFundShift({
        expectedCashDong: expectedCash,
        expectedBankDong: expectedBank,
        countedCashDong: cash ?? 0,
        countedBankDong: bank ?? 0,
      });
      if (!res.ok) {
        setError(res.message);
        load();
        return;
      }
      onClosed(res.data.discrepancyCode);
    });
  }

  return (
    <>
      <div className="flex items-start justify-between gap-4 border-b border-[var(--tlkv-line)] px-6 py-4">
        <div className="min-w-0">
          <h2 id="shift-close-title" className="text-[17px] font-semibold tracking-tight">
            {data?.accountName ?? "Quỹ tiền chính"}
          </h2>
          <p className="mt-0.5 text-[12.5px] text-[var(--tlkv-muted)]">{stepLabel}</p>
        </div>
      </div>

      <div className="space-y-4 overflow-y-auto px-6 py-5">
        {loadError ? (
          <p role="alert" className="rounded-lg bg-[var(--tlkv-red-soft)] px-3 py-2 text-[13px] text-[var(--tlkv-red)]">
            {loadError}
          </p>
        ) : null}
        <div className="rounded-[12px] border border-[var(--tlkv-line)]">
          <div className="border-b border-[var(--tlkv-line)] px-4 py-2.5">
            <p className="text-[13px] font-semibold">Tồn cuối trên hệ thống</p>
          </div>
          <div className="grid grid-cols-1 divide-y divide-[var(--tlkv-line)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <BalanceCell icon={<Money size={16} />} label="Tiền mặt" value={expectedCash} />
            <BalanceCell icon={<Bank size={16} />} label="Ngân hàng" value={expectedBank} />
            <BalanceCell label="Tổng" value={expectedCash + expectedBank} strong />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <CountField
            label="Tiền mặt thực tế"
            value={cash}
            onChange={setCash}
            diff={cash == null ? null : cash - expectedCash}
          />
          <CountField
            label="Ngân hàng thực tế"
            value={bank}
            onChange={setBank}
            diff={bank == null ? null : bank - expectedBank}
          />
        </div>
        {error ? (
          <p role="alert" className="rounded-lg bg-[var(--tlkv-red-soft)] px-3 py-2 text-[13px] text-[var(--tlkv-red)]">
            {error}
          </p>
        ) : null}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-[var(--tlkv-line)] px-6 py-3.5">
        {secondaryAction}
        <button
          type="button"
          disabled={!ready || pending}
          onClick={submit}
          className="h-10 rounded-lg bg-[var(--tlkv-red)] px-5 text-[13px] font-semibold text-white transition-transform hover:bg-[var(--tlkv-red-hover)] active:scale-[0.98] disabled:opacity-40"
        >
          {pending ? "Đang xử lý..." : "Xác nhận đóng ca"}
        </button>
      </div>
    </>
  );
}
// END - ECO0692_ANHNT - P26 - 28/12/2026
