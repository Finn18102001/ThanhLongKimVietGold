import { getPosSession } from "@/shared/auth/session";
import { canTransferGold } from "@/shared/auth/permissions";
import { getBranchContext } from "@/modules/branch/query";
import { BranchTransferWorkspace } from "./BranchTransferWorkspace";
import { listBranchTransfers, listTransferCandidates } from "./query";

export async function BranchTransferPage() {
  const [session, list, branches, candidates] = await Promise.all([
    getPosSession(),
    listBranchTransfers(),
    getBranchContext(),
    listTransferCandidates(),
  ]);
  return (
    <BranchTransferWorkspace
      initial={list}
      candidates={candidates}
      branches={branches.branches}
      currentBranchId={list.currentBranchId || branches.currentBranchId || ""}
      canMutate={session ? canTransferGold(session.role) : false}
    />
  );
}
