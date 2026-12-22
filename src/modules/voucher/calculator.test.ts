import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeVoucherMaxDiscount,
  listEligibleGroupsInCart,
  reconcileVoucherSelections,
  validateActualDiscount,
  type VoucherCartLine,
} from "./calculator.ts";
import type { VoucherRecord } from "./types.ts";
import {
  resolveVoucherDisplayStatus,
  resolveVoucherGroupFromMetalClass,
} from "./types.ts";

const sampleLines: VoucherCartLine[] = [
  {
    skuId: "sku-j1",
    sku: "TS001",
    name: "Nhẫn vàng 18K",
    metalClass: "GOLD_JEWELRY",
    quantity: 3,
    unitPriceDong: 2_000_000,
    lineTotalDong: 6_000_000,
    laborFinalUnitDong: 500_000,
  },
  {
    skuId: "sku-j2",
    sku: "BS001",
    name: "Lắc tay bạc",
    metalClass: "SILVER_JEWELRY",
    quantity: 1,
    unitPriceDong: 1_000_000,
    lineTotalDong: 1_000_000,
    laborFinalUnitDong: 200_000,
  },
  {
    skuId: "sku-g1",
    sku: "VTT001",
    name: "Nhẫn tròn 9999",
    metalClass: "GOLD_INVESTMENT",
    quantity: 2,
    unitPriceDong: 10_000_000,
    lineTotalDong: 20_000_000,
    laborFinalUnitDong: 0,
  },
  {
    skuId: "sku-acc",
    sku: "TLKVPP001",
    name: "Hộp nhẫn",
    metalClass: "ACCESSORY",
    quantity: 1,
    unitPriceDong: 30_000,
    lineTotalDong: 30_000,
    laborFinalUnitDong: 0,
  },
];

describe("P18 Voucher group & status resolution", () => {
  it("maps GOLD_JEWELRY & SILVER_JEWELRY to JEWELRY, GOLD_INVESTMENT to GOLD_INVESTMENT, others to null", () => {
    assert.equal(resolveVoucherGroupFromMetalClass("GOLD_JEWELRY"), "JEWELRY");
    assert.equal(resolveVoucherGroupFromMetalClass("SILVER_JEWELRY"), "JEWELRY");
    assert.equal(resolveVoucherGroupFromMetalClass("GOLD_INVESTMENT"), "GOLD_INVESTMENT");
    assert.equal(resolveVoucherGroupFromMetalClass("SILVER_INVESTMENT"), null);
    assert.equal(resolveVoucherGroupFromMetalClass("ACCESSORY"), null);
    assert.equal(resolveVoucherGroupFromMetalClass(null), null);
  });

  it("computes display status correctly", () => {
    const now = new Date("2026-12-22T10:00:00Z");
    assert.equal(
      resolveVoucherDisplayStatus(
        { isActive: false, startsAt: "2026-12-01T00:00:00Z", endsAt: "2026-12-31T00:00:00Z" },
        now,
      ),
      "INACTIVE",
    );
    assert.equal(
      resolveVoucherDisplayStatus(
        { isActive: true, startsAt: "2026-12-25T00:00:00Z", endsAt: "2026-12-31T00:00:00Z" },
        now,
      ),
      "SCHEDULED",
    );
    assert.equal(
      resolveVoucherDisplayStatus(
        { isActive: true, startsAt: "2026-12-01T00:00:00Z", endsAt: "2026-12-20T00:00:00Z" },
        now,
      ),
      "EXPIRED",
    );
    assert.equal(
      resolveVoucherDisplayStatus(
        { isActive: true, startsAt: "2026-12-01T00:00:00Z", endsAt: "2026-12-31T00:00:00Z" },
        now,
      ),
      "ACTIVE",
    );
  });
});

