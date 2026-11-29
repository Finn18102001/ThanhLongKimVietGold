/** Fixed Loại vàng/bạc — display/filter only (P5-01). No CRUD table. */

export const METAL_CLASS_VALUES = [
  "GOLD_INVESTMENT",
  "GOLD_JEWELRY",
  "SILVER_INVESTMENT",
  "SILVER_JEWELRY",
] as const;

export type MetalClass = (typeof METAL_CLASS_VALUES)[number];

export const METAL_CLASS_LABELS: Record<MetalClass, string> = {
  GOLD_INVESTMENT: "Vàng tích trữ",
  GOLD_JEWELRY: "Vàng trang sức",
  SILVER_INVESTMENT: "Bạc tích trữ",
  SILVER_JEWELRY: "Bạc trang sức",
};

export const METAL_CLASS_OPTIONS: { value: MetalClass; label: string }[] = METAL_CLASS_VALUES.map(
  (value) => ({ value, label: METAL_CLASS_LABELS[value] }),
);

export function isMetalClass(value: string | null | undefined): value is MetalClass {
  return value != null && (METAL_CLASS_VALUES as readonly string[]).includes(value);
}

export function parseMetalClass(value: string | null | undefined): MetalClass | null {
  const raw = String(value ?? "").trim();
  return isMetalClass(raw) ? raw : null;
}

export function metalClassLabel(value: string | null | undefined): string {
  const parsed = parseMetalClass(value);
  return parsed ? METAL_CLASS_LABELS[parsed] : "—";
}
