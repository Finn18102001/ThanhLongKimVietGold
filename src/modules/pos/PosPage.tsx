import { Suspense } from "react";
import { getPosSession } from "@/shared/auth/session";
import { canMutateAdminData, isCustomerCare } from "@/shared/auth/permissions";
import { getCashFundState } from "@/modules/fund-cash/main-sub/query";
import { withPerfSpan } from "@/shared/lib/perf-span";
import { CashRequestCards } from "@/modules/fund-cash/CashRequestCards";
import { listCashRequests } from "@/modules/fund-cash/query";
import { resolveCashClerkShellMode } from "@/modules/fund-cash/resolveCashClerkShell";
import { listSalesAwaitingGold } from "@/modules/fund-gold/awaitingGoldActions";
import { canOpenEmployeeGoldModule } from "@/modules/fund-gold/query";
import type { SaleAwaitingGoldRow } from "@/modules/fund-gold/types";
import { isEmployeeFundEnabled } from "@/modules/settings/query";
import { PosTerminal } from "./PosTerminal";
import { listPosOperators, loadPosSellShellBundle } from "./query";
import { isSharedPosCounterEmail } from "./types";

export async function PosPage() {
  return withPerfSpan("page.pos", async () => {
    const shellMode = await resolveCashClerkShellMode();
    if (shellMode === "cash_clerk") {
      const requests = await listCashRequests({ status: "PENDING", limit: 100, offset: 0 });
      return (
        <Suspense fallback={<div className="p-6 text-[13px] text-[var(--tlkv-muted)]">Đang tải Quỹ tiền...</div>}>
          <CashRequestCards
            kind="THU"
            title="Bán hàng · YC thu chờ xác nhận"
            subtitle="Quỹ tiền: card hóa đơn thu — click để xem đủ và xác nhận. Không hiện danh mục SP."
            initialRequests={requests}
            canAct
          />
        </Suspense>
      );
    }

    // Plan A: one RPC shell bundle. Plan C: marketPrices reused by client catalog SA.
    // Shell-first: do not await full catalog here (PERF open-tab). Client loads same listPosCatalog.
    const [shell, session, flagOn] = await Promise.all([
      loadPosSellShellBundle(),
      getPosSession(),
      isEmployeeFundEnabled(),
    ]);
    const { brands, productTypes, heldOrders, marketPrices } = shell;

    let awaitingGoldItems: SaleAwaitingGoldRow[] = [];
    let ycScanOpensSavedOrder = false;
    let canRejectAwaitingYc = false;
    let goldStaffCanReject = false;
    if (flagOn) {
      try {
        const gold = await canOpenEmployeeGoldModule();
        if (gold.allowed && (gold.access.staffAccountId || gold.access.isAdmin)) {
          ycScanOpensSavedOrder = true;
          const list = await listSalesAwaitingGold();
          awaitingGoldItems = list.items;
        }
        // P25: tài khoản quỹ vàng hủy YC thu khi còn PENDING.
        goldStaffCanReject = Boolean(gold.allowed && gold.access.staffAccountId);
      } catch {
        awaitingGoldItems = [];
        ycScanOpensSavedOrder = false;
        goldStaffCanReject = false;
      }
    }

    if (flagOn && session) {
      const fund = await getCashFundState();
      canRejectAwaitingYc =
        canMutateAdminData(session.role) ||
        fund?.mySession?.status === "ACTIVE" ||
        goldStaffCanReject;
    }

    const showCounterStaffPicker = isSharedPosCounterEmail(session?.email);
    const operators = showCounterStaffPicker ? await listPosOperators() : [];
    return (
      <Suspense fallback={<div className="p-6 text-[13px] text-[var(--tlkv-muted)]">Đang tải quầy...</div>}>
        <PosTerminal
          browseOnly={session ? isCustomerCare(session.role) : false}
          catalog={[]}
          catalogDeferred
          marketPrices={marketPrices}
          brands={brands}
          productTypes={productTypes}
          initialHeldOrders={heldOrders}
          employeeFundEnabled={flagOn}
          initialAwaitingGold={awaitingGoldItems}
          ycScanOpensSavedOrder={ycScanOpensSavedOrder}
          canRejectAwaitingYc={canRejectAwaitingYc}
          saleContext={{
            staffId: session?.staffId ?? null,
            isShared: showCounterStaffPicker,
            operators,
          }}
        />
      </Suspense>
    );
  });
}
