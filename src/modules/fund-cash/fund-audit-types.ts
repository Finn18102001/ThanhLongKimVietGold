/** P29 audit trail — safe for client + server (no Supabase / next/headers). */

export type FundAuditTrail = {
  ycRequestedBy: string | null;
  ycRequestedByName: string | null;
  /** Email tài khoản quỹ tiền đăng nhập lúc xác nhận YC. */
  cashFundLoginEmail: string | null;
  cashFundSessionOwner: string | null;
  cashFundSessionOwnerName: string | null;
  goldReturnBy: string | null;
  goldReturnByName: string | null;
  /** Giữ cho export: email xác nhận YC (thường = cashFundLoginEmail). */
  ycConfirmedBy: string | null;
};

export function emptyFundAuditTrail(): FundAuditTrail {
  return {
    ycRequestedBy: null,
    ycRequestedByName: null,
    cashFundLoginEmail: null,
    cashFundSessionOwner: null,
    cashFundSessionOwnerName: null,
    goldReturnBy: null,
    goldReturnByName: null,
    ycConfirmedBy: null,
  };
}

export function fundAuditPersonLabel(
  name: string | null | undefined,
  email: string | null | undefined,
): string {
  const n = name?.trim();
  if (n) return n;
  const e = email?.trim();
  if (!e) return "";
  return e.split("@")[0] ?? e;
}