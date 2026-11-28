/** Fixed personal transfer labels — stored as receive_account_note when kind=PERSONAL. */
export const PERSONAL_TRANSFER_NOTES = [
  "Cá nhân 1",
  "Cá nhân 2",
  "Cá nhân 3",
  "Cá nhân 4",
  "Cá nhân 5",
] as const;

export type PersonalTransferNote = (typeof PERSONAL_TRANSFER_NOTES)[number];

export function isPersonalTransferNote(value: string): value is PersonalTransferNote {
  return (PERSONAL_TRANSFER_NOTES as readonly string[]).includes(value);
}

/**
 * CSV/Excel column «Tài khoản TT»:
 * - Tiền mặt → trống
 * - Chuyển khoản (hoặc MIXED có CK) → «Công ty» hoặc «Cá nhân 1…5» khi có
 */
export function formatTransferAccountTtLabel(input: {
  paymentMethod: string | null | undefined;
  receiveAccountKind?: string | null;
  receiveAccountNote?: string | null;
}): string {
  const method = String(input.paymentMethod ?? "")
    .trim()
    .toUpperCase();
  if (!method || method === "CASH") return "";
  if (method !== "TRANSFER" && method !== "MIXED") return "";

  const kind = String(input.receiveAccountKind ?? "")
    .trim()
    .toUpperCase();
  if (kind === "COMPANY") return "Công ty";
  if (kind === "PERSONAL") {
    const note = String(input.receiveAccountNote ?? "").trim();
    if (isPersonalTransferNote(note)) return note;
    return note || "Cá nhân";
  }
  return "";
}
