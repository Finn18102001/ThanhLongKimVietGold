// START - ECO0692_ANHNT - P22 - 25/12/2026
export type Branch = {
  id: string;
  code: string;
  name: string;
  docPrefix: string | null;
  isMain: boolean;
  isActive: boolean;
  sortOrder: number;
  address: string | null;
  hotline: string | null;
  updatedAt: string | null;
};

export type BranchContext = {
  currentBranchId: string | null;
  canSwitch: boolean;
  /** false = cơ sở phụ chưa mở vận hành (P22 Giai đoạn 2 chưa xong). */
  ready: boolean;
  branches: Branch[];
};

export type BranchRow = Branch & {
  staffCount: number;
  activeStaffCount: number;
  managerCount: number;
};

export type BranchList = {
  ready: boolean;
  items: BranchRow[];
};

export type BranchInput = {
  code?: string;
  name: string;
  docPrefix?: string;
  address: string;
  hotline: string;
};
// END - ECO0692_ANHNT - P22 - 25/12/2026
