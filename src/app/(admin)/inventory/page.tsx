import { redirect } from "next/navigation";
import { InventoryPage } from "@/modules/inventory/InventoryPage";
import { getPosSession } from "@/shared/auth/session";
import { isProcessingFacility } from "@/shared/auth/permissions";
import { ROUTES } from "@/shared/navigation/routes";

export default async function InventoryRoute() {
  const session = await getPosSession();
  if (session && isProcessingFacility(session.role)) {
    redirect(ROUTES.inventoryProcessing);
  }
  return <InventoryPage />;
}