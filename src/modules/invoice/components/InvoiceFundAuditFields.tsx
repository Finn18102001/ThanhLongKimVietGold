import { fundAuditPersonLabel } from "@/modules/fund-cash/fund-audit-types";
import type { InvoiceDetail } from "../types";

export function shouldShowInvoiceFundAudit(invoice: InvoiceDetail): boolean {
  if (invoice.employeeFundEnabled || invoice.cashFundConfirmed) return true;
  const a = invoice.fundAudit;
  if (!a) return false;
  return !!(
    a.ycRequestedBy ||
    a.cashFundLoginEmail ||
    a.cashFundSessionOwner ||
    a.cashFundSessionOwnerName ||
    a.goldReturnBy
  );
}

function AuditRow({
  label,
  primary,
  secondary,
}: {
  label: string;
  primary: string;
  secondary?: string | null;
}) {
  return (
    <div className="mt-1.5 text-[13px]">
      <div className="flex items-start justify-between gap-3">
        <span className="shrink-0 text-[var(--tlkv-muted)]">{label}</span>
        <span className="max-w-[58%] text-right font-medium break-words">
          {primary || "-"}
        </span>
      </div>
      {secondary ? (
        <p className="mt-0.5 text-right text-[11px] text-[var(--tlkv-muted)] break-all">
          Đăng nhập: {secondary}
        </p>
      ) : null}
    </div>
  );
}

/** P29: YC quỹ tiền + trả vàng + sở hữu phiên QT chính. */
export function InvoiceFundAuditFields({ invoice }: { invoice: InvoiceDetail }) {
  if (!shouldShowInvoiceFundAudit(invoice)) return null;
  const a = invoice.fundAudit;
  if (!a) return null;

  const ycAuthor = fundAuditPersonLabel(a.ycRequestedByName, a.ycRequestedBy);
  const sessionOwner = fundAuditPersonLabel(
    a.cashFundSessionOwnerName,
    a.cashFundSessionOwner,
  );
  const goldBy = fundAuditPersonLabel(a.goldReturnByName, a.goldReturnBy);
  return (
    <div className="mt-3 border-t border-[var(--tlkv-line)] pt-3">
      <p className="text-[12px] font-semibold text-[var(--tlkv-muted)]">Audit quỹ</p>
      {ycAuthor ? (
        <AuditRow label="Người lập YC thu/chi" primary={ycAuthor} />
      ) : null}
      <AuditRow
        label="Sở hữu phiên quỹ tiền"
        primary={sessionOwner}
        secondary={a.cashFundLoginEmail}
      />
      <AuditRow
        label="Xác nhận trả vàng"
        primary={goldBy}
        secondary={a.goldReturnBy}
      />
    </div>
  );
}
