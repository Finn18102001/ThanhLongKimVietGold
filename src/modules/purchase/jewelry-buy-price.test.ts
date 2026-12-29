import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { allocateBuybackLineDong, buybackAmountDong, cartMayOfferBuyback } from "./buyback-amount.ts";
import { catalogItemMatchesBuyTab } from "./purchase-buy-tabs.ts";

describe("buyback amount", () => {
  it("pays the customer the voucher percent of the original invoice", () => {
    assert.equal(buybackAmountDong(10_000_000, 90), 9_000_000);
    assert.equal(buybackAmountDong(11_880_000, 90), 10_692_000);
    assert.equal(buybackAmountDong(1_214_000, 90), 1_092_600);
  });

  it("spreads the locked pay amount so line totals still equal the pay amount", () => {
    assert.deepEqual(allocateBuybackLineDong([1_199_000], 1_092_600), [1_092_600]);
    const split = allocateBuybackLineDong([1_000_000, 500_000, 250_000], 1_575_000);
    assert.equal(split.reduce((sum, value) => sum + value, 0), 1_575_000);
  });

  it("invoice check is available before the cart has a jewelry line", () => {
    assert.equal(cartMayOfferBuyback([]), true);
    assert.equal(
      cartMayOfferBuyback([
        { kind: "catalog", isMarketGold: false, metalClass: "GOLD_INVESTMENT" },
        { kind: "catalog", isMarketGold: false, metalClass: "GOLD_INVESTMENT" },
      ]),
      true,
    );
  });
});

describe("purchase buy tabs", () => {
  const base = {
    skuId: "1",
    sku: "A",
    name: "SP",
    quantity: 0,
    unitPriceDong: null,
    imageUrl: null,
    browseGroup: "Vàng",
    category: "Vàng",
    brandName: null,
    productTypeId: null,
    weightChi: 1,
    referenceSellDongPerChi: 0,
    suggestedBuyDongPerChi: 1,
    suggestedBuyDongPerPiece: 0,
    priceRowId: null,
    goldTypeHint: null,
    goldAgeHint: null,
    allowDirectBuy: false,
  };

  it("qty 0 catalog still matches its tab", () => {
    assert.equal(
      catalogItemMatchesBuyTab(
        { ...base, metalClass: "GOLD_INVESTMENT", quantity: 0 },
        "GOLD_INVESTMENT",
      ),
      true,
    );
  });

  it("jewelry tab keeps board catalog", () => {
    assert.equal(
      catalogItemMatchesBuyTab({ ...base, metalClass: "GOLD_JEWELRY" }, "GOLD_JEWELRY"),
      true,
    );
  });
});
