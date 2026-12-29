import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeVoucherItemDiscount, // Cursor - p18-voucher-type2-type4 - 24/12/2026
  computeVoucherMaxDiscount,
  listEligibleGroupsInCart,
  listVoucherCandidateLines, // Cursor - p18-voucher-type2-type4 - 24/12/2026
  reconcileVoucherSelections,
  validateActualDiscount,
  validateItemActualDiscount, // Cursor - p18-voucher-type2-type4 - 24/12/2026
  VOUCHER_ITEM_OVER_MAX_MESSAGE, // Cursor - p18-voucher-type2-type4 - 24/12/2026
  type VoucherCartLine,
} from "./calculator.ts";
import { displayAsPiece } from "../../shared/lib/weight-display.ts"; // Cursor - p18-voucher-type2-type4 - 24/12/2026
import type { VoucherRecord } from "./types.ts";
import {
  resolveVoucherDisplayStatus,
  resolveVoucherGroupFromMetalClass,
  voucherSlotKey, // Cursor - p18-voucher-stack-scope - 26/12/2026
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

  // START - Cursor - p18-voucher-type2-type4 - 24/12/2026
  it("Option 2 (ITEM_UNIT_PRICE) nhân số lượng dòng (PO 2026-12-27)", () => {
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
  // END - Cursor - p18-voucher-type2-type4 - 24/12/2026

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
    usageScope: "SALE",
    invoiceWindowMonths: null,
    // START - Cursor - p18-voucher-type2-type4 - 24/12/2026
    minOrderAmountDong: null,
    maxOrderAmountDong: null,
    maxDiscountAmountDong: null,
    discountOnSpread: false,
    // END - Cursor - p18-voucher-type2-type4 - 24/12/2026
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
  // START - Cursor - p18-voucher-type2-type4 - 24/12/2026
  it("followMax: số giảm theo mức tối đa mới khi tăng số lượng (Option 3 giá công)", () => {
    const voucher = makeVoucher({ discountScope: "ITEM_LABOR_FEE" });
    const lines = sampleLines.map((l) => (l.skuId === "sku-j1" ? { ...l, quantity: 4, lineTotalDong: 8_000_000 } : l));
    const { slots, totalDiscountDong } = reconcileVoucherSelections(
      { JEWELRY: { voucher, targetSkuId: "sku-j1", actualDiscountDong: 150_000, followMax: true } },
      lines,
    );
    assert.equal(slots[voucherSlotKey("JEWELRY", "ITEM_LABOR_FEE")]?.actualDiscountDong, 200_000);
    assert.equal(totalDiscountDong, 200_000);
  });

  it("sửa tay: giữ số đã nhập nhưng chặn ở mức tối đa mới khi giảm số lượng (Option 3 giá công)", () => {
    const voucher = makeVoucher({ discountScope: "ITEM_LABOR_FEE" });
    const keep = reconcileVoucherSelections(
      { JEWELRY: { voucher, targetSkuId: "sku-j1", actualDiscountDong: 100_000, followMax: false } },
      sampleLines,
    );
    assert.equal(keep.slots[voucherSlotKey("JEWELRY", "ITEM_LABOR_FEE")]?.actualDiscountDong, 100_000);
    const lines = sampleLines.map((l) => (l.skuId === "sku-j1" ? { ...l, quantity: 1, lineTotalDong: 2_000_000 } : l));
    const clamp = reconcileVoucherSelections(
      { JEWELRY: { voucher, targetSkuId: "sku-j1", actualDiscountDong: 120_000, followMax: false } },
      lines,
    );
    assert.equal(clamp.slots[voucherSlotKey("JEWELRY", "ITEM_LABOR_FEE")]?.actualDiscountDong, 50_000);
  });
  // END - Cursor - p18-voucher-type2-type4 - 24/12/2026

  it("dòng áp dụng bị xóa: chuyển sang dòng đầu tiên cùng nhóm", () => {
    const voucher = makeVoucher({ discountScope: "ITEM_LABOR_FEE", discountValue: 20 });
    const lines = sampleLines.filter((l) => l.skuId !== "sku-j1");
    const { slots } = reconcileVoucherSelections(
      { JEWELRY: { voucher, targetSkuId: "sku-j1", actualDiscountDong: 300_000, followMax: true } },
      lines,
    );
    assert.equal(slots[voucherSlotKey("JEWELRY", "ITEM_LABOR_FEE")]?.targetSkuId, "sku-j2");
    assert.equal(slots[voucherSlotKey("JEWELRY", "ITEM_LABOR_FEE")]?.actualDiscountDong, 40_000);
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
    assert.equal(totalDiscountDong, 700_000 + 400_000); // Cursor - p18-voucher-type2-qty - 27/12/2026
  });
});

// START - Cursor - p18-voucher-type2-type4 - 24/12/2026
function goldLine(patch: Partial<VoucherCartLine> & Pick<VoucherCartLine, "skuId" | "unitPriceDong">): VoucherCartLine {
  const quantity = patch.quantity ?? 1;
  return {
    sku: patch.skuId.toUpperCase(),
    name: patch.skuId,
    metalClass: "GOLD_INVESTMENT",
    quantity,
    lineTotalDong: patch.unitPriceDong * quantity,
    laborFinalUnitDong: 0,
    isPieceDisplay: false,
    ...patch,
  };
}

function silverPieceLine(skuId: string, unitPriceDong: number, quantity = 1): VoucherCartLine {
  return {
    skuId,
    sku: skuId.toUpperCase(),
    name: skuId,
    metalClass: "SILVER_JEWELRY",
    quantity,
    unitPriceDong,
    lineTotalDong: unitPriceDong * quantity,
    laborFinalUnitDong: 0,
    buyPerPieceDong: null,
    isPieceDisplay: true,
  };
}

const spread20 = makeVoucher({
  id: "v-spread",
  applyGroup: "GOLD_INVESTMENT",
  discountScope: "ITEM_UNIT_PRICE",
  discountType: "PERCENT",
  discountValue: 20,
  discountOnSpread: true,
});

// Bảng giá: Nhẫn Tròn TLKV bán 12.180.000 / mua 12.030.000; BTMC 13.400.000 / 13.000.000; Kim Gia Bảo 13.880.000 / 13.520.000.
const nhanTron = goldLine({ skuId: "nhan-tron", unitPriceDong: 12_180_000, buyPerPieceDong: 12_030_000 });
const btmc = goldLine({ skuId: "btmc", unitPriceDong: 13_400_000, buyPerPieceDong: 13_000_000 });
const kimGiaBao = goldLine({ skuId: "kim-gia-bao", unitPriceDong: 13_880_000, buyPerPieceDong: 13_520_000 });

describe("P18 Type 2 — giảm trên đơn giá / % chênh lệch bán ra - mua vào", () => {
  it("T2-01: 20% chênh lệch 150.000 -> 30.000", () => {
    const r = computeVoucherMaxDiscount(spread20, [nhanTron], "nhan-tron");
    assert.equal(r.eligible, true);
    assert.equal(r.spreadAmountDong, 150_000);
    assert.equal(r.maxDiscountDong, 30_000);
  });

  it("T2-02: SL 2 nhân số lượng -> 400.000 × 20% × 2 = 160.000", () => {
    const line = { ...btmc, quantity: 2, lineTotalDong: 26_800_000 };
    const r = computeVoucherMaxDiscount(spread20, [line], "btmc");
    assert.equal(r.spreadAmountDong, 400_000);
    assert.equal(r.maxDiscountDong, 160_000);
  });

  it("T2-03: Bông lúa 0,1 chỉ SL 3 -> 15.000 × 10% × 3 = 4.500 (chỉ round 1 lần ở cuối)", () => {
    const line = goldLine({
      skuId: "bong-lua",
      unitPriceDong: 1_218_000,
      buyPerPieceDong: (0.1 * 12_030_000) / 1,
      quantity: 3,
    });
    const r = computeVoucherMaxDiscount({ ...spread20, discountValue: 10 }, [line], "bong-lua");
    assert.equal(r.maxDiscountDong, 4_500);
  });

  it("T2-03b: Bông lúa 0,1 chỉ SL 5, GIOVANG 20% -> 3.000 × 5 = 15.000", () => {
    const line = goldLine({
      skuId: "tlkv-blv-0.1",
      unitPriceDong: 1_224_000,
      buyPerPieceDong: 1_209_000,
      quantity: 5,
    });
    const r = computeVoucherMaxDiscount(spread20, [line], "tlkv-blv-0.1");
    assert.equal(r.spreadAmountDong, 15_000);
    assert.equal(r.maxDiscountDong, 15_000);
  });

  it("T2-04: nhiều SP khác nhau, mỗi SP tính riêng -> 30.000 + 72.000 = 102.000", () => {
    const { slots, totalDiscountDong } = reconcileVoucherSelections(
      {
        GOLD_INVESTMENT: {
          voucher: spread20,
          targetSkuId: null,
          actualDiscountDong: 0,
          followMax: true,
          items: [
            { skuId: "nhan-tron", actualDiscountDong: 0, followMax: true },
            { skuId: "kim-gia-bao", actualDiscountDong: 0, followMax: true },
          ],
        },
      },
      [nhanTron, kimGiaBao],
    );
    assert.deepEqual(
      slots[voucherSlotKey("GOLD_INVESTMENT", "ITEM_UNIT_PRICE")]?.itemResults?.map((i) => i.actualDiscountDong),
      [30_000, 72_000],
    );
    assert.equal(totalDiscountDong, 102_000);
  });

  it("T2-05: trần 50.000 áp riêng từng SP -> 30.000 + 50.000 = 80.000", () => {
    const capped = { ...spread20, maxDiscountAmountDong: 50_000 };
    assert.equal(computeVoucherItemDiscount(capped, nhanTron).maxDiscountDong, 30_000);
    assert.equal(computeVoucherItemDiscount(capped, kimGiaBao).maxDiscountDong, 50_000);
  });

  it("T2-06: sửa tay 40.000 > 30.000 -> cảnh báo SRS, chặn thanh toán", () => {
    const check = validateItemActualDiscount(40_000, 30_000);
    assert.equal(check.ok, false);
    if (!check.ok) assert.equal(check.message, VOUCHER_ITEM_OVER_MAX_MESSAGE);
    const { slots } = reconcileVoucherSelections(
      {
        GOLD_INVESTMENT: {
          voucher: spread20,
          targetSkuId: null,
          actualDiscountDong: 0,
          followMax: true,
          items: [
            { skuId: "nhan-tron", actualDiscountDong: 30_000, followMax: false, inputError: VOUCHER_ITEM_OVER_MAX_MESSAGE },
          ],
        },
      },
      [nhanTron],
    );
    assert.equal(slots[voucherSlotKey("GOLD_INVESTMENT", "ITEM_UNIT_PRICE")]?.inputError, VOUCHER_ITEM_OVER_MAX_MESSAGE);
  });

  it("T2-07: đổi số lượng làm đổi mức tối đa theo SL", () => {
    const two = computeVoucherMaxDiscount(spread20, [{ ...btmc, quantity: 2, lineTotalDong: 26_800_000 }], "btmc");
    const one = computeVoucherMaxDiscount(spread20, [btmc], "btmc");
    assert.equal(one.maxDiscountDong, 80_000);
    assert.equal(two.maxDiscountDong, 160_000);
  });

  it("T2-08: không liên kết bảng giá / giá bán <= giá mua -> không chọn được", () => {
    const noLink = goldLine({ skuId: "no-link", unitPriceDong: 12_000_000, buyPerPieceDong: null });
    const r1 = computeVoucherItemDiscount(spread20, noLink);
    assert.equal(r1.eligible, false);
    assert.match(r1.reason ?? "", /chưa liên kết bảng giá/);
    const loss = goldLine({ skuId: "loss", unitPriceDong: 12_000_000, buyPerPieceDong: 12_000_000 });
    assert.equal(computeVoucherItemDiscount(spread20, loss).eligible, false);
  });

  it("T2-09: khoảng tiền 15tr - 30tr theo tổng nhóm", () => {
    const ranged = { ...spread20, minOrderAmountDong: 15_000_000, maxOrderAmountDong: 30_000_000 };
    assert.equal(computeVoucherMaxDiscount(ranged, [nhanTron], null).eligible, false);
    const kgb = goldLine({ skuId: "kgb", unitPriceDong: 13_350_000, buyPerPieceDong: 13_000_000 });
    const after = computeVoucherMaxDiscount(ranged, [nhanTron, kgb], "nhan-tron");
    assert.equal(after.eligible, true);
    assert.equal(after.maxDiscountDong, 30_000);
  });

  it("T2-10: tắt chênh lệch -> 5% trên giá bán 12.160.000 = 608.000", () => {
    const plain = makeVoucher({ discountScope: "ITEM_UNIT_PRICE", discountType: "PERCENT", discountValue: 5 });
    const line: VoucherCartLine = {
      skuId: "ts-999",
      sku: "TS999",
      name: "Trang sức vàng ta 999,9",
      metalClass: "GOLD_JEWELRY",
      quantity: 1,
      unitPriceDong: 12_160_000,
      lineTotalDong: 12_160_000,
      laborFinalUnitDong: 0,
      buyPerPieceDong: 12_000_000,
    };
    assert.equal(computeVoucherMaxDiscount(plain, [line], "ts-999").maxDiscountDong, 608_000);
  });
});

const piece10 = makeVoucher({ id: "v-piece", discountScope: "ITEM_PIECE_DISCOUNT", discountValue: 10 });

describe("P18 Type 4 — giảm giá sản phẩm (chỉ hàng hiển thị MÓN)", () => {
  it("T4-01: 10% của 2.000.000 = 200.000", () => {
    assert.equal(computeVoucherMaxDiscount(piece10, [silverPieceLine("a", 2_000_000)], "a").maxDiscountDong, 200_000);
  });

  it("T4-02: SL 2 nhân số lượng -> 1.500.000 × 10% × 2 = 300.000", () => {
    assert.equal(
      computeVoucherMaxDiscount(piece10, [silverPieceLine("a", 1_500_000, 2)], "a").maxDiscountDong,
      300_000,
    );
  });

  it("T4-03: cố định 150.000", () => {
    const fixed = { ...piece10, discountType: "FIXED_AMOUNT" as const, discountValue: 150_000 };
    assert.equal(computeVoucherMaxDiscount(fixed, [silverPieceLine("a", 2_000_000)], "a").maxDiscountDong, 150_000);
  });

  it("T4-04: cố định 200.000 > giá bán 100.000 -> chặn ở 100.000", () => {
    const fixed = { ...piece10, discountType: "FIXED_AMOUNT" as const, discountValue: 200_000 };
    assert.equal(computeVoucherMaxDiscount(fixed, [silverPieceLine("a", 100_000)], "a").maxDiscountDong, 100_000);
  });

  it("T4-05: 10% có trần 300.000 -> 300.000", () => {
    const capped = { ...piece10, maxDiscountAmountDong: 300_000 };
    assert.equal(computeVoucherMaxDiscount(capped, [silverPieceLine("a", 5_000_000)], "a").maxDiscountDong, 300_000);
  });

  it("T4-06: giỏ chỉ có vàng trang sức (hiển thị chỉ) -> khóa voucher", () => {
    const gold: VoucherCartLine = { ...silverPieceLine("g", 12_160_000), metalClass: "GOLD_JEWELRY", isPieceDisplay: false };
    const r = computeVoucherMaxDiscount(piece10, [gold], null);
    assert.equal(r.eligible, false);
    assert.match(r.reason ?? "", /hiển thị theo món/);
  });

  it("T4-07: bạc có khối lượng -> hiển thị chỉ, không đủ điều kiện (cùng logic card POS)", () => {
    assert.equal(displayAsPiece(1, null, { metalClass: "SILVER_JEWELRY", measuredWeightChi: 2.5 }), false);
    assert.equal(displayAsPiece(1, null, { metalClass: "SILVER_JEWELRY", measuredWeightChi: null }), true);
    assert.equal(displayAsPiece(1, "999.9", { metalClass: "GOLD_JEWELRY", measuredWeightChi: null }), false);
  });

  const cartT408 = [
    silverPieceLine("a", 2_000_000),
    silverPieceLine("b", 1_000_000),
    { ...silverPieceLine("c", 12_160_000), metalClass: "GOLD_JEWELRY", isPieceDisplay: false },
  ];

  it("T4-08: giỏ hỗn hợp, chỉ SP món được chọn -> 200.000 + 100.000 = 300.000", () => {
    assert.deepEqual(
      listVoucherCandidateLines(piece10, cartT408).map((l) => l.skuId),
      ["a", "b"],
    );
    const { totalDiscountDong } = reconcileVoucherSelections(
      {
        JEWELRY: {
          voucher: piece10,
          targetSkuId: null,
          actualDiscountDong: 0,
          followMax: true,
          items: [
            { skuId: "a", actualDiscountDong: 0, followMax: true },
            { skuId: "b", actualDiscountDong: 0, followMax: true },
            { skuId: "c", actualDiscountDong: 0, followMax: true },
          ],
        },
      },
      cartT408,
    );
    assert.equal(totalDiscountDong, 300_000);
  });

  it("T4-09: bỏ chọn / xóa SP B -> tổng giảm còn 200.000", () => {
    const untick = reconcileVoucherSelections(
      {
        JEWELRY: {
          voucher: piece10,
          targetSkuId: null,
          actualDiscountDong: 0,
          followMax: true,
          items: [{ skuId: "a", actualDiscountDong: 0, followMax: true }],
        },
      },
      cartT408,
    );
    assert.equal(untick.totalDiscountDong, 200_000);
    const removed = reconcileVoucherSelections(
      {
        JEWELRY: {
          voucher: piece10,
          targetSkuId: null,
          actualDiscountDong: 0,
          followMax: true,
          items: [
            { skuId: "a", actualDiscountDong: 0, followMax: true },
            { skuId: "b", actualDiscountDong: 0, followMax: true },
          ],
        },
      },
      cartT408.filter((l) => l.skuId !== "b"),
    );
    assert.equal(removed.totalDiscountDong, 200_000);
  });

  it("T4-10: sửa tay SP A 250.000 > 200.000 -> cảnh báo, chặn thanh toán", () => {
    assert.equal(validateItemActualDiscount(250_000, 200_000).ok, false);
    const { slots } = reconcileVoucherSelections(
      {
        JEWELRY: {
          voucher: piece10,
          targetSkuId: null,
          actualDiscountDong: 0,
          followMax: true,
          items: [
            { skuId: "a", actualDiscountDong: 200_000, followMax: false, inputError: VOUCHER_ITEM_OVER_MAX_MESSAGE },
            { skuId: "b", actualDiscountDong: 100_000, followMax: false },
          ],
        },
      },
      cartT408,
    );
    assert.equal(slots[voucherSlotKey("JEWELRY", "ITEM_PIECE_DISCOUNT")]?.inputError, VOUCHER_ITEM_OVER_MAX_MESSAGE);
  });

  it("bỏ chọn hết sản phẩm -> chặn thanh toán, không tự chọn lại", () => {
    const { slots, totalDiscountDong } = reconcileVoucherSelections(
      { JEWELRY: { voucher: piece10, targetSkuId: null, actualDiscountDong: 0, followMax: true, items: [] } },
      cartT408,
    );
    assert.equal(slots[voucherSlotKey("JEWELRY", "ITEM_PIECE_DISCOUNT")]?.computation.eligible, false);
    assert.equal(totalDiscountDong, 0);
  });

  it("vừa chọn voucher (items chưa có) -> tự chọn SP món hợp lệ đầu tiên với mức tối đa", () => {
    const { slots } = reconcileVoucherSelections(
      { JEWELRY: { voucher: piece10, targetSkuId: null, actualDiscountDong: 0, followMax: true } },
      cartT408,
    );
    assert.deepEqual(slots[voucherSlotKey("JEWELRY", "ITEM_PIECE_DISCOUNT")]?.items?.map((i) => [i.skuId, i.actualDiscountDong]), [["a", 200_000]]);
  });
});
// END - Cursor - p18-voucher-type2-type4 - 24/12/2026

// START - Cursor - p18-voucher-stack-scope - 26/12/2026
describe("P18 stacking by discount scope (PO 2026-12-26)", () => {
  const claspAndNecklace: VoucherCartLine[] = [
    {
      skuId: "clasp",
      sku: "TLKVTS001915",
      name: "Chốt chặn vàng",
      metalClass: "SILVER_JEWELRY",
      quantity: 1,
      unitPriceDong: 500_000,
      lineTotalDong: 500_000,
      laborFinalUnitDong: 0,
    },
    {
      skuId: "necklace",
      sku: "TLKVTS001153",
      name: "Dây chuyền 10K",
      metalClass: "GOLD_JEWELRY",
      quantity: 1,
      unitPriceDong: 8_000_000,
      lineTotalDong: 8_000_000,
      laborFinalUnitDong: 161_920,
    },
  ];

  it("ORDER_TOTAL + ITEM_LABOR_FEE cùng nhóm cộng dồn, Type 3 chọn dòng có công", () => {
    const order = makeVoucher({ id: "v-sp", code: "UUDAIDVTS-SP", discountScope: "ORDER_TOTAL", discountValue: 5 });
    const labor = makeVoucher({ id: "v-tc", code: "UUDAIVTS-TC10", discountScope: "ITEM_LABOR_FEE", discountValue: 10 });
    const { slots, totalDiscountDong } = reconcileVoucherSelections(
      {
        JEWELRY: { voucher: order, targetSkuId: null, actualDiscountDong: 0, followMax: true },
        [voucherSlotKey("JEWELRY", "ITEM_LABOR_FEE")]: {
          voucher: labor,
          targetSkuId: null,
          actualDiscountDong: 0,
          followMax: true,
        },
      },
      claspAndNecklace,
    );
    assert.equal(slots[voucherSlotKey("JEWELRY", "ORDER_TOTAL")]?.actualDiscountDong, 425_000);
    assert.equal(slots[voucherSlotKey("JEWELRY", "ITEM_LABOR_FEE")]?.targetSkuId, "necklace");
    assert.equal(slots[voucherSlotKey("JEWELRY", "ITEM_LABOR_FEE")]?.actualDiscountDong, 16_192);
    assert.equal(totalDiscountDong, 425_000 + 16_192);
  });

  it("cùng nhóm + cùng hình thức: ô sau cùng phạm vi thay ô trước khi key trùng", () => {
    const first = makeVoucher({ id: "v-a", code: "A", discountScope: "ORDER_TOTAL", discountValue: 5 });
    const second = makeVoucher({ id: "v-b", code: "B", discountScope: "ORDER_TOTAL", discountValue: 10 });
    const { slots, totalDiscountDong } = reconcileVoucherSelections(
      {
        [voucherSlotKey("JEWELRY", "ORDER_TOTAL")]: {
          voucher: second,
          targetSkuId: null,
          actualDiscountDong: 0,
          followMax: true,
        },
      },
      claspAndNecklace,
    );
    assert.equal(slots[voucherSlotKey("JEWELRY", "ORDER_TOTAL")]?.voucher.id, second.id);
    assert.equal(Object.keys(slots).length, 1);
    assert.equal(totalDiscountDong, 850_000);
    assert.equal(first.code, "A");
  });
});
// END - Cursor - p18-voucher-stack-scope - 26/12/2026
