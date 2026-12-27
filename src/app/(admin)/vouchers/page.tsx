import { assertAdminRead } from "@/shared/auth/assert";
import { canMutateAdminData } from "@/shared/auth/permissions";
import { listVouchers } from "@/modules/voucher/query";
import { VoucherWorkspace } from "@/modules/voucher/components/VoucherWorkspace";

export const dynamic = "force-dynamic";

export default async function VouchersPage() {
  const session = await assertAdminRead();
  const vouchers = await listVouchers();
  return (
    <VoucherWorkspace
      initialVouchers={vouchers}
      canMutate={canMutateAdminData(session.role)}
    />
  );
}
