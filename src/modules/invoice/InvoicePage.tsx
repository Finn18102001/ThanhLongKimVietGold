import { Suspense } from "react";
import { getPosSession } from "@/shared/auth/session";
import { addVnCalendarDays } from "@/shared/lib/datetime";
import { listDocuments } from "./query";
import { InvoiceDirectory } from "./components/InvoiceDirectory";
import { InvoiceDirectoryIntro } from "./components/InvoiceDirectoryIntro";
import { canVoidInvoiceEmail } from "./voidAccess";
import { canAdminRead, canCrossBranchRead } from "@/shared/auth/permissions";
import { wantsAllBranches } from "@/modules/branch/scope";

// START - ECO0692_ANHNT - perf-cashflow-invoice - 16/12/2026
/** Default list window: last 30 VN calendar days (avoids full-history UNION count). */
function defaultInvoiceRange(): { from: string; to: string } {
  const to = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
  return { from: addVnCalendarDays(to, -29), to };
}
// END - ECO0692_ANHNT - perf-cashflow-invoice - 16/12/2026

export async function InvoicePage({
  searchParams,
}: {
  searchParams?: { scope?: string };
}) {
  // START - ECO0692_ANHNT - perf-cashflow-invoice - 16/12/2026
  const range = defaultInvoiceRange();
  const session = await getPosSession();
  const canSeeAllBranches = Boolean(session && canCrossBranchRead(session.role));
  const allBranches = wantsAllBranches(searchParams?.scope, session?.role);
  const initial = await listDocuments({
    limit: 5,
    offset: 0,
    from: range.from,
    to: range.to,
    allBranches,
  });
  // END - ECO0692_ANHNT - perf-cashflow-invoice - 16/12/2026
  const canVoidInvoice = canVoidInvoiceEmail(session?.email);
  return (
    <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
      <InvoiceDirectoryIntro />
      <Suspense fallback={<div className="mt-4 text-[13px] text-[var(--tlkv-muted)]">Đang tải hóa đơn...</div>}>
        <InvoiceDirectory
          initial={initial}
          canVoidInvoice={canVoidInvoice}
          canSeeStockReceipt={session ? canAdminRead(session.role) : false}
          canSeeAllBranches={canSeeAllBranches}
          initialAllBranches={allBranches}
          initialFrom={range.from}
          initialTo={range.to}
        />
      </Suspense>
    </section>
  );
}
