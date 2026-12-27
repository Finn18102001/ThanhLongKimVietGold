// START - ECO0692_ANHNT - P22 - 25/12/2026
import type { Branch, BranchContext, BranchList, BranchRow } from "./types";

type BranchJson = {
  id: string;
  code: string;
  name: string;
  doc_prefix: string | null;
  is_main: boolean;
  is_active: boolean;
  sort_order: number;
  address: string | null;
  hotline: string | null;
  updated_at: string | null;
};

type BranchRowJson = BranchJson & {
  staff_count: number;
  active_staff_count: number;
  manager_count: number;
};

export function mapBranch(row: BranchJson): Branch {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    docPrefix: row.doc_prefix,
    isMain: Boolean(row.is_main),
    isActive: Boolean(row.is_active),
    sortOrder: Number(row.sort_order ?? 0),
    address: row.address,
    hotline: row.hotline,
    updatedAt: row.updated_at,
  };
}

export function mapBranchContext(payload: {
  current_branch_id: string | null;
  can_switch: boolean;
  ready: boolean;
  branches: BranchJson[] | null;
}): BranchContext {
  return {
    currentBranchId: payload.current_branch_id,
    canSwitch: Boolean(payload.can_switch),
    ready: Boolean(payload.ready),
    branches: (payload.branches ?? []).map(mapBranch),
  };
}

export function mapBranchList(payload: { ready: boolean; items: BranchRowJson[] | null }): BranchList {
  return {
    ready: Boolean(payload.ready),
    items: (payload.items ?? []).map(
      (row): BranchRow => ({
        ...mapBranch(row),
        staffCount: Number(row.staff_count ?? 0),
        activeStaffCount: Number(row.active_staff_count ?? 0),
        managerCount: Number(row.manager_count ?? 0),
      }),
    ),
  };
}
// END - ECO0692_ANHNT - P22 - 25/12/2026
