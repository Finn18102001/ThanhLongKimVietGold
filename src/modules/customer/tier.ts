// START - Cursor - p19-customer-tier - 22/12/2026
import type { CustomerTierSummary, InvestmentTier, JewelryTier } from "./types";

export const EMPTY_CUSTOMER_TIER: CustomerTierSummary = {
  investmentChi: 0,
  investmentTier: "NONE",
  jewelryValueDong: 0,
  jewelryTier: "NONE",
  updatedAt: null,
};

export const INVESTMENT_TIER_LABEL: Record<InvestmentTier, string> = {
  NONE: "Chưa đạt",
  INVESTOR: "Khách đầu tư",
  GOLD_CARD: "Khách đầu tư thẻ vàng",
  DIAMOND_CARD: "Khách đầu tư thẻ kim cương",
};

export const JEWELRY_TIER_LABEL: Record<JewelryTier, string> = {
  NONE: "Chưa đạt",
  MEMBER: "Khách hàng thành viên",
  DIAMOND_CARD: "Khách hàng thẻ kim cương",
  VIP: "Khách hàng VIP",
};

export function investmentTierBadgeClass(tier: InvestmentTier): string {
  switch (tier) {
    case "DIAMOND_CARD":
      return "bg-cyan-50 text-cyan-800 border border-cyan-200";
    case "GOLD_CARD":
      return "bg-amber-50 text-amber-800 border border-amber-300";
    case "INVESTOR":
      return "bg-yellow-50 text-yellow-800 border border-yellow-200";
    default:
      return "bg-[var(--tlkv-slate-soft)] text-[var(--tlkv-slate)]";
  }
}

export function jewelryTierBadgeClass(tier: JewelryTier): string {
  switch (tier) {
    case "VIP":
      return "bg-rose-50 text-rose-800 border border-rose-200";
    case "DIAMOND_CARD":
      return "bg-violet-50 text-violet-800 border border-violet-200";
    case "MEMBER":
      return "bg-blue-50 text-blue-800 border border-blue-200";
    default:
      return "bg-[var(--tlkv-slate-soft)] text-[var(--tlkv-slate)]";
  }
}

export type TierProgress<T extends string> = {
  nextTier: T | null;
  nextThreshold: number | null;
  remaining: number;
};

export function getInvestmentProgress(chi: number): TierProgress<InvestmentTier> {
  const v = Number.isFinite(chi) ? Math.max(0, chi) : 0;
  if (v < 50) return { nextTier: "INVESTOR", nextThreshold: 50, remaining: Math.max(0, 50 - v) };
  if (v < 200) return { nextTier: "GOLD_CARD", nextThreshold: 200, remaining: Math.max(0, 200 - v) };
  if (v < 500) return { nextTier: "DIAMOND_CARD", nextThreshold: 500, remaining: Math.max(0, 500 - v) };
  return { nextTier: null, nextThreshold: null, remaining: 0 };
}

export function getJewelryProgress(dong: number): TierProgress<JewelryTier> {
  const v = Number.isFinite(dong) ? Math.max(0, dong) : 0;
  if (v < 50_000_000) {
    return { nextTier: "MEMBER", nextThreshold: 50_000_000, remaining: Math.max(0, 50_000_000 - v) };
  }
  if (v < 150_000_000) {
    return { nextTier: "DIAMOND_CARD", nextThreshold: 150_000_000, remaining: Math.max(0, 150_000_000 - v) };
  }
  if (v < 450_000_000) {
    return { nextTier: "VIP", nextThreshold: 450_000_000, remaining: Math.max(0, 450_000_000 - v) };
  }
  return { nextTier: null, nextThreshold: null, remaining: 0 };
}

export function mapTierSummary(raw: Record<string, unknown> | null | undefined): CustomerTierSummary {
  if (!raw) return EMPTY_CUSTOMER_TIER;
  return {
    investmentChi: Number(raw.investment_chi ?? 0),
    investmentTier: (raw.investment_tier as InvestmentTier) || "NONE",
    jewelryValueDong: Number(raw.jewelry_value_dong ?? 0),
    jewelryTier: (raw.jewelry_tier as JewelryTier) || "NONE",
    updatedAt: raw.updated_at ? String(raw.updated_at) : null,
  };
}
// END - Cursor - p19-customer-tier - 22/12/2026
