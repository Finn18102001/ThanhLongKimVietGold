import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { matchAwaitingGoldRow } from "../fund-gold/awaiting-gold-match.ts";
import type { SaleAwaitingGoldRow } from "../fund-gold/types.ts";
import { isPosSavedOrderScanCode } from "./yc-scan-code.ts";

const row = (partial: Partial<SaleAwaitingGoldRow>): SaleAwaitingGoldRow => ({
  saleId: "sale-1",
  saleNo: "SALE-005773",
  invoiceNo: "HD006480",
  totalDong: 1,
  paidDong: 0,
  paymentStatus: "UNPAID",
  fulfillmentStatus: "UNFULFILLED",
  createdAt: null,
  customerName: null,
  pendingYcCount: 1,
  confirmedYcCount: 0,
  canConfirmGold: false,
  ...partial,
});

describe("isPosSavedOrderScanCode", () => {
  it("accepts HD and DH document codes from YC slips", () => {
    assert.equal(isPosSavedOrderScanCode("HD006480"), true);
    assert.equal(isPosSavedOrderScanCode(" dh005443 "), true);
  });

  it("rejects product labels and buy codes", () => {
    assert.equal(isPosSavedOrderScanCode("MSP-0001"), false);
    assert.equal(isPosSavedOrderScanCode("BUY-000446"), false);
    assert.equal(isPosSavedOrderScanCode("HD"), false);
  });
});

describe("matchAwaitingGoldRow", () => {
  it("opens the saved row by invoice code, case-insensitive", () => {
    const found = matchAwaitingGoldRow([row({})], "hd006480");
    assert.equal(found?.saleId, "sale-1");
    assert.equal(found?.invoiceNo, "HD006480");
  });

  it("returns null when the code is not in the visible saved list", () => {
    assert.equal(matchAwaitingGoldRow([row({})], "HD006479"), null);
  });
});
