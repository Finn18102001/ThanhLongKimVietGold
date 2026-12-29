import { getPosSession } from "@/shared/auth/session";
import { canAdminRead } from "@/shared/auth/permissions";
import { createServerSupabase } from "@/shared/supabase/server"; // ECO0692_ANHNT - P26 - 28/12/2026

export type InvoiceAccessScope = {
  email: string;
  seeAll: boolean;
};

/**
 * Admin / ADMIN_VIEWER: full visibility.
 * STAFF: xem mọi HĐ bán/mua trong cơ sở (RPC ẩn STOCK_RECEIPT); mutate vẫn chỉ đơn của mình (assertCanMutate*).
 */
export async function getInvoiceAccessScope(): Promise<InvoiceAccessScope> {
  const session = await getPosSession();
  if (!session) {
    throw new Error("Chưa đăng nhập.");
  }
  return {
    email: session.email.trim().toLowerCase(),
    seeAll: canAdminRead(session.role),
  };
}

export function assertActorOwnsInvoice(
  scope: InvoiceAccessScope,
  actorEmail: string | null | undefined,
): void {
  if (scope.seeAll) return;
  const owner = (actorEmail ?? "").trim().toLowerCase();
  if (!owner || owner !== scope.email) {
    throw new Error("Không có quyền xem hoặc thao tác hóa đơn của nhân viên khác.");
  }
}

// START - ECO0692_ANHNT - P26 - 28/12/2026
/** Quỹ tiền: xem/in HĐ bán đã thanh toán đủ và có YC-THU đã xác nhận (backend quyết định). */
export async function canCashFundPrintInvoice(invoiceNo: string): Promise<boolean> {
  const no = invoiceNo.trim();
  if (!no) return false;
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_invoice_cash_fund_can_print", {
    p_invoice_no: no,
  });
  if (error) return false;
  return data === true;
}
// END - ECO0692_ANHNT - P26 - 28/12/2026
