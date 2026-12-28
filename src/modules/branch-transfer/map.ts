import type { BranchTransfer, TransferDiscrepancy, TransferItem, TransferList, TransferStatus } from "./types";

function mapItem(raw: Record<string, unknown>): TransferItem {
  return {
    id: String(raw.id ?? ""),
    skuId: String(raw.sku_id ?? ""),
    sku: String(raw.sku ?? ""),
    name: String(raw.name ?? ""),
    quantity: Number(raw.quantity ?? 0),
    msp: raw.msp == null ? null : String(raw.msp),
    scanStatus: String(raw.scan_status ?? ""),
    resolution: raw.resolution == null ? null : String(raw.resolution),
    resolutionReason: raw.resolution_reason == null ? null : String(raw.resolution_reason),
  };
}

export function mapTransfer(raw: Record<string, unknown>): BranchTransfer {
  const items = Array.isArray(raw.items) ? raw.items : [];
  return {
    id: String(raw.id ?? ""),
    docNo: String(raw.doc_no ?? ""),
    status: String(raw.status ?? "IN_TRANSIT") as TransferStatus,
    note: raw.note == null ? null : String(raw.note),
    closeBranch: Boolean(raw.close_branch),
    fromBranchId: String(raw.from_branch_id ?? ""),
    toBranchId: String(raw.to_branch_id ?? ""),
    fromBranchName: String(raw.from_branch_name ?? ""),
    toBranchName: String(raw.to_branch_name ?? ""),
    createdBy: String(raw.created_by ?? ""),
    createdAt: String(raw.created_at ?? ""),
    items: items.map((item) => mapItem(item as Record<string, unknown>)),
  };
}

export function mapTransferList(raw: Record<string, unknown>): TransferList {
  const items = Array.isArray(raw.items) ? raw.items : [];
  return {
    items: items.map((item) => mapTransfer(item as Record<string, unknown>)),
    currentBranchId: String(raw.current_branch_id ?? ""),
  };
}

export function mapDiscrepancy(raw: Record<string, unknown>): TransferDiscrepancy {
  return {
    id: String(raw.id ?? ""),
    code: String(raw.code ?? ""),
    status: String(raw.status ?? ""),
    resolution: raw.resolution == null ? null : String(raw.resolution),
    reason: raw.reason == null ? null : String(raw.reason),
    createdAt: String(raw.created_at ?? ""),
    docNo: String(raw.doc_no ?? ""),
    msp: raw.msp == null ? null : String(raw.msp),
    quantity: Number(raw.quantity ?? 0),
    fromBranchName: String(raw.from_branch_name ?? ""),
    toBranchName: String(raw.to_branch_name ?? ""),
  };
}
