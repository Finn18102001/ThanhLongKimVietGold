// START - Cursor - p19-customer-tier - 22/12/2026
"use client";

import {
  INVESTMENT_TIER_LABEL,
  investmentTierBadgeClass,
  JEWELRY_TIER_LABEL,
  jewelryTierBadgeClass,
} from "../tier";
import type { CustomerTierSummary } from "../types";

export function CustomerTierBadges({
  tier,
  compact = false,
  showEmpty = false,
}: {
  tier?: CustomerTierSummary | null;
  compact?: boolean;
  showEmpty?: boolean;
}) {
  const inv = tier?.investmentTier ?? "NONE";
  const jew = tier?.jewelryTier ?? "NONE";
  const hasInv = inv !== "NONE";
  const hasJew = jew !== "NONE";

  if (!hasInv && !hasJew) {
    if (!showEmpty) return null;
    return <span className="text-[12px] text-[var(--tlkv-muted)]">—</span>;
  }

  const sizeCls = compact
    ? "px-2 py-0.5 text-[10px] font-semibold"
    : "px-2.5 py-0.5 text-[11px] font-semibold";

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {hasInv ? (
        <span className={`inline-flex items-center rounded-full ${sizeCls} ${investmentTierBadgeClass(inv)}`}>
          {INVESTMENT_TIER_LABEL[inv]}
        </span>
      ) : null}
      {hasJew ? (
        <span className={`inline-flex items-center rounded-full ${sizeCls} ${jewelryTierBadgeClass(jew)}`}>
          {JEWELRY_TIER_LABEL[jew]}
        </span>
      ) : null}
    </span>
  );
}
// END - Cursor - p19-customer-tier - 22/12/2026