describe("P18 Voucher calculator — 3 Options x PERCENT / FIXED_AMOUNT", () => {
  it("Option 1 (ORDER_TOTAL) PERCENT & FIXED_AMOUNT apply only to matching group", () => {
    // Jewelry group subtotal = 6,000,000 + 1,000,000 = 7,000,000
    const pct = computeVoucherMaxDiscount(
      {
        applyGroup: "JEWELRY",
        discountScope: "ORDER_TOTAL",
        discountType: "PERCENT",
        discountValue: 10,
      },
      sampleLines,
    );
    assert.equal(pct.eligible, true);
    assert.equal(pct.baseAmountDong, 7_000_000);
    assert.equal(pct.maxDiscountDong, 700_000);

    const fixed = computeVoucherMaxDiscount(
      {
        applyGroup: "JEWELRY",
        discountScope: "ORDER_TOTAL",
        discountType: "FIXED_AMOUNT",
        discountValue: 450_000,
      },
      sampleLines,
    );
    assert.equal(fixed.eligible, true);
    assert.equal(fixed.maxDiscountDong, 450_000);

    // Gold investment group subtotal = 20,000,000 (independent from Jewelry)
    const gold = computeVoucherMaxDiscount(
      {
        applyGroup: "GOLD_INVESTMENT",
        discountScope: "ORDER_TOTAL",
        discountType: "PERCENT",
        discountValue: 5,
      },
      sampleLines,
    );
    assert.equal(gold.baseAmountDong, 20_000_000);
    assert.equal(gold.maxDiscountDong, 1_000_000);
  });

  it("Option 2 (ITEM_UNIT_PRICE) applies across full quantity of selected line (PO decision)", () => {
    // sku-j1: unitPrice = 2,000,000, qty = 3 -> base = 6,000,000; 10% -> 600,000
    const pct = computeVoucherMaxDiscount(
      {
        applyGroup: "JEWELRY",
        discountScope: "ITEM_UNIT_PRICE",
        discountType: "PERCENT",
        discountValue: 10,
      },
      sampleLines,
      "sku-j1",
    );
    assert.equal(pct.eligible, true);
    assert.equal(pct.baseAmountDong, 6_000_000);
    assert.equal(pct.maxDiscountDong, 600_000);

    // FIXED_AMOUNT per unit * qty: 150,000 * 3 = 450,000
    const fixed = computeVoucherMaxDiscount(
      {
        applyGroup: "JEWELRY",
        discountScope: "ITEM_UNIT_PRICE",
        discountType: "FIXED_AMOUNT",
        discountValue: 150_000,
      },
      sampleLines,
      "sku-j1",
    );
    assert.equal(fixed.eligible, true);
    assert.equal(fixed.maxDiscountDong, 450_000);
  });

  it("Option 3 (ITEM_LABOR_FEE) applies across full quantity of labor fee and never goes negative", () => {
    // sku-j1: labor = 500,000, qty = 3 -> base = 1,500,000; 20% -> 300,000
    const pct = computeVoucherMaxDiscount(
      {
        applyGroup: "JEWELRY",
        discountScope: "ITEM_LABOR_FEE",
        discountType: "PERCENT",
        discountValue: 20,
      },
      sampleLines,
      "sku-j1",
    );
    assert.equal(pct.eligible, true);
    assert.equal(pct.baseAmountDong, 1_500_000);
    assert.equal(pct.maxDiscountDong, 300_000);

    // Fixed labor discount exceeding labor fee is capped at labor base (never negative)
    const capped = computeVoucherMaxDiscount(
      {
        applyGroup: "JEWELRY",
        discountScope: "ITEM_LABOR_FEE",
        discountType: "FIXED_AMOUNT",
        discountValue: 600_000,
      },
      sampleLines,
      "sku-j1",
    );
    assert.equal(capped.eligible, true);
    assert.equal(capped.maxDiscountDong, 1_500_000);
  });

  it("rejects target SKU removed from cart or belonging to wrong group", () => {
    const wrongGroup = computeVoucherMaxDiscount(
      {
        applyGroup: "JEWELRY",
        discountScope: "ITEM_UNIT_PRICE",
        discountType: "PERCENT",
        discountValue: 10,
      },
      sampleLines,
      "sku-g1",
    );
    assert.equal(wrongGroup.eligible, false);
    assert.equal(wrongGroup.maxDiscountDong, 0);
  });

  it("validates actual discount <= max discount with SRS alert message", () => {
    assert.deepEqual(validateActualDiscount(950_000, 950_470), { ok: true, value: 950_000 });
    assert.deepEqual(validateActualDiscount(950_470, 950_470), { ok: true, value: 950_470 });
    const over = validateActualDiscount(950_471, 950_470);
    assert.equal(over.ok, false);
    if (!over.ok) {
      assert.match(over.message, /Số tiền giảm vượt quá mức tối đa của voucher/);
    }
    const neg = validateActualDiscount(-1, 950_470);
    assert.equal(neg.ok, false);
  });

  it("lists eligible groups in cart", () => {
    const groups = listEligibleGroupsInCart(sampleLines);
    assert.equal(groups.has("JEWELRY"), true);
    assert.equal(groups.has("GOLD_INVESTMENT"), true);
    assert.equal(groups.size, 2);
  });
});

