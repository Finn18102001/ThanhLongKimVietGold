// Cursor - invoice-print-after-cash-confirm - 26/12/2026
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  canPrintSalesInvoice,
  fulfillmentLabel,
  invoiceGoldFundPrintWarning,
  invoicePrintNeedsGoldFundWarning,
  invoiceLifecycleStatus,
} from "./labels.ts";

describe("canPrintSalesInvoice Flag ON", () => {
  it("hides print when unpaid and YC-THU is not confirmed", () => {
    assert.equal(
      canPrintSalesInvoice({
        employeeFundEnabled: true,
        cashFundConfirmed: false,
        invoiceCompleted: false,
      }),
      false,
    );
  });

  it("hides print when sale looks paid but cash fund has not confirmed", () => {
    const lifecycle = invoiceLifecycleStatus(0, "SALE", "UNFULFILLED", "PAID");
    assert.equal(lifecycle, "AWAITING_GOLD");
    assert.equal(
      canPrintSalesInvoice({
        employeeFundEnabled: true,
        cashFundConfirmed: false,
        invoiceCompleted: lifecycle === "COMPLETED",
      }),
      false,
    );
  });

  it("allows print after YC-THU confirmed even if gold is not delivered", () => {
    assert.equal(
      canPrintSalesInvoice({
        employeeFundEnabled: true,
        cashFundConfirmed: true,
        invoiceCompleted: false,
      }),
      true,
    );
  });

  it("allows print when invoice is completed", () => {
    assert.equal(
      canPrintSalesInvoice({
        employeeFundEnabled: true,
        cashFundConfirmed: false,
        invoiceCompleted: true,
      }),
      true,
    );
  });

  it("keeps the old deposit rule when Flag is off", () => {
    assert.equal(
      canPrintSalesInvoice({
        employeeFundEnabled: false,
        depositWorkflowStatus: "PENDING",
        fulfillmentStatus: "UNFULFILLED",
      }),
      false,
    );
    assert.equal(
      canPrintSalesInvoice({
        employeeFundEnabled: false,
        depositWorkflowStatus: "COMPLETED",
      }),
      true,
    );
  });
});

describe("fulfillmentLabel sale gold delivery", () => {
  it("shows Chưa giao when immediate sale is still unfulfilled", () => {
    assert.equal(fulfillmentLabel("SALE", "UNFULFILLED"), "Chưa giao");
  });

  it("shows Đã giao after gold delivery", () => {
    assert.equal(fulfillmentLabel("SALE", "DELIVERED"), "Đã giao");
  });

  it("keeps preorder labels unchanged", () => {
    assert.equal(fulfillmentLabel("PREORDER", "UNFULFILLED"), "Chưa trả hàng");
    assert.equal(fulfillmentLabel("DEPOSIT", "FULFILLED"), "Đã trả hàng");
  });
});

describe("invoicePrintNeedsGoldFundWarning", () => {
  it("warns when a paid immediate sale is not delivered", () => {
    assert.equal(
      invoicePrintNeedsGoldFundWarning({
        allowSalesInvoicePrint: true,
        voided: false,
        transactionType: "SALE",
        fulfillmentStatus: "UNFULFILLED",
        remainingDong: 0,
        paymentStatus: "PAID",
        employeeFundEnabled: true,
      }),
      true,
    );
    assert.equal(
      invoiceGoldFundPrintWarning("HD006964"),
      "Yêu cầu quỹ vàng xác nhận trả vàng với hóa đơn HD006964",
    );
  });

  it("does not warn after payment and gold delivery", () => {
    assert.equal(
      invoicePrintNeedsGoldFundWarning({
        allowSalesInvoicePrint: true,
        voided: false,
        transactionType: "SALE",
        fulfillmentStatus: "DELIVERED",
        remainingDong: 0,
        paymentStatus: "PAID",
        employeeFundEnabled: true,
      }),
      false,
    );
  });

  it("does not warn when print is not allowed yet", () => {
    assert.equal(
      invoicePrintNeedsGoldFundWarning({
        allowSalesInvoicePrint: false,
        voided: false,
        transactionType: "SALE",
        fulfillmentStatus: "UNFULFILLED",
        remainingDong: 0,
        paymentStatus: "PAID",
        employeeFundEnabled: true,
      }),
      false,
    );
  });
});
