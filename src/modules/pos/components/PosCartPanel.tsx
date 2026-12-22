"use client";

import type { ReactNode } from "react";
import { Minus, Plus, Trash, Warning } from "@phosphor-icons/react";
import { formatDong, formatDongDigits, formatDongInWords } from "@/shared/lib/money";
import { PERSONAL_TRANSFER_NOTES } from "@/shared/lib/transfer-personal-accounts";
import { CartQtyStepper } from "@/shared/ui/CartQtyStepper";
import { DongInput, DongNumberInput } from "@/shared/ui/DongInput";
import { customerInitials, formatPhoneDisplay } from "@/modules/customer/labels";
import { CustomerTierBadges } from "@/modules/customer/components/CustomerTierBadges"; // Cursor - p19-customer-tier - 22/12/2026
import type { CustomerRecord } from "@/modules/customer/types";
import {
  cartLineGoldUnitDong,
  cartLineTotalDong,
  chargesTotalDong,
  isPricePerChiOutOfAllowedRange,
  laborFinalDong,
  PRICE_ADJ_LIMIT_PER_CHI,
  PRICE_OUT_OF_RANGE_INLINE,
  PRICE_UNIT_STEP_DONG,
  pricePerChiBoundsDong,
  pricePerChiToAdjustment,
  referencePricePerChiDong,
  transactionPricePerChiDong,
  type PosChargeDraft,
} from "../money";
import type { CartLine, PosOperatorOption } from "../types";
import { ProductThumb } from "./CatalogCard";

export type PosPayMode = "FULL" | "PARTIAL" | "UNPAID";

