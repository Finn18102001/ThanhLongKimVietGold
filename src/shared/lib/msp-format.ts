/** Client-safe: format product name with MSP prefix for certificate / print. */
export function formatInvoiceProductNameWithMsp(
  productName: string,
  msp: string | null | undefined,
): string {
  const name = String(productName ?? "").trim();
  const code = String(msp ?? "").trim();
  if (!code) return name;
  if (!name) return code;
  return `${code}:${name}`;
}