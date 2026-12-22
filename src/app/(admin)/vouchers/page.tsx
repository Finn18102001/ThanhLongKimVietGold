import { assertAdminRead } from "@/shared/auth/assert";
import { listVouchers } from "@/modules/voucher/query";
import { VoucherWorkspace } from "@/modules/voucher/components/VoucherWorkspace";

export const dynamic = "force-dynamic";

export default async function VouchersPage() {
  await assertAdminRead();
  const vouchers = await listVouchers();
  return <VoucherWorkspace initialVouchers={vouchers} />;
}
