import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  canPrintBuyInvoiceFromFlow,
  canPrintCommitmentFromFlow,
} from "./workflowLabels.ts";

describe("buy print gates", () => {
  it("hides commitment and purchase invoice while waiting for Form02 confirm", () => {
    assert.equal(canPrintCommitmentFromFlow("INVOICE_ISSUED", false), false);
    assert.equal(
      canPrintBuyInvoiceFromFlow({ status: "PROCESSING", workflowStatus: "INVOICE_ISSUED" }),
      false,
    );
  });

  it("keeps commitment print on melt steps before the invoice", () => {
    assert.equal(canPrintCommitmentFromFlow("MELT_COMMITTED", false), true);
    assert.equal(canPrintCommitmentFromFlow("AWAITING_CONFIRM", false), true);
    assert.equal(canPrintCommitmentFromFlow("MELT_COMMITTED", true), false);
  });

  it("allows invoice print only after Form02 confirm", () => {
    assert.equal(
      canPrintBuyInvoiceFromFlow({ status: "PROCESSING", workflowStatus: "FORM02_READY" }),
      true,
    );
    assert.equal(
      canPrintBuyInvoiceFromFlow({ status: "COMPLETED", workflowStatus: "COMPLETED" }),
      true,
    );
    assert.equal(canPrintCommitmentFromFlow("COMPLETED", false), true);
  });
});
