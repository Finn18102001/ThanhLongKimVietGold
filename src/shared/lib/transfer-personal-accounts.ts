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
