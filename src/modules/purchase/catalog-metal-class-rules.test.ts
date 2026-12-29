import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  catalogLineNeedsMetalClass,
  catalogLinesMissingMetalClass,
  resolvedCatalogMetalClass,
} from "./catalog-metal-class-rules.ts";

describe("P29 catalog metal_class rules", () => {
  it("requires pick when product metal_class is null", () => {
    const line = {
      kind: "catalog" as const,
      isMarketGold: false,
      metalClass: null,
    };
    assert.equal(catalogLineNeedsMetalClass(line), true);
    assert.equal(resolvedCatalogMetalClass(line), null);
    assert.equal(catalogLinesMissingMetalClass([line]).length, 1);
  });

  it("skips pick when product already classified", () => {
    const line = {
      kind: "catalog" as const,
      isMarketGold: false,
      metalClass: "GOLD_INVESTMENT",
    };
    assert.equal(catalogLineNeedsMetalClass(line), false);
    assert.equal(buyLinesMissingMetalClassCompat([line]).length, 0);
  });

  it("accepts staff pick on unclassified product", () => {
    const line = {
      kind: "catalog" as const,
      isMarketGold: false,
      metalClass: null,
      pickedMetalClass: "SILVER_JEWELRY",
    };
    assert.equal(resolvedCatalogMetalClass(line), "SILVER_JEWELRY");
    assert.equal(catalogLinesMissingMetalClass([line]).length, 0);
  });

  it("ignores market lines", () => {
    const line = { kind: "market", isMarketGold: true, metalClass: null };
    assert.equal(catalogLineNeedsMetalClass(line), false);
  });
});

function buyLinesMissingMetalClassCompat(lines: Parameters<typeof catalogLinesMissingMetalClass>[0]) {
  return catalogLinesMissingMetalClass(lines);
}