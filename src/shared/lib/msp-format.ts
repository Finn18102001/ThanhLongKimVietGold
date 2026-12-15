/** Client-safe: format product name with MSP prefix for certificate / print. */
export function formatInvoiceProductNameWithMsp(
  productName: string,
  msp: string | null | undefined,
): string {
  const name = String(productName ?? "").trim();
  const code = String(msp ?? "").trim();
  if (!code) return name;
  if (!name) return code;
  // ZWSP after ":" — ưu tiên xuống dòng giữa MSP và tên (cột Loại hàng hẹp).
  return `${code}:\u200B${name}`;
}