function makeVoucher(patch: Partial<VoucherRecord>): VoucherRecord {
  return {
    id: "v-1",
    code: "TEST",
    name: "Test",
    description: null,
    applyGroup: "JEWELRY",
    discountScope: "ORDER_TOTAL",
    discountType: "PERCENT",
    discountValue: 10,
    startsAt: "2026-12-01T00:00:00Z",
    endsAt: "2026-12-31T00:00:00Z",
    isActive: true,
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
    createdBy: null,
    updatedBy: null,
    ...patch,
  };
}

describe("P18 reconcileVoucherSelections (giỏ thay đổi)", () => {
  it("followMax: số giảm theo mức tối đa mới khi tăng số lượng", () => {
    const voucher = makeVoucher({ discountScope: "ITEM_UNIT_PRICE" });
    const lines = sampleLines.map((l) => (l.skuId === "sku-j1" ? { ...l, quantity: 4, lineTotalDong: 8_000_000 } : l));
    const { slots, totalDiscountDong } = reconcileVoucherSelections(
      { JEWELRY: { voucher, targetSkuId: "sku-j1", actualDiscountDong: 600_000, followMax: true } },
      lines,
    );
    assert.equal(slots.JEWELRY?.actualDiscountDong, 800_000);
    assert.equal(totalDiscountDong, 800_000);
  });

  it("sửa tay: giữ số đã nhập nhưng chặn ở mức tối đa mới khi giảm số lượng", () => {
    const voucher = makeVoucher({ discountScope: "ITEM_UNIT_PRICE" });
    const keep = reconcileVoucherSelections(
      { JEWELRY: { voucher, targetSkuId: "sku-j1", actualDiscountDong: 150_000, followMax: false } },
      sampleLines,
    );
    assert.equal(keep.slots.JEWELRY?.actualDiscountDong, 150_000);
    const lines = sampleLines.map((l) => (l.skuId === "sku-j1" ? { ...l, quantity: 1, lineTotalDong: 2_000_000 } : l));
    const clamp = reconcileVoucherSelections(
      { JEWELRY: { voucher, targetSkuId: "sku-j1", actualDiscountDong: 550_000, followMax: false } },
      lines,
    );
    assert.equal(clamp.slots.JEWELRY?.actualDiscountDong, 200_000);
  });

  it("dòng áp dụng bị xóa: chuyển sang dòng đầu tiên cùng nhóm", () => {
    const voucher = makeVoucher({ discountScope: "ITEM_LABOR_FEE", discountValue: 20 });
    const lines = sampleLines.filter((l) => l.skuId !== "sku-j1");
    const { slots } = reconcileVoucherSelections(
      { JEWELRY: { voucher, targetSkuId: "sku-j1", actualDiscountDong: 300_000, followMax: true } },
      lines,
    );
    assert.equal(slots.JEWELRY?.targetSkuId, "sku-j2");
    assert.equal(slots.JEWELRY?.actualDiscountDong, 40_000);
  });

  it("nhóm không còn sản phẩm: bỏ voucher, tổng giảm 0", () => {
    const voucher = makeVoucher({ applyGroup: "GOLD_INVESTMENT", discountType: "FIXED_AMOUNT", discountValue: 200_000, discountScope: "ITEM_UNIT_PRICE" });
    const lines = sampleLines.filter((l) => l.metalClass !== "GOLD_INVESTMENT");
    const { slots, totalDiscountDong } = reconcileVoucherSelections(
      { GOLD_INVESTMENT: { voucher, targetSkuId: "sku-g1", actualDiscountDong: 400_000, followMax: true } },
      lines,
    );
    assert.equal(slots.GOLD_INVESTMENT, undefined);
    assert.equal(totalDiscountDong, 0);
  });

  it("2 voucher khác nhóm cộng dồn tổng giảm", () => {
    const jewelry = makeVoucher({ id: "v-j" });
    const gold = makeVoucher({ id: "v-g", applyGroup: "GOLD_INVESTMENT", discountScope: "ITEM_UNIT_PRICE", discountType: "FIXED_AMOUNT", discountValue: 200_000 });
    const { totalDiscountDong } = reconcileVoucherSelections(
      {
        JEWELRY: { voucher: jewelry, targetSkuId: null, actualDiscountDong: 0, followMax: true },
        GOLD_INVESTMENT: { voucher: gold, targetSkuId: "sku-g1", actualDiscountDong: 0, followMax: true },
      },
      sampleLines,
    );
    assert.equal(totalDiscountDong, 700_000 + 400_000);
  });
});
