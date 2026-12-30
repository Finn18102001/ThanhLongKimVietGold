// START - Cursor - P24 - 26/12/2026
export type GoldFundRole = "MAIN" | "SUB";
export type GoldFundGroup = "JEWELRY" | "INVESTMENT" | "OTHER";
export type GoldDiscrepancyResolution = "COUNTED_OK" | "MISSING_IN_OUT" | "OTHER";
export type GoldTransferStatus = "PENDING" | "CONFIRMED" | "CANCELLED";

export type GoldGroupTotals = {
  jewelry: number;
  investment: number;
  other: number;
  total: number;
};

export type GoldFundAccountRef = {
  id: string;
  code: string;
  name: string;
};

export type GoldOpenDiscrepancy = {
  id: string;
  code: string;
  sessionOpenedAt: string;
  ownerEmail: string;
  ownerName: string | null;
  diffJewelry: number;
  diffInvestment: number;
  diffOther: number;
};

export type GoldFundState = {
  flagOn: boolean;
  role: GoldFundRole | null;
  account: GoldFundAccountRef | null;
  yesterday: GoldGroupTotals | null;
  system: GoldGroupTotals | null;
  needsOpening: boolean;
  blocked: boolean;
  isPrimaryDevice: boolean;
  canCloseShift: boolean;
  openDiscrepancies: GoldOpenDiscrepancy[];
  mySession: { id: string; ownerEmail: string; ownerName: string | null; openedAt: string } | null;
};

export type GoldOwnerOption = {
  id: string;
  fullName: string;
  email: string;
  role: string;
};

export type GoldOpeningDetailItem = {
  skuId: string;
  skuCode: string;
  skuName: string;
  group: GoldFundGroup;
  yesterdayQty: number;
  currentQty: number;
};

export type GoldFundPeer = GoldFundAccountRef & { fundRole: GoldFundRole };

export type GoldFundTransfer = {
  id: string;
  code: string;
  status: GoldTransferStatus;
  skuId: string;
  skuCode: string;
  skuName: string;
  quantity: number;
  content: string;
  createdByEmail: string;
  createdAt: string;
  fromAccountId: string;
  fromCode: string;
  fromName: string;
  toAccountId: string;
  toCode: string;
  toName: string;
  canConfirm: boolean;
};

export type GoldDiscrepancy = {
  id: string;
  code: string;
  status: "OPEN" | "RESOLVED";
  ownerEmail: string;
  ownerName: string | null;
  loginEmail: string;
  sessionOpenedAt: string;
  systemJewelry: number;
  systemInvestment: number;
  systemOther: number;
  countedJewelry: number;
  countedInvestment: number;
  countedOther: number;
  diffJewelry: number;
  diffInvestment: number;
  diffOther: number;
  resolutionType: GoldDiscrepancyResolution | null;
  resolutionReason: string | null;
  resolvedByEmail: string | null;
  resolvedAt: string | null;
  // START - ECO0692_ANHNT - P26 - 28/12/2026
  phase: GoldDiscrepancyPhase;
  createdAt: string;
  resolutionBasis: GoldDiscrepancyBasis | null;
  lines: GoldDiscrepancyLine[];
  // END - ECO0692_ANHNT - P26 - 28/12/2026
};

export type GoldDiscrepancyPage = {
  items: GoldDiscrepancy[];
  total: number;
  limit: number;
  offset: number;
};

// START - ECO0692_ANHNT - P26 - 28/12/2026
export type GoldDiscrepancyPhase = "OPENING" | "CLOSING";
export type GoldDiscrepancyBasis = "SYSTEM" | "COUNTED";

export type GoldDiscrepancyLine = {
  skuId: string;
  skuCode: string;
  skuName: string;
  group: GoldFundGroup;
  quantity: number;
};

export type GoldDiscrepancySkuOption = {
  skuId: string;
  skuCode: string;
  skuName: string;
  group: GoldFundGroup;
  fundQty: number;
  storeQty: number;
};

export type GoldFundCloseCheck = "CHECKED" | "UNCHECKED";

export type GoldFundSessionRow = {
  id: string;
  accountCode: string;
  accountName: string;
  loginEmail: string;
  ownerEmail: string;
  ownerName: string | null;
  status: "ACTIVE" | "CLOSED";
  openedAt: string;
  closedAt: string | null;
  closeReason: string | null;
  closeCheck: GoldFundCloseCheck | null;
  openDiffJewelry: number;
  openDiffInvestment: number;
  openDiffOther: number;
  closeDiffJewelry: number | null;
  closeDiffInvestment: number | null;
  closeDiffOther: number | null;
};

export type GoldFundSessionPage = {
  items: GoldFundSessionRow[];
  total: number;
  limit: number;
  offset: number;
};
// END - ECO0692_ANHNT - P26 - 28/12/2026
// END - Cursor - P24 - 26/12/2026
