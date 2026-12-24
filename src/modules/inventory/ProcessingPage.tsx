// START - ECO0692_ANHNT - P21 processing - 24/12/2026
import { redirect } from "next/navigation";
import { canMutateAdminData } from "@/shared/auth/permissions";
import { getPosSession } from "@/shared/auth/session";
import { ROUTES } from "@/shared/navigation/routes";
import { listProcessingOrders } from "./processing-actions";
import { listProductTypes, listStock } from "./query";
import { ProcessingWorkspace } from "./components/ProcessingWorkspace";

export async function ProcessingPage() {
  const session = await getPosSession();
  if (!session || !canMutateAdminData(session.role)) {
    redirect(ROUTES.inventory);
  }

  const [ordersRes, stockRows, productTypes] = await Promise.all([
    listProcessingOrders("", 100, 0),
    listStock({ includeMarketGold: true }),
    listProductTypes(),
  ]);

  const nonAccessoryRows = stockRows.filter(
    (row) => (row.metalClass ?? "").toUpperCase() !== "ACCESSORY",
  );

  return (
    <ProcessingWorkspace
      initialOrders={ordersRes.ok ? ordersRes.data.items : []}
      rows={nonAccessoryRows}
      productTypes={productTypes}
    />
  );
}
// END - ECO0692_ANHNT - P21 processing - 24/12/2026
