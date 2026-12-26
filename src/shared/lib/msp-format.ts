/** Client-safe: format product name with MSP for certificate / print. */
export function formatInvoiceProductNameWithMsp(
  productName: string,
  msp: string | null | undefined,
): string {
  const name = String(productName ?? "").trim();
  const code = String(msp ?? "").trim();
  if (!code) return name;
  if (!name) return code;
  // START - Cursor - invoice-name-dash-msp - 26/12/2026
  // ZWSP sau " - " — ưu tiên xuống dòng giữa tên và MSP (cột Loại hàng hẹp).
  return `${name} - \u200B${code}`;
  // END - Cursor - invoice-name-dash-msp - 26/12/2026
}
