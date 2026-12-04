"use client";

import type { ReactNode } from "react";
import { DongInput } from "@/shared/ui/DongInput";
import { formatDong } from "@/shared/lib/money";

export type ReceivePayMode = "FULL" | "PARTIAL" | "UNPAID";

const FIELD =
  "mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)]";

export type ReceivePaymentFooterProps = {
  payMode: ReceivePayMode;
  onPayModeChange: (mode: ReceivePayMode) => void;
  totalDong: number;
  /** Tiền mặt đã trả (VND integer). */
  paidCashDong: number;
  paidTransferDong: number;
  onPaidCashChange: (dong: number) => void;
  onPaidTransferChange: (dong: number) => void;
  reason: string;
  onReasonChange: (value: string) => void;
  reasonName?: string;
  cashBalanceDong?: number | null;
  bankBalanceDong?: number | null;
  cashAccountCode?: string;
  bankAccountCode?: string;
  fundWarningAck: boolean;
  onFundWarningAckChange: (ack: boolean) => void;
  pending?: boolean;
  submitLabel?: string;
  /** When true, render submit button inside footer. */
  showSubmit?: boolean;
  /** Extra fields below reason (e.g. expected date). */
  children?: ReactNode;
};

export function effectivePaidDong(
  payMode: ReceivePayMode,
  totalDong: number,
  paidCashDong: number,
  paidTransferDong: number,
): number {
  if (payMode === "UNPAID") return 0;
  if (payMode === "FULL") return Math.max(0, Math.trunc(totalDong));
  return Math.max(0, Math.trunc(paidCashDong) + Math.trunc(paidTransferDong));
}

export function splitForFullPay(
  totalDong: number,
  preferCashFirst = true,
): { cash: number; transfer: number } {
  const total = Math.max(0, Math.trunc(totalDong));
  if (preferCashFirst) return { cash: total, transfer: 0 };
  return { cash: 0, transfer: total };
}

export function ReceivePaymentFooter({
  payMode,
  onPayModeChange,
  totalDong,
  paidCashDong,
  paidTransferDong,
  onPaidCashChange,
  onPaidTransferChange,
  reason,
  onReasonChange,
  reasonName = "reason",
  cashBalanceDong = null,
  bankBalanceDong = null,
  cashAccountCode = "CASH-001",
  bankAccountCode = "BANK-001",
  fundWarningAck,
  onFundWarningAckChange,
  pending = false,
  submitLabel = "Xác nhận nhận hàng",
  showSubmit = true,
  children,
}: ReceivePaymentFooterProps) {
  const showAmountFields = payMode === "FULL" || payMode === "PARTIAL";
  const overCash =
    showAmountFields &&
    cashBalanceDong != null &&
    Math.trunc(paidCashDong) > Math.trunc(cashBalanceDong);
  const overBank =
    showAmountFields &&
    bankBalanceDong != null &&
    Math.trunc(paidTransferDong) > Math.trunc(bankBalanceDong);
  const fundWarning = overCash || overBank;

  function setMode(next: ReceivePayMode) {
    onPayModeChange(next);
    onFundWarningAckChange(false);
    if (next === "UNPAID") {
      onPaidCashChange(0);
      onPaidTransferChange(0);
    } else if (next === "FULL") {
      const split = splitForFullPay(totalDong, true);
      onPaidCashChange(split.cash);
      onPaidTransferChange(split.transfer);
    }
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <fieldset className="sm:col-span-2">
        <legend className="text-sm">Thanh toán phiếu nhập</legend>
        <div className="mt-1 grid grid-cols-3 gap-1.5">
          {(
            [
              { value: "FULL" as const, label: "Đủ" },
              { value: "PARTIAL" as const, label: "Một phần" },
              { value: "UNPAID" as const, label: "Chưa TT" },
            ] as const
          ).map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setMode(option.value)}
              className={`h-9 rounded-lg text-[12px] font-semibold ${
                payMode === option.value
                  ? "bg-[var(--tlkv-red)] text-white"
                  : "border border-[var(--tlkv-line)]"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </fieldset>

      {showAmountFields ? (
        <>
          <label className="text-sm">
            Tiền mặt (VND)
            <DongInput
              value={paidCashDong > 0 ? String(paidCashDong) : ""}
              onValueChange={(digits) => {
                onPaidCashChange(digits === "" ? 0 : Math.trunc(Number(digits)) || 0);
                onFundWarningAckChange(false);
              }}
              className={FIELD}
            />
          </label>
          <label className="text-sm">
            Chuyển khoản (VND)
            <DongInput
              value={paidTransferDong > 0 ? String(paidTransferDong) : ""}
              onValueChange={(digits) => {
                onPaidTransferChange(digits === "" ? 0 : Math.trunc(Number(digits)) || 0);
                onFundWarningAckChange(false);
              }}
              className={FIELD}
            />
          </label>
        </>
      ) : null}

      {fundWarning ? (
        <div className="sm:col-span-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[12px] text-amber-950">
          <p className="font-semibold">Cảnh báo vượt quỹ cửa hàng (Dòng tiền)</p>
          {overCash ? (
            <p>
              Tiền mặt ({cashAccountCode}): cần {formatDong(paidCashDong)}, đang có{" "}
              {formatDong(cashBalanceDong ?? 0)}.
            </p>
          ) : null}
          {overBank ? (
            <p>
              Chuyển khoản ({bankAccountCode}): cần {formatDong(paidTransferDong)}, đang có{" "}
              {formatDong(bankBalanceDong ?? 0)}.
            </p>
          ) : null}
          <label className="mt-2 flex items-center gap-2">
            <input
              type="checkbox"
              checked={fundWarningAck}
              onChange={(e) => onFundWarningAckChange(e.target.checked)}
            />
            Tôi đã hiểu và muốn tiếp tục dù vượt quỹ
          </label>
        </div>
      ) : null}

      <label className="text-sm sm:col-span-2">
        Lý do
        <input
          name={reasonName}
          value={reason}
          onChange={(e) => onReasonChange(e.target.value)}
          className={FIELD}
        />
      </label>

      {children}

      {showSubmit ? (
        <button
          type="submit"
          disabled={pending || (fundWarning && !fundWarningAck)}
          className="h-10 rounded-lg bg-[var(--tlkv-green)] px-4 text-sm font-semibold text-white disabled:opacity-40 sm:col-span-2"
        >
          {pending ? "Đang ghi..." : submitLabel}
        </button>
      ) : null}
    </div>
  );
}