export function PosCartPanel({
  customer,
  lines,
  merchandiseTotal,
  charges,
  displayTotal,
  note,
  useCash,
  useTransfer,
  cashDong,
  transferDong,
  transferAccountKind,
  transferAccountNote,
  payMode,
  paidDong,
  dueDate,
  pending,
  isPreorder,
  isShared,
  operators,
  operatorStaffId,
  pickupDueAt,
  onOpenCustomer,
  onClear,
  onNoteChange,
  onUseCashChange,
  onUseTransferChange,
  onCashDongChange,
  onTransferDongChange,
  onTransferAccountKindChange,
  onTransferAccountNoteChange,
  onPayModeChange,
  onPaidDongChange,
  onDueDateChange,
  onQty,
  onAdj,
  onStoneQuantity,
  onStoneUnitPrice,
  onLaborAdj,
  onRemove,
  onChargesChange,
  onOperatorChange,
  onPickupDueAtChange,
  onCheckout,
  onCancel,
  onAddMore,
  onSave,
  saving,
  heldHoldNo,
  employeeFundEnabled = false,
  voucherSlot = null,
  voucherDiscountDong = 0,
}: {
  customer: CustomerRecord | null;
  lines: CartLine[];
  merchandiseTotal: number;
  charges: PosChargeDraft[];
  displayTotal: number;
  note: string;
  useCash: boolean;
  useTransfer: boolean;
  cashDong: number;
  transferDong: number;
  transferAccountKind: "" | "COMPANY" | "PERSONAL";
  transferAccountNote: string;
  payMode: PosPayMode;
  paidDong: number;
  dueDate: string;
  pending: boolean;
  isPreorder: boolean;
  isShared: boolean;
  operators: PosOperatorOption[];
  operatorStaffId: string;
  pickupDueAt: string;
  saving?: boolean;
  heldHoldNo?: string | null;
  /** P10 §5.3: Flag ON — ẩn hình thức TT + trạng thái thu (QT chọn lúc confirm YC). */
  employeeFundEnabled?: boolean;
  voucherSlot?: ReactNode;
  voucherDiscountDong?: number;
  onOpenCustomer: () => void;
  onClear: () => void;
  onNoteChange: (value: string) => void;
  onUseCashChange: (value: boolean) => void;
  onUseTransferChange: (value: boolean) => void;
  onCashDongChange: (value: number) => void;
  onTransferDongChange: (value: number) => void;
  onTransferAccountKindChange: (value: "" | "COMPANY" | "PERSONAL") => void;
  onTransferAccountNoteChange: (value: string) => void;
  onPayModeChange: (value: PosPayMode) => void;
  onPaidDongChange: (value: number) => void;
  onDueDateChange: (value: string) => void;
  onQty: (skuId: string, quantity: number) => void;
  onAdj: (skuId: string, adjustmentPerChi: number) => void;
  onStoneQuantity: (skuId: string, stoneQuantity: number) => void;
  onStoneUnitPrice: (skuId: string, stoneUnitPriceDong: number) => void;
  onLaborAdj: (skuId: string, laborAdjustDong: number) => void;
  onRemove: (skuId: string) => void;
  onChargesChange: (charges: PosChargeDraft[]) => void;
  onOperatorChange: (staffId: string) => void;
  onPickupDueAtChange: (value: string) => void;
  onCheckout: () => void;
  onCancel: () => void;
  onAddMore: () => void;
  onSave: () => void;
}) {
  const extraDong = chargesTotalDong(charges);
  const effectivePaid =
    payMode === "FULL" ? displayTotal : payMode === "UNPAID" ? 0 : Math.max(0, paidDong);
  const remainingDong = Math.max(0, displayTotal - effectivePaid);

  function addCharge() {
    onChargesChange([
      ...charges,
      {
        clientKey: crypto.randomUUID(),
        name: "",
        amountDong: 0,
        reason: "",
      },
    ]);
  }

  function patchCharge(key: string, patch: Partial<PosChargeDraft>) {
    onChargesChange(charges.map((row) => (row.clientKey === key ? { ...row, ...patch } : row)));
  }

  return (
    <aside className="flex w-full min-h-0 flex-col self-start overflow-hidden rounded-[12px] border border-[var(--tlkv-red)]/25 bg-[var(--tlkv-red-soft)]/35 shadow-[var(--tlkv-shadow)] ring-1 ring-[var(--tlkv-red)]/10 xl:sticky xl:top-4">
      <div className="flex items-center justify-between border-b border-[var(--tlkv-red)]/20 bg-[var(--tlkv-red-soft)]/60 px-4 py-3">
        <div>
          <h2 className="text-[15px] font-semibold text-[var(--tlkv-red)]">
            Đơn hàng ({lines.length})
          </h2>
          <div className="mt-1 flex flex-wrap gap-1">
            <span className="inline-flex rounded-full bg-[var(--tlkv-amber-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--tlkv-amber)]">
              Nháp, chưa trừ kho
            </span>
            {isPreorder ? (
              <span className="inline-flex rounded-full bg-[var(--tlkv-blue-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--tlkv-blue)]">
                Đặt hàng
              </span>
            ) : null}
            {heldHoldNo ? (
              <span className="inline-flex rounded-full bg-[var(--tlkv-red-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--tlkv-red)]">
                {heldHoldNo}
              </span>
            ) : null}
          </div>
        </div>
        <button
          type="button"
          onClick={onClear}
          disabled={lines.length === 0}
          className="text-[12px] font-medium text-[var(--tlkv-red)] disabled:opacity-40"
        >
          Xóa tất cả
        </button>
      </div>

      <div className="flex items-center gap-3 border-b border-[var(--tlkv-line)] px-4 py-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--tlkv-red-soft)] text-[12px] font-bold text-[var(--tlkv-red)]">
          {customer ? customerInitials(customer.name) : "?"}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold">
            {customer ? customer.name : "Chưa chọn khách hàng"}
          </p>
          <p className="text-[12px] text-[var(--tlkv-muted)]">
            {customer
              ? formatPhoneDisplay(customer.phone) || customer.customerNo
              : "Bắt buộc chọn khách trước khi xác nhận"}
          </p>
          {/* START - Cursor - p19-customer-tier - 22/12/2026 */}
          {customer?.tier ? (
            <div className="mt-1">
              <CustomerTierBadges tier={customer.tier} compact />
            </div>
          ) : null}
          {/* END - Cursor - p19-customer-tier - 22/12/2026 */}
        </div>
        <button
          type="button"
          onClick={onOpenCustomer}
          className="h-9 shrink-0 rounded-lg border border-[var(--tlkv-line)] px-3 text-[12px] font-semibold hover:bg-[var(--tlkv-bg)]"
        >
          {customer ? "Đổi khách" : "Chọn khách"}
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {lines.length === 0 ? (
          <p className="px-4 py-6 text-[13px] text-[var(--tlkv-muted)]">
            Chưa chọn sản phẩm. Thêm từ lưới bên trái. Kho chưa trừ. Hết hàng vẫn thêm được để đặt hàng.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--tlkv-line)]">
            {lines.map((line) => {
              const lineTotal = cartLineTotalDong(line);
              const laborFinal = laborFinalDong(line);
              const hasStone =
                line.stoneWeightChi > 0 ||
                line.stonePriceDefaultDong > 0 ||
                line.stoneQuantity > 0 ||
                line.stoneUnitPriceDong > 0;
              const out = line.stock <= 0;
              const boardPerChi = referencePricePerChiDong(
                line.referenceUnitPriceDong,
                line.weightChi,
              );
              const gdPerChi = transactionPricePerChiDong(
                line.referenceUnitPriceDong,
                line.priceAdjustmentPerChi,
                line.weightChi,
              );
              const priceOut = isPricePerChiOutOfAllowedRange(
                gdPerChi,
                line.referenceUnitPriceDong,
                line.weightChi,
              );
              const bounds = pricePerChiBoundsDong(
                line.referenceUnitPriceDong,
                line.weightChi,
              );
              return (
                <li key={line.skuId} className="px-3 py-2.5">
                  <div className="flex gap-2">
                    <span className="relative h-10 w-10 shrink-0 overflow-hidden rounded-md">
                      <ProductThumb name={line.name} imageUrl={line.imageUrl} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-[12px] font-medium">{line.name}</p>
                          <p className="text-[12.1px] text-[var(--tlkv-muted)]">
                            {line.sku}
                            {out
                              ? " · Hết hàng, đặt hàng"
                              : line.fundStockLabel
                                ? ` · ${line.fundStockLabel}`
                                : ` · Tồn ${line.stock}`}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label="Xóa dòng"
                          onClick={() => onRemove(line.skuId)}
                          className="text-[var(--tlkv-muted)] hover:text-[var(--tlkv-red)]"
                        >
                          <Trash size={14} />
                        </button>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <CartQtyStepper
                          value={line.quantity}
                          onCommit={(next) => onQty(line.skuId, next)}
                        />
                        <p className="text-[12px] font-semibold">{formatDong(lineTotal)}</p>
                      </div>
                      <label className="mt-1.5 block text-[12.1px] text-[var(--tlkv-muted)]">
                        Giá GD / SP (±{formatDongDigits(PRICE_ADJ_LIMIT_PER_CHI)}đ/chỉ)
                        <div className="mt-0.5 flex items-center gap-0.5">
                          <button
                            type="button"
                            aria-label="Giảm giá / chỉ"
                            onClick={() =>
                              onAdj(
                                line.skuId,
                                pricePerChiToAdjustment(
                                  gdPerChi - PRICE_UNIT_STEP_DONG,
                                  line.referenceUnitPriceDong,
                                  line.weightChi,
                                ),
                              )
                            }
                            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--tlkv-line)]"
                          >
                            <Minus size={11} />
                          </button>
                          <DongNumberInput
                            emptyAsNull={false}
                            value={gdPerChi}
                            onValueChange={(raw) => {
                              onAdj(
                                line.skuId,
                                pricePerChiToAdjustment(
                                  raw ?? 0,
                                  line.referenceUnitPriceDong,
                                  line.weightChi,
                                  { clamp: false },
                                ),
                              );
                            }}
                            className={`h-7 min-w-0 flex-1 rounded-md border px-2 text-[12px] outline-none focus:border-[var(--tlkv-red)] ${
                              priceOut
                                ? "border-[var(--tlkv-red)] text-[var(--tlkv-red)]"
                                : "border-[var(--tlkv-line)] text-[var(--tlkv-text)]"
                            }`}
                          />
                          <button
                            type="button"
                            aria-label="Tăng giá / chỉ"
                            onClick={() =>
                              onAdj(
                                line.skuId,
                                pricePerChiToAdjustment(
                                  gdPerChi + PRICE_UNIT_STEP_DONG,
                                  line.referenceUnitPriceDong,
                                  line.weightChi,
                                ),
                              )
                            }
                            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--tlkv-line)]"
                          >
                            <Plus size={11} />
                          </button>
                        </div>
                      </label>
                      <p className="mt-0.5 text-[12.1px] text-[var(--tlkv-muted)]">
                        Bảng {formatDong(boardPerChi)}/chỉ · Cho phép{" "}
                        {formatDong(bounds.min)}–{formatDong(bounds.max)}/chỉ
                      </p>
                      {priceOut ? (
                        <p className="mt-0.5 flex items-start gap-1 text-[11px] font-medium text-[var(--tlkv-red)]">
                          <Warning size={12} className="mt-0.5 shrink-0" />
                          <span>{PRICE_OUT_OF_RANGE_INLINE}</span>
                        </p>
                      ) : null}
                      <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                        {hasStone ? (
                          <>
                            <label className="block text-[12.1px] text-[var(--tlkv-muted)]">
                              Số lượng đá (viên)
                              <input
                                type="number"
                                inputMode="numeric"
                                min={0}
                                step={1}
                                value={line.stoneQuantity}
                                onChange={(event) => onStoneQuantity(line.skuId, Number(event.target.value) || 0)}
                                className="mt-0.5 h-7 w-full rounded-md border border-[var(--tlkv-line)] px-2 text-[12px] text-[var(--tlkv-text)] outline-none focus:border-[var(--tlkv-red)]"
                              />
                            </label>
                            <label className="block text-[12.1px] text-[var(--tlkv-muted)]">
                              Đơn giá đá / viên
                              <DongNumberInput
                                emptyAsNull={false}
                                value={line.stoneUnitPriceDong}
                                onValueChange={(raw) => onStoneUnitPrice(line.skuId, raw ?? 0)}
                                className="mt-0.5 h-7 w-full rounded-md border border-[var(--tlkv-line)] px-2 text-[12px] text-[var(--tlkv-text)] outline-none focus:border-[var(--tlkv-red)]"
                              />
                            </label>
                            <p className="col-span-2 text-[12.1px] text-[var(--tlkv-muted)]">
                              Thành tiền đá / chiếc:{" "}
                              <span className="font-semibold tabular-nums text-[var(--tlkv-text)]">
                                {formatDong(line.stonePriceDong)}
                              </span>
                              {line.stoneLegacyAmount ? " (tiền đá nhập tay trước đây)" : " (đơn giá × số lượng)"}
                            </p>
                          </>
                        ) : null}
                        <label className="block text-[12.1px] text-[var(--tlkv-muted)]">
                          Tiền công / chiếc
                          <DongNumberInput
                            emptyAsNull={false}
                            value={laborFinal}
                            onValueChange={(raw) =>
                              onLaborAdj(line.skuId, (raw ?? 0) - line.laborFeeDong)
                            }
                            className={`mt-0.5 h-7 w-full rounded-md border px-2 text-[12px] outline-none focus:border-[var(--tlkv-red)] ${
                              line.laborAdjustDong !== 0
                                ? "border-[var(--tlkv-amber)] text-[var(--tlkv-text)]"
                                : "border-[var(--tlkv-line)] text-[var(--tlkv-text)]"
                            }`}
                          />
                        </label>
                      </div>
                      <p className="mt-0.5 text-[12.1px] text-[var(--tlkv-muted)]">
                        Vàng {formatDong(cartLineGoldUnitDong(line))}
                        {hasStone
                          ? ` · Đá ${line.stoneWeightChi > 0 ? `${line.stoneWeightChi.toLocaleString("vi-VN", { maximumFractionDigits: 4 })} chỉ, ` : ""}${formatDong(line.stonePriceDong)}`
                          : ""}
                        {` · Công ${formatDong(laborFinal)}`}
                        {line.laborAdjustDong !== 0
                          ? ` (gốc ${formatDong(line.laborFeeDong)}, ${line.laborAdjustDong > 0 ? "+" : ""}${formatDong(line.laborAdjustDong)})`
                          : ""}
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {lines.length > 0 ? (
          <div className="px-4 pt-2">
            <button
              type="button"
              onClick={onAddMore}
              className="text-[12px] font-medium text-[var(--tlkv-red)]"
            >
              + Thêm sản phẩm khác
            </button>
          </div>
        ) : null}

        <div className="px-4 py-3">
          <div className="flex items-center justify-between">
            <p className="text-[12px] font-semibold">Khoản thu thêm</p>
            <button
              type="button"
              onClick={addCharge}
              className="text-[12px] font-medium text-[var(--tlkv-red)]"
            >
              + Thêm khoản
            </button>
          </div>
          {charges.length === 0 ? (
            <p className="mt-1 text-[12px] text-[var(--tlkv-muted)]">
              Phí gia công, hộp, vận chuyển... Không gộp vào giá sản phẩm.
            </p>
          ) : (
            <ul className="mt-2 space-y-2">
              {charges.map((row) => (
                <li key={row.clientKey} className="rounded-lg border border-[var(--tlkv-line)] p-2">
                  <label className="block text-[12.1px] text-[var(--tlkv-muted)]">
                    Tên khoản
                    <input
                      value={row.name}
                      onChange={(event) => patchCharge(row.clientKey, { name: event.target.value })}
                      className="mt-0.5 h-8 w-full rounded-md border border-[var(--tlkv-line)] px-2 text-[12px] text-[var(--tlkv-text)] outline-none focus:border-[var(--tlkv-red)]"
                    />
                  </label>
                  <label className="mt-1 block text-[12.1px] text-[var(--tlkv-muted)]">
                    Số tiền (VND)
                    <DongInput
                      value={row.amountDong > 0 ? String(row.amountDong) : ""}
                      onValueChange={(digits) =>
                        patchCharge(row.clientKey, { amountDong: digits ? Number(digits) : 0 })
                      }
                      className="mt-0.5 h-8 w-full rounded-md border border-[var(--tlkv-line)] px-2 text-[12px] text-[var(--tlkv-text)] outline-none focus:border-[var(--tlkv-red)]"
                    />
                  </label>
                  <label className="mt-1 block text-[12.1px] text-[var(--tlkv-muted)]">
                    Lý do
                    <input
                      value={row.reason}
                      onChange={(event) =>
                        patchCharge(row.clientKey, { reason: event.target.value })
                      }
                      className="mt-0.5 h-8 w-full rounded-md border border-[var(--tlkv-line)] px-2 text-[12px] text-[var(--tlkv-text)] outline-none focus:border-[var(--tlkv-red)]"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      onChargesChange(charges.filter((item) => item.clientKey !== row.clientKey))
                    }
                    className="mt-1 text-[11px] text-[var(--tlkv-red)]"
                  >
                    Xóa khoản
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {voucherSlot}

        <div className="px-4 pb-3">
          <textarea
            value={note}
            onChange={(event) => onNoteChange(event.target.value)}
            placeholder="Ghi chú đơn hàng..."
            rows={2}
            className="w-full rounded-lg border border-[var(--tlkv-line)] px-3 py-2 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
          />
        </div>
      </div>

      <div className="border-t border-[var(--tlkv-line)] px-4 py-3">
        <Row label="Tiền hàng" value={formatDong(merchandiseTotal)} />
        <Row label="Khoản thu thêm" value={formatDong(extraDong)} muted={extraDong === 0} />
        {voucherDiscountDong > 0 ? (
          <div className="flex items-center justify-between py-0.5 text-[13px]">
            <span>Giảm giá voucher</span>
            <span className="font-medium text-green-700">
              -{formatDong(voucherDiscountDong)}
            </span>
          </div>
        ) : null}
        <div className="mt-2 flex items-start justify-between">
          <span className="text-[13px] font-semibold">Tổng cộng</span>
          <div className="text-right">
            <p className="text-[22px] leading-none font-bold text-[var(--tlkv-red)]">
              {formatDong(displayTotal)}
            </p>
            <p className="mt-1 max-w-[220px] text-[12.1px] text-[var(--tlkv-muted)]">
              {formatDongInWords(displayTotal)}
            </p>
          </div>
        </div>

        {isShared ? (
          <label className="mt-3 block text-[13px]">
            Nhân viên đứng quầy
            <select
              value={operatorStaffId}
              onChange={(event) => onOperatorChange(event.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            >
              <option value="">Chọn nhân viên</option>
              {operators.map((op) => (
                <option key={op.id} value={op.id}>
                  {op.fullName} ({op.staffNo})
                </option>
              ))}
            </select>
          </label>
        ) : null}

        {isPreorder || payMode !== "FULL" ? (
          <label className="mt-3 block text-[13px]">
            Thời gian dự kiến nhận vàng
            <input
              type="datetime-local"
              value={pickupDueAt}
              onChange={(event) => onPickupDueAtChange(event.target.value)}
              required
              className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
            />
            <span className="mt-1 block text-[12.1px] text-[var(--tlkv-muted)]">
              {payMode === "PARTIAL"
                ? "Đặt cọc / giữ vàng. Cho phép 0 đ, một phần hoặc đủ 100% nhưng chưa giao — hóa đơn vẫn là đặt hàng (DH) đến khi xác nhận giao nhận."
                : "Đơn đặt hàng. Kho chưa trừ đến khi giao."}
            </span>
          </label>
        ) : null}

        {employeeFundEnabled ? null : (
          <>
          <fieldset className="mt-3">

            <legend className="text-[13px]">Hình thức thanh toán</legend>

            <div className="mt-1 space-y-2 rounded-lg border border-[var(--tlkv-line)] p-2.5">

              <label className="flex items-center gap-2 text-[13px]">

                <input

                  type="checkbox"

                  checked={useCash}

                  onChange={(event) => {

                    const next = event.target.checked;

                    if (!next && !useTransfer) return;

                    onUseCashChange(next);

                  }}

                  className="h-4 w-4 accent-[var(--tlkv-red)]"

                />

                <span className="flex-1">Tiền mặt</span>

                {useCash && effectivePaid > 0 ? (

                  <DongInput

                    value={cashDong > 0 ? String(cashDong) : ""}

                    onValueChange={(digits) => onCashDongChange(digits ? Number(digits) : 0)}

                    disabled={!useTransfer}

                    placeholder="Số tiền"

                    className="h-8 w-[9.5rem] rounded-md border border-[var(--tlkv-line)] px-2 text-right text-[12px] outline-none focus:border-[var(--tlkv-red)] disabled:bg-[var(--tlkv-bg)]"

                  />

                ) : null}

              </label>

              <label className="flex items-center gap-2 text-[13px]">

                <input

                  type="checkbox"

                  checked={useTransfer}

                  onChange={(event) => {

                    const next = event.target.checked;

                    if (!next && !useCash) return;

                    onUseTransferChange(next);

                  }}

                  className="h-4 w-4 accent-[var(--tlkv-red)]"

                />

                <span className="flex-1">Chuyển khoản / Tài khoản</span>

                {useTransfer && effectivePaid > 0 ? (

                  <DongInput

                    value={transferDong > 0 ? String(transferDong) : ""}

                    onValueChange={(digits) => onTransferDongChange(digits ? Number(digits) : 0)}

                    disabled={!useCash}

                    placeholder="Số tiền"

                    className="h-8 w-[9.5rem] rounded-md border border-[var(--tlkv-line)] px-2 text-right text-[12px] outline-none focus:border-[var(--tlkv-red)] disabled:bg-[var(--tlkv-bg)]"

                  />

                ) : null}

              </label>

              {useCash && useTransfer && effectivePaid > 0 ? (

                <p className="text-[12.1px] text-[var(--tlkv-muted)]">

                  Tổng hai khoản phải bằng số tiền thu: {formatDong(effectivePaid)}.

                </p>

              ) : null}

              {useTransfer ? (

                <div className="space-y-2 border-t border-[var(--tlkv-line)] pt-2">

                  <p className="text-[12px] font-medium">Tài khoản nhận (TLKV)</p>

                  <div className="grid grid-cols-2 gap-1.5">

                    {(

                      [

                        { value: "COMPANY" as const, label: "Công ty" },

                        { value: "PERSONAL" as const, label: "Cá nhân" },

                      ] as const

                    ).map((opt) => {

                      const active = transferAccountKind === opt.value;

                      return (

                        <button

                          key={opt.value}

                          type="button"

                          onClick={() => onTransferAccountKindChange(opt.value)}

                          className={`h-9 rounded-lg text-[12px] font-semibold ${

                            active

                              ? "bg-[var(--tlkv-red)] text-white"

                              : "border border-[var(--tlkv-line)] text-[var(--tlkv-text)] hover:bg-[var(--tlkv-bg)]"

                          }`}

                        >

                          {opt.label}

                        </button>

                      );

                    })}

                  </div>

                  {transferAccountKind === "PERSONAL" ? (

                    <label className="block text-[12px] text-[var(--tlkv-muted)]">

                      TK cá nhân

                      <select
                        value={transferAccountNote}
                        onChange={(event) => onTransferAccountNoteChange(event.target.value)}
                        className="mt-0.5 h-9 w-full rounded-md border border-[var(--tlkv-line)] px-2 text-[12px] text-[var(--tlkv-text)] outline-none focus:border-[var(--tlkv-red)]"
                      >
                        <option value="">Chọn TK cá nhân…</option>
                        {PERSONAL_TRANSFER_NOTES.map((note) => (
                          <option key={note} value={note}>
                            {note}
                          </option>
                        ))}
                      </select>

                    </label>

                  ) : null}

                </div>

              ) : null}

            </div>

          </fieldset>



          <fieldset className="mt-3">

            <legend className="text-[13px]">Trạng thái thu</legend>

            <div className="mt-1 grid grid-cols-3 gap-1.5">

              {(

                [

                  { value: "FULL" as const, label: "Đủ" },

                  { value: "PARTIAL" as const, label: "Đặt cọc" },

                  { value: "UNPAID" as const, label: "Chờ TT" },

                ] as const

              ).map((option) => {

                const active = payMode === option.value;

                return (

                  <button

                    key={option.value}

                    type="button"

                    onClick={() => onPayModeChange(option.value)}

                    className={`h-9 rounded-lg text-[12px] font-semibold ${

                      active

                        ? "bg-[var(--tlkv-red)] text-white"

                        : "border border-[var(--tlkv-line)] text-[var(--tlkv-text)] hover:bg-[var(--tlkv-bg)]"

                    }`}

                  >

                    {option.label}

                  </button>

                );

              })}

            </div>

          </fieldset>



          {payMode === "PARTIAL" ? (

            <label className="mt-3 block text-[13px]">

              Số tiền thu (VND)

              <DongInput

                value={paidDong > 0 ? String(paidDong) : ""}

                onValueChange={(digits) => onPaidDongChange(digits ? Number(digits) : 0)}

                placeholder="Nhập số đã thu (0 đ hoặc một phần / đủ tổng)"

                className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)]"

              />

            </label>

          ) : null}



          {payMode !== "FULL" && remainingDong > 0 ? (

            <>

              <label className="mt-3 block text-[13px]">

                Ngày hẹn trả tiền

                <input

                  type="date"

                  value={dueDate}

                  onChange={(event) => onDueDateChange(event.target.value)}

                  required

                  className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)]"

                />

              </label>

              <div className="mt-2 flex items-center justify-between text-[13px]">

                <span className="text-[var(--tlkv-muted)]">Còn phải thu</span>

                <span className="font-semibold text-[var(--tlkv-red)]">

                  {formatDong(remainingDong)}

                </span>

              </div>

            </>

          ) : null}



          {payMode === "PARTIAL" && remainingDong === 0 ? (

            <p className="mt-2 text-[11px] text-[var(--tlkv-amber)]">

              Đã thu đủ tiền nhưng vẫn giữ vàng tại cửa hàng đến khi xác nhận giao nhận.

            </p>

          ) : null}


          </>
        )}

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={pending || saving}
            className="h-10 rounded-lg border border-[var(--tlkv-line)] text-[13px] font-medium hover:bg-[var(--tlkv-bg)] active:scale-[0.98] disabled:opacity-40"
          >
            Hủy đơn F8
          </button>
          <button
            type="button"
            disabled={pending || saving || lines.length === 0}
            onClick={onSave}
            className="h-10 rounded-lg border border-[var(--tlkv-red)] text-[13px] font-semibold text-[var(--tlkv-red)] hover:bg-[var(--tlkv-red-soft)] active:scale-[0.98] disabled:opacity-40"
          >
            {saving ? "Đang lưu..." : "Lưu đơn"}
          </button>
          <button
            type="button"
            disabled={pending || saving || lines.length === 0}
            onClick={onCheckout}
            className="col-span-2 h-10 rounded-lg bg-[var(--tlkv-red)] text-[13px] font-semibold text-white active:scale-[0.98] disabled:opacity-40"
          >
            {payMode === "PARTIAL" ? "Xác nhận đặt cọc F9" : isPreorder ? "Đặt hàng F9" : "Xác nhận F9"}
          </button>
        </div>
      </div>
    </aside>
  );
}

function Row({
  label,
  value,
  muted,
}: {
  label: string;
  value: string;
  muted?: boolean;
}) {
  return (
    <div className="flex items-center justify-between py-0.5 text-[13px]">
      <span className={muted ? "text-[var(--tlkv-muted)]" : ""}>{label}</span>
      <span className={muted ? "text-[var(--tlkv-muted)]" : "font-medium"}>{value}</span>
    </div>
  );
}
