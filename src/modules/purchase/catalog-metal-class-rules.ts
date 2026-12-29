/** P29 — rules for catalog buy lines and products.metal_class (no server/DB imports). */

export const METAL_CLASS_VALUES = new Set([
  "GOLD_INVESTMENT",
  "GOLD_JEWELRY",
  "SILVER_INVESTMENT",
  "SILVER_JEWELRY",
]);

export type CatalogMetalClassLine = {
  kind: "catalog" | "market" | "jewelry" | string;
  isMarketGold: boolean;
  metalClass?: string | null;
  pickedMetalClass?: string | null;
};

export function catalogLineNeedsMetalClass(line: CatalogMetalClassLine): boolean {
  return line.kind === "catalog" && !line.isMarketGold && !line.metalClass;
}

export function resolvedCatalogMetalClass(line: CatalogMetalClassLine): string | null {
  if (line.metalClass) return line.metalClass;
  const picked = line.pickedMetalClass?.trim() || "";
  return METAL_CLASS_VALUES.has(picked) ? picked : null;
}

export function catalogLinesMissingMetalClass<T extends CatalogMetalClassLine>(
  lines: T[],
): T[] {
  return lines.filter((line) => {
    if (line.kind !== "catalog") return false;
    return catalogLineNeedsMetalClass(line) && !resolvedCatalogMetalClass(line);
  });
}