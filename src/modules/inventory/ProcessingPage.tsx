// START - ECO0692_ANHNT - P21 processing - 24/12/2026
import { redirect } from "next/navigation";
import { getBranchContext } from "@/modules/branch/query";
import { canMutateAdminData, isProcessingFacility } from "@/shared/auth/permissions";
import { getPosSession } from "@/shared/auth/session";
import { ROUTES } from "@/shared/navigation/routes";
import {
  getProcessingWorkspaceCounts,
  listProcessingOrders,
} from "./processing-actions";
import { listBrands } from "./actions";
import {
  listBrandCategoryLinks,
  listCategories,
  listPriceRows,
  listProductTypes,
  listStock,
} from "./query";
import { ProcessingFacilityWorkspace } from "./components/ProcessingFacilityWorkspace";
import { ProcessingWorkspace } from "./components/ProcessingWorkspace";

export async function ProcessingPage() {
  const session = await getPosSession();
  if (!session) {
    redirect("/login");
  }

  const facility = isProcessingFacility(session.role);
  const admin = canMutateAdminData(session.role);
  if (!facility && !admin) {
    redirect(ROUTES.inventory);
  }

  const [productTypes, brands, categories, priceRows, brandCategories] = await Promise.all([
    listProductTypes(),
    listBrands(),
    listCategories(),
    listPriceRows(),
    listBrandCategoryLinks(),
  ]);
  const activeBrands = brands.filter((b) => b.isActive);

  if (facility) {
    const [ordersRes, branchCtx] = await Promise.all([
      listProcessingOrders("", 100, 0, "SOURCE"),
      getBranchContext(),
    ]);
    return (
      <ProcessingFacilityWorkspace
        initialOrders={ordersRes.ok ? ordersRes.data.items : []}
        branches={branchCtx.branches}
        productTypes={productTypes}
        brands={activeBrands}
        categories={categories}
        priceRows={priceRows}
        brandCategories={brandCategories}
      />
    );
  }

  const [ordersRes, inboundRes, countsRes, stockRows] = await Promise.all([
    listProcessingOrders("", 100, 0, "SOURCE"),
    listProcessingOrders("", 100, 0, "INBOUND"),
    getProcessingWorkspaceCounts(),
    listStock({ includeMarketGold: true, withPurity: true }),
  ]);

  return (
    <ProcessingWorkspace
      initialOrders={ordersRes.ok ? ordersRes.data.items : []}
      initialInboundOrders={inboundRes.ok ? inboundRes.data.items : []}
      pendingInboundCount={countsRes.ok ? countsRes.data.pendingInbound : 0}
      rows={stockRows}
      productTypes={productTypes}
    />
  );
}
// END - ECO0692_ANHNT - P21 processing - 24/12/2026