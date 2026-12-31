import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  canPrintBuyInvoiceFromFlow,
  canPrintCommitmentFromFlow,
} from "./workflowLabels.ts";

describe("buy print gates", () => {
  it("keeps commitment and purchase invoice print while waiting for Form02 confirm", () => {
    assert.equal(canPrintCommitmentFromFlow("INVOICE_ISSUED", false), true);
    assert.equal(canPrintCommitmentFromFlow("INVOICE_ISSUED", true), false);
    assert.equal(
      canPrintBuyInvoiceFromFlow({ status: "PROCESSING", workflowStatus: "INVOICE_ISSUED" }),
      true,
    );
  });

  it("keeps commitment print on melt steps before the invoice", () => {
    assert.equal(canPrintCommitmentFromFlow("MELT_COMMITTED", false), true);
    assert.equal(canPrintCommitmentFromFlow("AWAITING_CONFIRM", false), true);
    assert.equal(canPrintCommitmentFromFlow("MELT_COMMITTED", true), false);
  });

  it("allows invoice print after Form02 confirm and when completed", () => {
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
