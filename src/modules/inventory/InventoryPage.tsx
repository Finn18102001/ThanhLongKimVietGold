import { Suspense } from "react";
import { getPosSession } from "@/shared/auth/session";
import { canAdminRead } from "@/shared/auth/permissions";
import { formatDong } from "@/shared/lib/money";
import { isSilverDisplayMetal } from "@/shared/lib/weight-display"; // Cursor - inventory-kpi-gold-silver - 22/12/2026
import { InventoryKpis } from "./components/InventoryKpis";
import { InventorySidePanels } from "./components/InventorySidePanels";
import { StockTable } from "./components/StockTable";
import { listLedger, listProductTypes, listStock } from "./query";
import { LOW_STOCK_DISPLAY_QTY, stockStatus } from "./types";

function formatChiTotal(weight: number): string {
  return `${weight.toLocaleString("vi-VN", { maximumFractionDigits: 2 })} chỉ`;
}

async function InventorySidePanelAsync({ canReceive }: { canReceive: boolean }) {
  const ledger = await listLedger();
  return <InventorySidePanels ledger={ledger} canReceive={canReceive} />; // Cursor - inventory-staff-hide - 22/12/2026
}

export async function InventoryPage() {
  const session = await getPosSession();
  // STAFF (= nhân viên) không xem Giá vốn gần nhất trên Tồn kho hiện tại.
  const showLastCost = session ? canAdminRead(session.role) : false;
  const isAdminReader = showLastCost; // Cursor - inventory-staff-hide - 22/12/2026
  const showInventoryValue = session ? session.role !== "BRANCH_MANAGER" : false;
  const [rows, productTypes] = await Promise.all([
    listStock({ includeMarketGold: true, withPurity: true }),
    listProductTypes(),
  ]);
  const skuCount = rows.length;
  // START - Cursor - inventory-kpi-gold-silver - 22/12/2026
  let goldQty = 0;
  let silverQty = 0;
  let goldWeightChi = 0;
  let silverWeightChi = 0;
  for (const row of rows) {
    const isSilver = isSilverDisplayMetal({
      metalClass: row.metalClass,
      marketClass: row.marketPurityClass,
    });
    const rowWeight = row.quantity * row.weightChi;
    if (isSilver) {
      silverQty += row.quantity;
      silverWeightChi += rowWeight;
    } else {
      goldQty += row.quantity;
      goldWeightChi += rowWeight;
    }
  }
  const totalQty = goldQty + silverQty;
  const totalWeightChi = goldWeightChi + silverWeightChi;
  // END - Cursor - inventory-kpi-gold-silver - 22/12/2026
  const value = rows.reduce(
    (sum, row) => sum + (row.unitPriceDong === null ? 0 : row.unitPriceDong * row.quantity),
    0,
  );
  const lowStock = rows.filter((row) => stockStatus(row.quantity) !== "IN_STOCK").length;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-[18px] font-semibold">Kho hàng</h1>
        <p className="text-[12px] text-[var(--tlkv-muted)]">
          Tồn kho theo mã hàng. Số lượng và tổng trọng lượng lấy từ hệ thống; không sửa tồn tay trên
          bảng này.
        </p>
      </div>
      {/* START - Cursor - inventory-staff-hide - 22/12/2026 */}
      {isAdminReader ? (
        <InventoryKpis
          skuCount={String(skuCount)}
          totalQty={totalQty.toLocaleString("vi-VN")}
          qtyBreakdown={{
            gold: goldQty.toLocaleString("vi-VN"),
            silver: silverQty.toLocaleString("vi-VN"),
          }}
          totalWeight={formatChiTotal(totalWeightChi)}
          weightBreakdown={{
            gold: formatChiTotal(goldWeightChi),
            silver: formatChiTotal(silverWeightChi),
          }}
          valueLabel={formatDong(value)}
          lowStock={String(lowStock)}
          lowStockHint={`Sắp hết / hết hàng (tồn ≤ ${LOW_STOCK_DISPLAY_QTY})`}
          showInventoryValue={showInventoryValue}
        />
      ) : null}
      {/* END - Cursor - inventory-staff-hide - 22/12/2026 */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <StockTable rows={rows} productTypes={productTypes} showLastCost={showLastCost} />
        <Suspense
          fallback={
            <div className="h-[320px] animate-pulse rounded-[12px] bg-white shadow-[var(--tlkv-shadow)]" />
          }
        >
          <InventorySidePanelAsync canReceive={isAdminReader} /> {/* Cursor - inventory-staff-hide - 22/12/2026 */}
        </Suspense>
      </div>
    </div>
  );
}
