// START - Cursor - P23 - 25/12/2026
export type FundRole = "MAIN" | "SUB";
export type MoneyKind = "CASH" | "BANK";

export type FundSession = {
  id: string;
  qtAccountId: string;
  qtAccountCode: string;
  qtAccountName: string;
  fundRole: FundRole;
  loginEmail: string;
  ownerEmail: string;
  ownerName: string | null;
  status: "ACTIVE" | "CLOSED";
  openedAt: string;
  closedAt: string | null;
  closeReason: string | null;
  openingCashDong: number;
  openingBankDong: number;
  countedCashDong: number | null;
  countedBankDong: number | null;
  diffCashDong: number;
  diffBankDong: number;
  parentSessionId: string | null;
  // START - ECO0692_ANHNT - P26 - 28/12/2026
  closeCheck: "CHECKED" | "UNCHECKED" | null;
  closeExpectedCashDong: number | null;
  closeExpectedBankDong: number | null;
  closeCountedCashDong: number | null;
  closeCountedBankDong: number | null;
  closeDiffCashDong: number | null;
  closeDiffBankDong: number | null;
  // END - ECO0692_ANHNT - P26 - 28/12/2026
};

export type FundStoreAccount = {
  id: string;
  code: string;
  name: string;
  balanceDong: number;
};

export type OpenDiscrepancyNote = {
  id: string;
  code: string;
  sessionOpenedAt: string;
  ownerEmail: string;
  ownerName: string | null;
  diffCashDong: number;
  diffBankDong: number;
};

export type CashFundState = {
  flagOn: boolean;
  role: FundRole | null;
  qtAccount: { id: string; code: string; name: string } | null;
  storeCash: FundStoreAccount | null;
  storeBank: FundStoreAccount | null;
  mySession: FundSession | null;
  mainSession: FundSession | null;
  needsOpening: boolean;
  blocked: boolean;
  isPrimaryDevice: boolean;
  canCloseShift: boolean;
  openDiscrepancies: OpenDiscrepancyNote[];
};

export type OwnerOption = { id: string; fullName: string; email: string; role: string };

export type FundAccountSummary = {
  id: string;
  code: string;
  name: string;
  fundRole: FundRole;
  loginEmail: string;
  cashAccountCode: string;
  cashBalanceDong: number;
  bankAccountCode: string;
  bankBalanceDong: number;
  activeSession: FundSession | null;
};

export type FundTransfer = {
  id: string;
  code: string;
  status: "PENDING" | "CONFIRMED" | "CANCELLED";
  amountDong: number;
  moneyKind: MoneyKind;
  content: string;
  fromAccountId: string;
  fromAccountCode: string;
  fromAccountName: string;
  toAccountId: string;
  toAccountCode: string;
  toAccountName: string;
  createdByEmail: string;
  createdOwnerEmail: string | null;
  createdAt: string;
  confirmedByEmail: string | null;
  confirmedOwnerEmail: string | null;
  confirmedAt: string | null;
  cancelledByEmail: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  canConfirm: boolean;
  canCancel: boolean;
};

export type Paged<T> = { items: T[]; total: number; limit: number; offset: number };

export type FundLedgerRow = {
  id: string;
  occurredAt: string;
  txnType: string;
  direction: "IN" | "OUT";
  amountDong: number;
  balanceAfterDong: number | null;
  moneyKind: MoneyKind;
  accountCode: string;
  content: string;
  referenceCode: string | null;
  actorEmail: string;
  ownerEmail: string | null;
};

export type ShiftKpi = {
  accountCode: string;
  openingDong: number;
  inDong: number;
  outDong: number;
  transferInDong: number;
  transferOutDong: number;
  closingDong: number;
};

export type FundShift = {
  session: FundSession | null;
  kpi: { cash: ShiftKpi; bank: ShiftKpi } | null;
  rows: FundLedgerRow[];
  total: number;
  limit: number;
  offset: number;
};

export type FundReport = {
  qtAccount: { id: string; code: string; name: string; fundRole: FundRole };
  from: string;
  to: string;
  isToday: boolean;
  balance: { cashDong: number; bankDong: number; totalDong: number };
  summary: {
    inCashDong: number;
    inBankDong: number;
    outCashDong: number;
    outBankDong: number;
    inCount: number;
    outCount: number;
  };
  days: { date: string; inDong: number; outDong: number }[];
  rows: FundLedgerRow[];
  total: number;
  limit: number;
  offset: number;
};

export type DiscrepancyResolutionType = "COUNTED_OK" | "MISSING_IN_OUT" | "OTHER";

export type DiscrepancyResolutionBasis = "SYSTEM" | "COUNTED"; // ECO0692_ANHNT - P26 - 28/12/2026

export type Discrepancy = {
  id: string;
  code: string;
  status: "OPEN" | "RESOLVED";
  loginEmail: string;
  ownerEmail: string;
  ownerName: string | null;
  sessionOpenedAt: string;
  expectedCashDong: number;
  expectedBankDong: number;
  countedCashDong: number;
  countedBankDong: number;
  diffCashDong: number;
  diffBankDong: number;
  resolutionType: DiscrepancyResolutionType | null;
  resolutionBasis: DiscrepancyResolutionBasis | null; // ECO0692_ANHNT - P26 - 28/12/2026
  resolutionReason: string | null;
  resolvedByEmail: string | null;
  resolvedAt: string | null;
  qtAccountCode: string;
  qtAccountName: string;
  phase: "OPENING" | "CLOSING"; // ECO0692_ANHNT - P26 - 28/12/2026
};

export type DiscrepancyPage = Paged<Discrepancy> & {
  owners: { email: string; name: string | null }[];
};
// END - Cursor - P23 - 25/12/2026
