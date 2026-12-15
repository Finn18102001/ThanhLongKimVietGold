import { Suspense } from "react";
import { getPosSession } from "@/shared/auth/session";
import { canAdminRead } from "@/shared/auth/permissions";
import { formatDong } from "@/shared/lib/money";
import { InventoryKpis } from "./components/InventoryKpis";
import { InventorySidePanels } from "./components/InventorySidePanels";
import { StockTable } from "./components/StockTable";
import { listLedger, listProductTypes, listStock } from "./query";
import { LOW_STOCK_DISPLAY_QTY, stockStatus } from "./types";

function formatChiTotal(weight: number): string {
  return `${weight.toLocaleString("vi-VN", { maximumFractionDigits: 2 })} chỉ`;
}

async function InventorySidePanelAsync() {
  const ledger = await listLedger();
  return <InventorySidePanels ledger={ledger} />;
}

export async function InventoryPage() {
  const session = await getPosSession();
  // STAFF (= nhân viên) không xem Giá vốn gần nhất trên Tồn kho hiện tại.
  const showLastCost = session ? canAdminRead(session.role) : false;
  const [rows, productTypes] = await Promise.all([
    listStock({ includeMarketGold: true, withPurity: true }),
    listProductTypes(),
  ]);
  const skuCount = rows.length;
  const totalQty = rows.reduce((sum, row) => sum + row.quantity, 0);
  const totalWeightChi = rows.reduce((sum, row) => sum + row.quantity * row.weightChi, 0);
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
      <InventoryKpis
        skuCount={String(skuCount)}
        totalQty={String(totalQty)}
        totalWeight={formatChiTotal(totalWeightChi)}
        valueLabel={formatDong(value)}
        lowStock={String(lowStock)}
        lowStockHint={`Sắp hết / hết hàng (tồn ≤ ${LOW_STOCK_DISPLAY_QTY})`}
      />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <StockTable rows={rows} productTypes={productTypes} showLastCost={showLastCost} />
        <Suspense
          fallback={
            <div className="h-[320px] animate-pulse rounded-[12px] bg-white shadow-[var(--tlkv-shadow)]" />
          }
        >
          <InventorySidePanelAsync />
        </Suspense>
      </div>
    </div>
  );
}
