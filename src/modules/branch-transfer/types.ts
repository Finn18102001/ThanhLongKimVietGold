export type TransferStatus = "IN_TRANSIT" | "RECEIVED" | "CANCELLED" | "DISCREPANCY";

export type TransferItem = {
  id: string;
  skuId: string;
  sku: string;
  name: string;
  quantity: number;
  msp: string | null;
  scanStatus: string;
  resolution: string | null;
  resolutionReason: string | null;
};

export type BranchTransfer = {
  id: string;
  docNo: string;
  status: TransferStatus;
  note: string | null;
  closeBranch: boolean;
  fromBranchId: string;
  toBranchId: string;
  fromBranchName: string;
  toBranchName: string;
  createdBy: string;
  createdAt: string;
  items: TransferItem[];
};

export type TransferList = {
  items: BranchTransfer[];
  currentBranchId: string;
};

export type TransferCandidate = {
  skuId: string;
  sku: string;
  name: string;
  quantity: number;
  msps: string[];
};

export type TransferDiscrepancy = {
  id: string;
  code: string;
  status: string;
  resolution: string | null;
  reason: string | null;
  createdAt: string;
  docNo: string;
  msp: string | null;
  quantity: number;
  fromBranchName: string;
  toBranchName: string;
};
