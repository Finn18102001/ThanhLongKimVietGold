import { metalClassLabel, parseMetalClass } from "@/shared/lib/metal-class";

/**
 * Pastel catalog-card tones for POS Bán / Mua.
 * Matches the approved purchase-grid template (market amber, silver blue,
 * jewelry rose, accessory teal, investment cream).
 */

export type CatalogCardToneId =
  | "market"
  | "silver"
  | "jewelry"
  | "accessory"
  | "investment"
  | "default";

export type CatalogCardTone = {
  id: CatalogCardToneId;
  /** Card surface + border. */
  cardClass: string;
  /** Small category / type badge. */
  badgeClass: string;
  /** Short label shown in the badge. */
  badgeLabel: string;
};

const TONES: Record<CatalogCardToneId, Omit<CatalogCardTone, "badgeLabel">> = {
  market: {
    id: "market",
    cardClass:
      "border-[#fdba74]/70 bg-[#fff7ed] shadow-[var(--tlkv-shadow)] enabled:hover:border-[var(--tlkv-amber)]",
    badgeClass: "bg-[var(--tlkv-amber-soft)] text-[var(--tlkv-amber)]",
  },
  silver: {
    id: "silver",
    cardClass:
      "border-[#93c5fd]/70 bg-[#eff6ff] shadow-[var(--tlkv-shadow)] enabled:hover:border-[var(--tlkv-blue)]",
    badgeClass: "bg-[var(--tlkv-blue-soft)] text-[var(--tlkv-blue)]",
  },
  jewelry: {
    id: "jewelry",
    cardClass:
      "border-[#f9a8d4]/60 bg-[#fdf2f8] shadow-[var(--tlkv-shadow)] enabled:hover:border-[#db2777]",
    badgeClass: "bg-[#fce7f3] text-[#be185d]",
  },
  accessory: {
    id: "accessory",
    cardClass:
      "border-[#5eead4]/60 bg-[#f0fdfa] shadow-[var(--tlkv-shadow)] enabled:hover:border-[#0f766e]",
    badgeClass: "bg-[#ccfbf1] text-[#0f766e]",
  },
  investment: {
    id: "investment",
    cardClass:
      "border-[#fcd34d]/60 bg-[#fffbeb] shadow-[var(--tlkv-shadow)] enabled:hover:border-[#d97706]",
    badgeClass: "bg-[#fef3c7] text-[#b45309]",
  },
  default: {
    id: "default",
    cardClass:
      "border-[var(--tlkv-line)] bg-[#faf7f2] shadow-[var(--tlkv-shadow)] enabled:hover:border-[var(--tlkv-red-bar)]",
    badgeClass: "bg-[var(--tlkv-slate-soft)] text-[var(--tlkv-slate)]",
  },
};

function norm(value: string | null | undefined): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function isAccessoryCategory(category: string, browseGroup: string): boolean {
  const blob = `${category} ${browseGroup}`;
  return (
    blob.includes("phu kien") ||
    blob.includes("gift") ||
    blob.includes("qua tang") ||
    blob.includes("tranh")
  );
}

function isJewelryCategory(category: string, browseGroup: string): boolean {
  const blob = `${category} ${browseGroup}`;
  return (
    blob.includes("trang suc") ||
    blob.includes("10k") ||
    blob.includes("14k") ||
    blob.includes("18k") ||
    blob.includes("610") ||
    blob.includes("24k") ||
    blob.includes("bong") ||
    blob.includes("nhan") ||
    blob.includes("lac") ||
    blob.includes("day")
  );
}

export function resolveCatalogCardTone(input: {
  isMarketGold?: boolean | null;
  metalClass?: string | null;
  category?: string | null;
  browseGroup?: string | null;
  badgeFallback?: string | null;
}): CatalogCardTone {
  const category = String(input.category ?? "").trim();
  const browseGroup = String(input.browseGroup ?? "").trim();
  const catN = norm(category);
  const groupN = norm(browseGroup);
  const metal = parseMetalClass(input.metalClass);

  let id: CatalogCardToneId = "default";
  if (input.isMarketGold || catN.includes("thi truong") || groupN.includes("thi truong")) {
    id = "market";
  } else if (
    metal === "SILVER_JEWELRY" ||
    metal === "SILVER_INVESTMENT" ||
    catN.includes("bac") ||
    groupN.includes("bac")
  ) {
    id = "silver";
  } else if (isAccessoryCategory(catN, groupN)) {
    id = "accessory";
  } else if (metal === "GOLD_INVESTMENT" || catN.includes("tich tru") || groupN.includes("tich tru")) {
    id = "investment";
  } else if (metal === "GOLD_JEWELRY" || isJewelryCategory(catN, groupN)) {
    id = "jewelry";
  }

  const tone = TONES[id];
  const metalLabel = metalClassLabel(input.metalClass);
  const badgeLabel =
    (category && category !== "Khác" ? category : "") ||
    (browseGroup && browseGroup !== "Tất cả" && browseGroup !== "Khác" ? browseGroup : "") ||
    (metalLabel !== "—" ? metalLabel : "") ||
    String(input.badgeFallback ?? "").trim() ||
    (id === "market" ? "Thị trường" : "Sản phẩm");

  return { ...tone, badgeLabel };
}

/** Shared Search & Filter chrome — clearer text/border, uniform height. */
export const CATALOG_FILTER_SHELL =
  "flex h-10 items-center gap-2 rounded-xl border border-[var(--tlkv-line)] bg-white px-3 text-[13px] text-[var(--tlkv-text)] shadow-[var(--tlkv-shadow)]";

export const CATALOG_FILTER_INPUT =
  "h-10 w-full rounded-xl border border-[var(--tlkv-line)] bg-white pr-3 pl-9 text-[13px] font-medium text-[var(--tlkv-text)] outline-none placeholder:font-normal placeholder:text-[var(--tlkv-muted)] focus:border-[var(--tlkv-red)] shadow-[var(--tlkv-shadow)]";

export const CATALOG_FILTER_SELECT =
  "max-w-[200px] bg-transparent text-[13px] font-semibold text-[var(--tlkv-text)] outline-none";

export const CATALOG_FILTER_LABEL = "whitespace-nowrap text-[12px] font-medium text-[var(--tlkv-muted)]";

export const CATALOG_FILTER_BUTTON =
  "inline-flex h-10 items-center gap-2 rounded-xl border border-[var(--tlkv-line)] bg-white px-3 text-[13px] font-semibold text-[var(--tlkv-text)] shadow-[var(--tlkv-shadow)] hover:bg-[var(--tlkv-bg)]";
