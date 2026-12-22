// START - Cursor - p19-customer-tier - 22/12/2026
"use client";

import { formatDong } from "@/shared/lib/money";
import {
  EMPTY_CUSTOMER_TIER,
  getInvestmentProgress,
  getJewelryProgress,
  INVESTMENT_TIER_LABEL,
  investmentTierBadgeClass,
  JEWELRY_TIER_LABEL,
  jewelryTierBadgeClass,
} from "../tier";
import type { CustomerTierSummary } from "../types";

function formatChi(chi: number): string {
  return `${Number(chi || 0).toLocaleString("vi-VN", { maximumFractionDigits: 4 })} chỉ`;
}

export function CustomerTierProgressCard({
  tier,
  stacked = false,
}: {
  tier?: CustomerTierSummary | null;
  stacked?: boolean;
}) {
  const t = tier ?? EMPTY_CUSTOMER_TIER;
  const invProg = getInvestmentProgress(t.investmentChi);
  const jewProg = getJewelryProgress(t.jewelryValueDong);

  return (
    <div className={`grid grid-cols-1 gap-3 ${stacked ? "" : "sm:grid-cols-2"}`}>
      <div className="rounded-[12px] border border-[var(--tlkv-line)] bg-[var(--tlkv-surface)] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-medium text-[var(--tlkv-muted)]">Hạng đầu tư</span>
          <span
            className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${investmentTierBadgeClass(t.investmentTier)}`}
          >
            {INVESTMENT_TIER_LABEL[t.investmentTier]}
          </span>
        </div>
        <p className="mt-2 text-[17px] font-bold tabular-nums text-[var(--tlkv-ink)]">
          {formatChi(t.investmentChi)}
        </p>
        <p className="mt-1 text-[12px] text-[var(--tlkv-muted)]">
          {invProg.nextTier ? (
            <>
              Mốc kế: <span className="font-medium text-[var(--tlkv-ink)]">{INVESTMENT_TIER_LABEL[invProg.nextTier]}</span>{" "}
              ({formatChi(invProg.nextThreshold ?? 0)}) · còn thiếu{" "}
              <span className="font-semibold tabular-nums text-[var(--tlkv-ink)]">{formatChi(invProg.remaining)}</span>
            </>
          ) : (
            "Đã đạt hạng cao nhất"
          )}
        </p>
      </div>

      <div className="rounded-[12px] border border-[var(--tlkv-line)] bg-[var(--tlkv-surface)] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-medium text-[var(--tlkv-muted)]">Hạng trang sức</span>
          <span
            className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${jewelryTierBadgeClass(t.jewelryTier)}`}
          >
            {JEWELRY_TIER_LABEL[t.jewelryTier]}
          </span>
        </div>
        <p className="mt-2 text-[17px] font-bold tabular-nums text-[var(--tlkv-ink)]">
          {formatDong(t.jewelryValueDong)}
        </p>
        <p className="mt-1 text-[12px] text-[var(--tlkv-muted)]">
          {jewProg.nextTier ? (
            <>
              Mốc kế: <span className="font-medium text-[var(--tlkv-ink)]">{JEWELRY_TIER_LABEL[jewProg.nextTier]}</span>{" "}
              ({formatDong(jewProg.nextThreshold ?? 0)}) · còn thiếu{" "}
              <span className="font-semibold tabular-nums text-[var(--tlkv-ink)]">{formatDong(jewProg.remaining)}</span>
            </>
          ) : (
            "Đã đạt hạng cao nhất"
          )}
        </p>
      </div>
    </div>
  );
}
// END - Cursor - p19-customer-tier - 22/12/2026
