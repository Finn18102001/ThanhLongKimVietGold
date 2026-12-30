"use client";

import { Warning } from "@phosphor-icons/react";
import { formatDong, formatDongInWords } from "@/shared/lib/money";
import { formatPhoneDisplay } from "@/modules/customer/labels";
import { Modal } from "@/shared/ui/Modal";
import type { CustomerRecord } from "@/modules/customer/types";
import {
  cartLineGoldUnitDong,
  cartLineTotalDong,
  chargesTotalDong,
  laborFinalDong,
  type PosChargeDraft,
} from "../money";
import type { CartLine } from "../types";
import { ProductThumb } from "./CatalogCard";

const PAYMENT_LABEL: Record<string, string> = {
  CASH: "Tiền mặt",
  TRANSFER: "Chuyển khoản",
  CARD: "Thẻ",
  MIXED: "Tiền mặt + Chuyển khoản",
};

export function PosCheckoutDialog({
  customer,
  lines,
  charges,
  displayTotal,
  paymentMethod,
  note,
  paidDong,
  remainingDong,
  dueDate,
  pending,
  isPreorder,
  isDeposit = false,
  operatorName,
  pickupDueAt,
  employeeFundEnabled = false,
  goldConfirmMode = false,
  fundAwaitingLabel = null,
  invoiceNo = null,
  appliedVouchers = [],
  onClose,
  onConfirm,
  onPrintFundSlip,
  canReprintFundSlip = false,
  onReprintFundSlip,
  canCancelFundRequest = false,
  onCancelFundRequest,
  onChangeCustomer,
}: {
  customer: CustomerRecord;
  lines: CartLine[];
  charges: PosChargeDraft[];
  displayTotal: number;
  paymentMethod: "CASH" | "TRANSFER" | "CARD" | "MIXED";
  note: string;
  paidDong: number;
  remainingDong: number;
  dueDate: string | null;
  pending: boolean;
  isPreorder: boolean;
  isDeposit?: boolean;
  operatorName: string | null;
  pickupDueAt: string | null;
  employeeFundEnabled?: boolean;
  goldConfirmMode?: boolean;
  fundAwaitingLabel?: string | null;
  invoiceNo?: string | null;
  appliedVouchers?: Array<{ code: string; name: string; amountDong: number }>;
  onClose: () => void;
  onConfirm: () => void;
  onPrintFundSlip?: () => void;
  canReprintFundSlip?: boolean;
  onReprintFundSlip?: () => void;
  canCancelFundRequest?: boolean;
  onCancelFundRequest?: () => void;
  onChangeCustomer: () => void;
}) {
  const extraDong = chargesTotalDong(charges);
  const voucherDiscountDong = appliedVouchers.reduce((sum, row) => sum + row.amountDong, 0);
  const merch = displayTotal - extraDong + voucherDiscountDong;
  const walkInBlocked = customer.isWalkIn;
  const fundGateNew = employeeFundEnabled && !goldConfirmMode && !isDeposit && !isPreorder;
  const f9Disabled =
    pending ||
    walkInBlocked ||
    fundGateNew ||
    (goldConfirmMode && Boolean(fundAwaitingLabel));

  return (
    <Modal
      title={
        goldConfirmMode
          ? "Xác nhận trả vàng"
          : isDeposit
            ? "Xác nhận đặt cọc"
            : isPreorder
              ? "Xác nhận đặt hàng"
              : "Xác nhận đơn hàng"
      }
      wide
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium"
          >
            Quay lại
          </button>
          {fundGateNew && onPrintFundSlip ? (
            <button
              type="button"
              disabled={pending || walkInBlocked}
              onClick={onPrintFundSlip}
              className="h-10 rounded-lg border border-[var(--tlkv-line)] bg-white px-4 text-[13px] font-semibold disabled:opacity-40"
            >
              {pending ? "Đang phát hành..." : "In phiếu"}
            </button>
          ) : null}
          {canReprintFundSlip && onReprintFundSlip ? (
            <button
              type="button"
              disabled={pending}
              onClick={onReprintFundSlip}
              className="h-10 rounded-lg border border-[var(--tlkv-line)] bg-white px-4 text-[13px] font-semibold disabled:opacity-40"
            >
              In lại phiếu
            </button>
          ) : null}
          {canCancelFundRequest && onCancelFundRequest ? (
            <button
              type="button"
              disabled={pending}
              onClick={onCancelFundRequest}
              className="h-10 rounded-lg border border-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-[var(--tlkv-red)] disabled:opacity-40"
            >
              Hủy yêu cầu
            </button>
          ) : null}
          <button
            type="button"
            disabled={f9Disabled}
            onClick={onConfirm}
            className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white disabled:opacity-40"
          >
            {/* START - ECO0692_ANHNT - P26 - 28/12/2026 */}
            {pending
              ? goldConfirmMode
                ? "Đang xác nhận..."
                : "Đang chốt..."
              : goldConfirmMode
                ? "Xác nhận trả vàng"
                : isDeposit
                  ? "Xác nhận đặt cọc F9"
                  : isPreorder
                    ? "Đặt hàng F9"
                    : "Xác nhận & thanh toán F9"}
            {/* END - ECO0692_ANHNT - P26 - 28/12/2026 */}
          </button>
        </>
      }
    >
      <div className="mb-4 flex items-start gap-2 rounded-lg bg-[var(--tlkv-amber-soft)] px-3 py-2.5 text-[13px] text-[var(--tlkv-amber)]">
        <Warning size={18} className="mt-0.5 shrink-0" />
        <p>
          {goldConfirmMode
            ? fundAwaitingLabel
              ? fundAwaitingLabel
              : "Quỹ tiền đã xác nhận thu. Bấm F9 để xác nhận trả vàng / trừ kho."
            : isDeposit
              ? "Thanh toán một phần / đặt cọc. Hóa đơn lưu trạng thái thanh toán một phần. Không xuất kho tại lúc tạo đơn. Tiếp theo là thỏa thuận đặt cọc."
              : isPreorder
                ? "Đơn đặt hàng. Kho chưa trừ. Hàng trừ khi giao. Kiểm tra khách, giá điều chỉnh và ngày hẹn trả hàng trước khi chốt."
                : "Kiểm tra khách hàng, giá giao dịch và số lượng trước khi chốt. Kho chưa trừ ngay. Hệ thống sẽ kiểm tra tồn, giá và quyền, rồi phát hành hóa đơn và trừ kho trong một bước."}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_240px]">
        <div>
          <div className="flex items-start justify-between gap-3 rounded-[12px] border border-[var(--tlkv-line)] p-3">
            <div>
              <p className="text-[12px] font-semibold text-[var(--tlkv-muted)]">Thông tin khách hàng</p>
              <p className="mt-1 text-[14px] font-semibold">{customer.name}</p>
              <p className="text-[13px] text-[var(--tlkv-muted)]">
                {customer.customerNo}
                {formatPhoneDisplay(customer.phone)
                  ? ` · ${formatPhoneDisplay(customer.phone)}`
                  : ""}
              </p>
              {customer.address ? (
                <p className="mt-1 text-[12px] text-[var(--tlkv-muted)]">{customer.address}</p>
              ) : null}
              {invoiceNo ? (
                <p className="mt-1 text-[12px] font-semibold">HĐ {invoiceNo}</p>
              ) : null}
              {walkInBlocked ? (
                <p className="mt-2 text-[12px] font-medium text-[var(--tlkv-red)]">
                  Vui lòng chọn khách hàng trước khi xác nhận hóa đơn.
                </p>
              ) : null}
            </div>
            {!goldConfirmMode ? (
              <button
                type="button"
                onClick={onChangeCustomer}
                className="h-8 shrink-0 rounded-lg border border-[var(--tlkv-line)] px-2.5 text-[12px] font-medium hover:bg-[var(--tlkv-bg)]"
              >
                Thay đổi
              </button>
            ) : null}
          </div>

          <table className="mt-3 w-full text-left text-[13px]">
            <thead className="text-[11px] text-[var(--tlkv-muted)]">
              <tr className="border-b border-[var(--tlkv-line)]">
                <th className="py-2 font-medium">Sản phẩm</th>
                <th className="py-2 font-medium">SL</th>
                <th className="py-2 text-right font-medium">Thành tiền</th>
              </tr>
            </thead>
            <tbody>
              {lines.length === 0 && goldConfirmMode ? (
                <tr>
                  <td colSpan={3} className="py-4 text-[13px] text-[var(--tlkv-muted)]">
                    Đơn chờ trả vàng · tổng {formatDong(displayTotal)}
                  </td>
                </tr>
              ) : null}
              {lines.map((line) => (
                <tr key={line.skuId} className="border-b border-[var(--tlkv-line)] last:border-b-0">
                  <td className="py-2.5">
                    <div className="flex items-center gap-2">
                      <span className="relative h-9 w-9 overflow-hidden rounded-md">
                        <ProductThumb name={line.name} imageUrl={line.imageUrl} />
                      </span>
                      <span>
                        <span className="block font-medium">{line.name}</span>
                        <span className="text-[12px] text-[var(--tlkv-muted)]">
                          {line.sku}
                          {line.stock <= 0 ? " · Đặt hàng" : ""}
                        </span>
                        <span className="block text-[12px] text-[var(--tlkv-muted)]">
                          Vàng {formatDong(cartLineGoldUnitDong(line))}
                          {line.stonePriceDong > 0 || line.stoneWeightChi > 0
                            ? ` · Đá ${line.stoneQuantity > 0 ? `${line.stoneQuantity} viên × ${formatDong(line.stoneUnitPriceDong)} = ` : ""}${formatDong(line.stonePriceDong)}`
                            : ""}
                          {laborFinalDong(line) !== 0 ? ` · Công ${formatDong(laborFinalDong(line))}` : ""}
                          {" / chiếc"}
                        </span>
                      </span>
                    </div>
                  </td>
                  <td className="py-2.5">{line.quantity}</td>
                  <td className="py-2.5 text-right font-medium">{formatDong(cartLineTotalDong(line))}</td>
                </tr>
              ))}
              {charges
                .filter((row) => row.name.trim() && row.amountDong > 0)
                .map((row) => (
                  <tr key={row.clientKey} className="border-b border-[var(--tlkv-line)] last:border-b-0">
                    <td className="py-2.5 font-medium">{row.name}</td>
                    <td className="py-2.5">1</td>
                    <td className="py-2.5 text-right font-medium">{formatDong(row.amountDong)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>

        <aside className="rounded-[12px] bg-[var(--tlkv-bg)] p-3">
          <p className="text-[12px] font-semibold text-[var(--tlkv-muted)]">Thanh toán</p>
          <p className="mt-1 text-[13px] font-medium">{PAYMENT_LABEL[paymentMethod]}</p>
          {operatorName ? (
            <p className="mt-1 text-[12px] text-[var(--tlkv-muted)]">NV quầy: {operatorName}</p>
          ) : null}
          {note ? <p className="mt-2 text-[12px] text-[var(--tlkv-muted)]">Ghi chú: {note}</p> : null}
          <div className="mt-3 space-y-1 text-[13px]">
            <div className="flex justify-between">
              <span>Tiền hàng</span>
              <span>{formatDong(merch)}</span>
            </div>
            <div className="flex justify-between">
              <span>Khoản thu thêm</span>
              <span>{formatDong(extraDong)}</span>
            </div>
            {appliedVouchers.map((row) => (
              <div key={row.code} className="flex justify-between gap-2">
                <span className="min-w-0 truncate" title={row.name}>
                  Voucher <span className="font-mono font-semibold">{row.code}</span>
                </span>
                <span className="shrink-0 font-medium text-green-700">-{formatDong(row.amountDong)}</span>
              </div>
            ))}
            <div className="flex justify-between">
              <span>Đã thu</span>
              <span className="font-medium">{formatDong(paidDong)}</span>
            </div>
            <div className="flex justify-between">
              <span>Còn lại</span>
              <span className="font-semibold text-[var(--tlkv-red)]">
                {formatDong(remainingDong)}
              </span>
            </div>
            {remainingDong > 0 ? (
              <div className="flex justify-between">
                <span>Hẹn trả tiền</span>
                <span className="font-medium">
                  {dueDate
                    ? new Date(`${dueDate}T00:00:00`).toLocaleDateString("vi-VN")
                    : "-"}
                </span>
              </div>
            ) : null}
            {isPreorder || pickupDueAt ? (
              <div className="flex justify-between">
                <span>Hẹn trả hàng</span>
                <span className="font-medium">
                  {pickupDueAt ? new Date(pickupDueAt).toLocaleString("vi-VN") : "-"}
                </span>
              </div>
            ) : null}
          </div>
          <p className="mt-3 text-[12px] text-[var(--tlkv-muted)]">Tổng cộng</p>
          <p className="text-[20px] font-bold text-[var(--tlkv-red)]">{formatDong(displayTotal)}</p>
          <p className="mt-1 text-[11px] text-[var(--tlkv-muted)]">{formatDongInWords(displayTotal)}</p>
        </aside>
      </div>
    </Modal>
  );
}
