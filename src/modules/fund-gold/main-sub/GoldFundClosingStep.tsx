"use client";

// START - ECO0692_ANHNT - P26 - 28/12/2026
import { useCallback, useEffect, useState, useTransition, type ReactNode } from "react";
import { closeGoldFundShift, loadGoldFundClosingState } from "./actions";
import { GROUP_LABEL } from "./format";
import { CountField, QtyCell } from "./GoldFundOpeningGate";
import type { GoldGroupTotals, GoldOpeningDetailItem } from "./types";

type Loaded = { accountName: string; system: GoldGroupTotals; detail: GoldOpeningDetailItem[] };

export function GoldFundClosingStep({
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
  const [jewelry, setJewelry] = useState<number | null>(null);
  const [investment, setInvestment] = useState<number | null>(null);
  const [other, setOther] = useState<number | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [pending, start] = useTransition();

  const load = useCallback(() => {
    start(async () => {
      const res = await loadGoldFundClosingState();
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

  const system = data?.system ?? { jewelry: 0, investment: 0, other: 0, total: 0 };
  const ready = data != null && jewelry != null && investment != null && other != null;

  function submit() {
    if (!ready || !data) return;
    setError(null);
    start(async () => {
      const res = await closeGoldFundShift({
        expected: { jewelry: system.jewelry, investment: system.investment, other: system.other },
        counted: { jewelry: jewelry ?? 0, investment: investment ?? 0, other: other ?? 0 },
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
            {data?.accountName ?? "Quỹ vàng chính"}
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
        <div className="flex items-center justify-between gap-3">
          <p className="text-[13px] font-semibold">Tồn cuối trên hệ thống</p>
          <button
            type="button"
            disabled={!data}
            onClick={() => setDetailOpen((v) => !v)}
            className="h-8 rounded-lg border border-[var(--tlkv-line)] px-3 text-[12.5px] font-medium hover:bg-[var(--tlkv-bg)] disabled:opacity-40"
          >
            {detailOpen ? "Ẩn chi tiết" : "Chi tiết"}
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <QtyCell label="Tổng số món" value={system.total} strong boxed />
          <QtyCell label="Trang sức" value={system.jewelry} boxed />
          <QtyCell label="Tích trữ" value={system.investment} boxed />
          <QtyCell label="Loại khác" value={system.other} boxed />
        </div>
        {detailOpen && data ? (
          <div className="max-h-[240px] overflow-auto rounded-lg border border-[var(--tlkv-line)]">
            <table className="w-full min-w-[480px] text-left text-[13px]">
              <thead className="text-[12px] text-[var(--tlkv-muted)]">
                <tr className="border-b border-[var(--tlkv-line)]">
                  <th className="px-3 py-2 font-medium">SKU</th>
                  <th className="px-3 py-2 font-medium">Tên</th>
                  <th className="px-3 py-2 font-medium">Nhóm</th>
                  <th className="px-3 py-2 text-right font-medium">Tồn</th>
                </tr>
              </thead>
              <tbody>
                {data.detail
                  .filter((row) => row.currentQty !== 0)
                  .map((row) => (
                    <tr key={row.skuId} className="border-b border-[var(--tlkv-line)] last:border-0">
                      <td className="px-3 py-1.5 font-medium">{row.skuCode}</td>
                      <td className="px-3 py-1.5">{row.skuName}</td>
                      <td className="px-3 py-1.5">{GROUP_LABEL[row.group]}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{row.currentQty}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-3">
          <CountField
            label="Trang sức thực tế"
            value={jewelry}
            onChange={setJewelry}
            diff={jewelry == null ? null : jewelry - system.jewelry}
          />
          <CountField
            label="Tích trữ thực tế"
            value={investment}
            onChange={setInvestment}
            diff={investment == null ? null : investment - system.investment}
          />
          <CountField
            label="Loại khác thực tế"
            value={other}
            onChange={setOther}
            diff={other == null ? null : other - system.other}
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
