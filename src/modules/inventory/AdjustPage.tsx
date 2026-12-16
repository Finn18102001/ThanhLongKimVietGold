import { getPosSession } from "@/shared/auth/session";
import { canMutateAdminData } from "@/shared/auth/permissions";
import { AdjustWorkspace } from "./components/AdjustWorkspace";
import { listAdjustLedger, listProductTypes, listStock } from "./query";

export async function AdjustPage() {
  const session = await getPosSession();
  // START - Cursor - adjust-include-mg - 16/12/2026
  // PO 2026-12-16: include MG; withPurity để không HL → hiện «1 chiếc».
  const [rows, productTypes, ledger] = await Promise.all([
    listStock({ includeMarketGold: true, withPurity: true }),
    listProductTypes(),
    listAdjustLedger(40),
  ]);
  // END - Cursor - adjust-include-mg - 16/12/2026
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-[18px] font-semibold">Kho hàng</h1>
        <p className="text-[12px] text-[var(--tlkv-muted)]">Kho hàng › Điều chỉnh kho</p>
      </div>
      <AdjustWorkspace
        initialRows={rows}
        initialLedger={ledger}
        productTypes={productTypes}
        canMutate={session ? canMutateAdminData(session.role) : false}
      />
    </div>
  );
}
