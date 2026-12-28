import { redirect } from "next/navigation";
import { canMutateAdminData, isProcessingFacility } from "@/shared/auth/permissions";
import { getPosSession } from "@/shared/auth/session";
import { ROUTES } from "@/shared/navigation/routes";
import { ProcessingHistoryWorkspace } from "./components/ProcessingHistoryWorkspace";
import { listProcessingHistory } from "./processing-actions";

export async function ProcessingHistoryPage() {
  const session = await getPosSession();
  if (!session) {
    redirect("/login");
  }

  const facility = isProcessingFacility(session.role);
  const admin = canMutateAdminData(session.role);
  if (!facility && !admin) {
    redirect(ROUTES.inventory);
  }

  const scope = facility ? "FACILITY" : "ADMIN";
  const res = await listProcessingHistory({ limit: 200, offset: 0, scope });

  return (
    <ProcessingHistoryWorkspace
      initialItems={res.ok ? res.data.items : []}
      initialTotal={res.ok ? res.data.total : 0}
      scope={scope}
      title={facility ? "Lịch sử gia công" : "Lịch sử xuất gia công"}
      excelFilePrefix={facility ? "lich-su-gia-cong-xuong" : "lich-su-xuat-gia-cong"}
    />
  );
}