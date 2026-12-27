"use client";

import { useRouter } from "next/navigation";
import { BranchScopeSelect } from "@/modules/branch/components/BranchScopeSelect";

export function DashboardScopeBar({ allBranches }: { allBranches: boolean }) {
  const router = useRouter();
  return (
    <div className="flex justify-end">
      <BranchScopeSelect
        allBranches={allBranches}
        onChange={(next) => router.push(next ? "/?scope=all" : "/")}
      />
    </div>
  );
}
