// START - ECO0692_ANHNT - P22 - 25/12/2026
import { getPosSession } from "@/shared/auth/session";
import { canMutateAdminData } from "@/shared/auth/permissions";
import { BranchDirectory } from "./BranchDirectory";
import { listBranches } from "./query";

export async function BranchPage() {
  const [session, data] = await Promise.all([getPosSession(), listBranches()]);
  return (
    <BranchDirectory data={data} canMutate={session ? canMutateAdminData(session.role) : false} />
  );
}
// END - ECO0692_ANHNT - P22 - 25/12/2026
