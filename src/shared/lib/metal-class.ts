/** Fixed Loại vàng/bạc — display/filter only (P5-01). No CRUD table. */

export const METAL_CLASS_VALUES = [
  "GOLD_INVESTMENT",
  "GOLD_JEWELRY",
  "SILVER_INVESTMENT",
  "SILVER_JEWELRY",
] as const;

export type MetalClass = (typeof METAL_CLASS_VALUES)[number];

export const ACCESSORY_CLASS = "ACCESSORY" as const;

export const PRODUCT_CLASS_VALUES = [...METAL_CLASS_VALUES, ACCESSORY_CLASS] as const;

export type ProductClass = (typeof PRODUCT_CLASS_VALUES)[number];

export const METAL_CLASS_LABELS: Record<MetalClass, string> = {
  GOLD_INVESTMENT: "Vàng tích trữ",
  GOLD_JEWELRY: "Vàng trang sức",
  SILVER_INVESTMENT: "Bạc tích trữ",
  SILVER_JEWELRY: "Bạc trang sức",
};

export const PRODUCT_CLASS_LABELS: Record<ProductClass, string> = {
  ...METAL_CLASS_LABELS,
  ACCESSORY: "Sản phẩm phụ",
};

export const METAL_CLASS_OPTIONS: { value: MetalClass; label: string }[] = METAL_CLASS_VALUES.map(
  (value) => ({ value, label: METAL_CLASS_LABELS[value] }),
);

export const PRODUCT_CLASS_OPTIONS: { value: ProductClass; label: string }[] =
  PRODUCT_CLASS_VALUES.map((value) => ({ value, label: PRODUCT_CLASS_LABELS[value] }));

export function isMetalClass(value: string | null | undefined): value is MetalClass {
  return value != null && (METAL_CLASS_VALUES as readonly string[]).includes(value);
}

export function isProductClass(value: string | null | undefined): value is ProductClass {
  return value != null && (PRODUCT_CLASS_VALUES as readonly string[]).includes(value);
}

export function isAccessoryClass(value: string | null | undefined): boolean {
  return String(value ?? "").trim().toUpperCase() === ACCESSORY_CLASS;
}

export function parseMetalClass(value: string | null | undefined): MetalClass | null {
  const raw = String(value ?? "").trim();
  return isMetalClass(raw) ? raw : null;
}

export function parseProductClass(value: string | null | undefined): ProductClass | null {
  const raw = String(value ?? "").trim();
  return isProductClass(raw) ? raw : null;
}

export function metalClassLabel(value: string | null | undefined): string {
  const parsed = parseProductClass(value);
  return parsed ? PRODUCT_CLASS_LABELS[parsed] : "—";
}
