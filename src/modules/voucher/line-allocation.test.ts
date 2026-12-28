// START - ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { allocateSaleVouchersToLines, voucherFormLabel } from "./line-allocation.ts";
import type { SaleVoucherSnapshot } from "./types.ts";

function snap(partial: Partial<SaleVoucherSnapshot> & Pick<SaleVoucherSnapshot, "id">): SaleVoucherSnapshot {
  return {
    saleId: "sale-1",
    voucherId: "v-1",
    voucherCode: "CODE",
    voucherName: "Voucher",
    applyGroup: "JEWELRY",
    discountScope: "ORDER_TOTAL",
    discountType: "FIXED_AMOUNT",
    discountValue: 0,
    targetSaleItemId: null,
    targetSkuId: null,
    targetSkuSnapshot: null,
    targetProductNameSnapshot: null,
    baseAmountDong: 0,
    maxDiscountDong: 0,
    actualDiscountDong: 0,
    orderTotalBeforeDong: 0,
    orderTotalAfterDong: 0,
    appliedAt: "2026-12-24T00:00:00Z",
    discountOnSpread: false,
    buyAmountDong: null,
    ...partial,
  };
}

describe("allocateSaleVouchersToLines", () => {
  it("HD006196: Type 1 Trang sức shares one discount, Type 2 stays on its own line", () => {
    const lines = [
      { sku: "TLKVTS002032", metalClass: "GOLD_JEWELRY" },
      { sku: "btmc-vrtl-1", metalClass: "GOLD_INVESTMENT" },
      { sku: "TLKVTS001159", metalClass: "GOLD_JEWELRY" },
    ];
    const out = allocateSaleVouchersToLines(lines, [
      snap({ id: "s1", voucherCode: "UUDAIDVTS-SP", actualDiscountDong: 483234 }),
      snap({
        id: "s2",
        voucherCode: "GIOVANG",
        applyGroup: "GOLD_INVESTMENT",
        discountScope: "ITEM_UNIT_PRICE",
        targetSkuSnapshot: "btmc-vrtl-1",
        actualDiscountDong: 80000,
      }),
    ]);
    assert.deepEqual(out, [
      { code: "UUDAIDVTS-SP", formLabel: "Tổng hóa đơn (Trang sức)", discountDong: 483234, orderMergeKey: "s1" },
      { code: "GIOVANG", formLabel: "Đơn giá sản phẩm", discountDong: 80000, orderMergeKey: null },
      { code: "UUDAIDVTS-SP", formLabel: "Tổng hóa đơn (Trang sức)", discountDong: 0, orderMergeKey: "s1" },
    ]);
  });

  it("Type 2 on two products: same code, separate discount per line; line without voucher is null", () => {
    const out = allocateSaleVouchersToLines(
      [
        { sku: "tlkv-nt-3", metalClass: "GOLD_INVESTMENT" },
        { sku: "tlkv-nt-1", metalClass: "GOLD_INVESTMENT" },
        { sku: "TS999", metalClass: "GOLD_JEWELRY" },
      ],
      [
        snap({ id: "a", voucherCode: "GIOVANG", applyGroup: "GOLD_INVESTMENT", discountScope: "ITEM_UNIT_PRICE", targetSkuSnapshot: "tlkv-nt-1", actualDiscountDong: 30000 }),
        snap({ id: "b", voucherCode: "GIOVANG", applyGroup: "GOLD_INVESTMENT", discountScope: "ITEM_UNIT_PRICE", targetSkuSnapshot: "TLKV-NT-3", actualDiscountDong: 90000 }),
      ],
    );
    assert.equal(out[0]?.discountDong, 90000);
    assert.equal(out[1]?.discountDong, 30000);
    assert.equal(out[0]?.orderMergeKey, null);
    assert.equal(out[2], null);
  });

  it("unmatched snapshot falls back to first free line so total discount is kept", () => {
    const out = allocateSaleVouchersToLines(
      [{ sku: "X1", metalClass: null }],
      [snap({ id: "c", discountScope: "ITEM_LABOR_FEE", targetSkuSnapshot: "OTHER", actualDiscountDong: 9900 })],
    );
    assert.equal(out[0]?.discountDong, 9900);
    assert.equal(out[0]?.formLabel, "Giá công bán");
  });

  // START - Cursor - p18-voucher-stack-scope - 26/12/2026
  it("ORDER_TOTAL + labor on the only jewelry line keeps both discounts", () => {
    const out = allocateSaleVouchersToLines(
      [{ sku: "TLKVTS001153", metalClass: "GOLD_JEWELRY" }],
      [
        snap({
          id: "labor",
          voucherCode: "UUDAIVTS-TC10",
          discountScope: "ITEM_LABOR_FEE",
          targetSkuSnapshot: "TLKVTS001153",
          actualDiscountDong: 16192,
        }),
        snap({ id: "order", voucherCode: "UUDAIDVTS-SP", actualDiscountDong: 425000 }),
      ],
    );
    assert.equal(out[0]?.discountDong, 16192 + 425000);
    assert.equal(out[0]?.code, "UUDAIVTS-TC10, UUDAIDVTS-SP");
    assert.equal(out[0]?.orderMergeKey, null);
  });
  // END - Cursor - p18-voucher-stack-scope - 26/12/2026

  it("form label for Type 4 and Type 1 vàng tích trữ", () => {
    assert.equal(voucherFormLabel({ discountScope: "ITEM_PIECE_DISCOUNT", applyGroup: "JEWELRY" }), "Giảm giá sản phẩm");
    assert.equal(
      voucherFormLabel({ discountScope: "ORDER_TOTAL", applyGroup: "GOLD_INVESTMENT" }),
      "Tổng hóa đơn (Vàng tích trữ)",
    );
  });
});
// END - ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
