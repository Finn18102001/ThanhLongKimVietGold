/** YC slip scan codes that map to a saved sale / deposit document. */
export function isPosSavedOrderScanCode(raw: string): boolean {
  return /^(HD|DH)\d+$/i.test(raw.trim());
}
