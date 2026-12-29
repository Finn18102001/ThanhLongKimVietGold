import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  assertBuyMaySkipMelt,
  buyLinesMayOfferSkipMelt,
} from "./skip-melt-eligibility.ts";

describe("skip-melt eligibility (FE = pos_buy_skip_melt)", () => {
  it("catalog-only cart may offer skip", () => {
    const lines = [{ isMarketGold: false }, { isMarketGold: false }];
    assert.equal(buyLinesMayOfferSkipMelt(lines), true);
    assert.equal(assertBuyMaySkipMelt(lines), null);
  });

  it("market line blocks skip", () => {
    const lines = [{ isMarketGold: false }, { isMarketGold: true }];
    assert.equal(buyLinesMayOfferSkipMelt(lines), false);
    assert.match(assertBuyMaySkipMelt(lines) ?? "", /thị trường/);
  });

  it("empty cart", () => {
    assert.equal(buyLinesMayOfferSkipMelt([]), false);
    assert.equal(assertBuyMaySkipMelt([]), "Chưa có hàng.");
  });
});