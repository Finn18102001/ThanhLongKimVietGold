"use client";

import { Minus, Plus, Trash, Warning } from "@phosphor-icons/react";
import { formatDong, formatDongDigits, formatDongInWords } from "@/shared/lib/money";
import { PERSONAL_TRANSFER_NOTES } from "@/shared/lib/transfer-personal-accounts";
import { formatWeightChiOrPiece } from "@/shared/lib/weight-display";
import { CartQtyStepper } from "@/shared/ui/CartQtyStepper";
import { DongInput } from "@/shared/ui/DongInput";
import { customerInitials, formatPhoneDisplay } from "@/modules/customer/labels";
import type { CustomerRecord } from "@/modules/customer/types";
import { CustomerTierBadges } from "@/modules/customer/components/CustomerTierBadges"; // Cursor - p19-customer-tier - 22/12/2026
import { formatStoneDetail } from "../labels";
import { METAL_CLASS_OPTIONS } from "@/shared/lib/metal-class";
import {
  PRICE_EXCEPTION_THRESHOLD_DONG,
  PRICE_OUT_OF_RANGE_INLINE,
  buyChargesTotalDong,
  buyUnitPriceBounds,
  clampBuyUnitPriceDong,
  buyLineHasStone,
  catalogLineNeedsMetalClass,
  lineHasPriceException,
  lineStonePieceDong,
  buyLineDisplayDong,
  type BuyChargeDraft,
  type BuyLine,
  type BuyPayMode,
  type CatalogBuyLine,
  type PaymentMethod,
} from "../types";
import { formatViDateTime } from "@/shared/lib/datetime";
import { purchaseInputClass } from "./purchaseFormUtils";
import { PurchaseBuybackVoucherPanel } from "./PurchaseBuybackVoucherPanel";
import { PurchaseProductThumb } from "./PurchaseCatalogCard";

const PRICE_STEP = 10_000;

export function PurchaseCartPanel({
  customer,
  debt,
  lines,
  totalDong,
  merchandiseDong,
  charges,
  effectivePaid,
  remainingDong,
  paymentMethod,
  payMode,
  paidDong,
  dueDate,
  note,
  pending,
  anyCatalogException,
  onOpenCustomer,
  onClear,
  onChangeLine,
  onRemove,
  onChargesChange,
  onPaymentMethod,
  onPayMode,
  onPaidDong,
  onDueDate,
  onNote,
  bankAccount,
  onBankAccount,
  bankAccountHolder,
  onBankAccountHolder,
  receiveAccountKind,
  onReceiveAccountKind,
  receiveAccountNote,
  onReceiveAccountNote,
  onCheckout,
  employeeFundEnabled = false,
  buybackInvoiceNo = "",
  onBuybackInvoiceNo,
  buybackChecking = false,
  buybackMessage = null,
  buybackOk = false,
  buybackBaseDong = null,
  buybackIssuedAt = null,
  buybackVouchers = [],
  buybackVoucherId = "",
  onBuybackVoucherId,
  buybackAmountDong = null,
  buybackLinesLocked = false,
  onCheckBuyback,
}: {
  customer: CustomerRecord | null;
  debt: { payableDong: number; receivableDong: number; buyCount: number; saleCount: number } | null;
  lines: BuyLine[];
  totalDong: number;
  merchandiseDong: number;
  charges: BuyChargeDraft[];
  effectivePaid: number;
  remainingDong: number;
  paymentMethod: PaymentMethod;
  payMode: BuyPayMode;
  paidDong: number;
  dueDate: string;
  note: string;
  bankAccount: string;
  bankAccountHolder: string;
  receiveAccountKind: "" | "COMPANY" | "PERSONAL";
  receiveAccountNote: string;
  pending: boolean;
  anyCatalogException: boolean;
  onOpenCustomer: () => void;
  onClear: () => void;
  onChangeLine: (localId: string, patch: Partial<BuyLine>) => void;
  onRemove: (localId: string) => void;
  onChargesChange: (charges: BuyChargeDraft[]) => void;
  onPaymentMethod: (m: PaymentMethod) => void;
  onPayMode: (m: BuyPayMode) => void;
  onPaidDong: (n: number) => void;
  onDueDate: (v: string) => void;
  onNote: (v: string) => void;
  onBankAccount: (v: string) => void;
  onBankAccountHolder: (v: string) => void;
  onReceiveAccountKind: (v: "" | "COMPANY" | "PERSONAL") => void;
  onReceiveAccountNote: (v: string) => void;
  onCheckout: () => void;
  /** P10 §5.3 Flag ON: QT chọn hình thức / trạng thái trả. */
  employeeFundEnabled?: boolean;
  buybackInvoiceNo?: string;
  onBuybackInvoiceNo?: (value: string) => void;
  buybackChecking?: boolean;
  buybackMessage?: string | null;
  buybackOk?: boolean;
  buybackBaseDong?: number | null;
  buybackIssuedAt?: string | null;
  buybackVouchers?: Array<{ id: string; code: string; name: string; discountValue: number; buybackAmountDong: number }>;
  buybackVoucherId?: string;
  onBuybackVoucherId?: (value: string) => void;
  buybackAmountDong?: number | null;
  buybackLinesLocked?: boolean;
  onCheckBuyback?: () => void;
}) {
  const showCharges = lines.some((line) => line.isMarketGold);
  const showBuyback = Boolean(onCheckBuyback);
  const extraDong = buyChargesTotalDong(charges);
  const invoiceDisplayDong = lines.reduce((sum, line) => sum + buyLineDisplayDong(line), 0);
  const voucherDiscountDong =
    buybackAmountDong != null && buybackBaseDong != null
      ? Math.max(0, buybackBaseDong - buybackAmountDong)
      : 0;
  const showVoucherSlot = buybackOk && buybackVouchers.length > 0;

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

  function patchCharge(key: string, patch: Partial<BuyChargeDraft>) {
    onChargesChange(charges.map((row) => (row.clientKey === key ? { ...row, ...patch } : row)));
  }
  function setUnitPrice(line: BuyLine, next: number) {
    onChangeLine(line.localId, {
      unitPriceDong: clampBuyUnitPriceDong(
        next,
        line.referencePriceDongPerChi,
        line.isMarketGold,
      ),
    });
  }

  return (
    <aside className="flex min-h-0 flex-col overflow-hidden rounded-[12px] border border-[var(--tlkv-red)]/25 bg-[var(--tlkv-red-soft)]/35 shadow-[var(--tlkv-shadow)] ring-1 ring-[var(--tlkv-red)]/10">
      <div className="flex items-center justify-between border-b border-[var(--tlkv-red)]/20 bg-[var(--tlkv-red-soft)]/60 px-4 py-3">
        <div>
          <h2 className="text-[15px] font-semibold text-[var(--tlkv-red)]">
            Phiếu mua ({lines.length})
          </h2>
          <span className="mt-1 inline-flex rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-[var(--tlkv-amber)]">
            Nháp, chưa cộng kho
          </span>
        </div>
        <button
          type="button"
          onClick={onClear}
          disabled={lines.length === 0 && !buybackInvoiceNo && !buybackOk && !customer}
          className="text-[12px] font-medium text-[var(--tlkv-red)] disabled:opacity-40"
        >
          Xóa tất cả
        </button>
      </div>

      {showBuyback ? (
        <div className="border-b border-[var(--tlkv-line)] px-4 py-3">
          <label className="block text-[12px] font-semibold">
            Hóa đơn mua hàng của khách
            <input
              value={buybackInvoiceNo}
              onChange={(e) => onBuybackInvoiceNo?.(e.target.value)}
              className={`${purchaseInputClass} mt-1`}
            />
          </label>
          <button
            type="button"
            disabled={buybackChecking || !buybackInvoiceNo.trim()}
            onClick={() => onCheckBuyback?.()}
            className="mt-2 h-9 rounded-lg border border-[var(--tlkv-line)] px-3 text-[12px] font-semibold disabled:opacity-40"
          >
            {buybackChecking ? "Đang kiểm tra..." : "Kiểm tra HĐ"}
          </button>
          {buybackMessage ? (
            <p className={`mt-2 text-[12px] ${buybackOk ? "text-[var(--tlkv-text)]" : "text-[var(--tlkv-red)]"}`}>
              {buybackMessage}
            </p>
          ) : null}
          {buybackOk && buybackIssuedAt ? (
            <p className="mt-1 text-[12px] text-[var(--tlkv-muted)]">
              Ngày mua {formatViDateTime(buybackIssuedAt)}
            </p>
          ) : null}
          {buybackOk && buybackBaseDong != null ? (
            <p className="mt-1 text-[12px] text-[var(--tlkv-muted)]">
              Tổng gốc {formatDong(buybackBaseDong)}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="flex items-center gap-3 border-b border-[var(--tlkv-line)] px-4 py-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--tlkv-red-soft)] text-[12px] font-bold text-[var(--tlkv-red)]">
          {customer ? customerInitials(customer.name) : "?"}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold">
            {customer ? customer.name : "Chưa chọn khách"}
          </p>
          <p className="text-[12px] text-[var(--tlkv-muted)]">
            {customer
              ? formatPhoneDisplay(customer.phone) || customer.customerNo
              : "Bắt buộc khách thật"}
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
          disabled={buybackOk}
          className="h-9 shrink-0 rounded-lg border border-[var(--tlkv-line)] px-3 text-[12px] font-semibold hover:bg-[var(--tlkv-bg)] disabled:opacity-40"
        >
          {customer ? "Đổi khách" : "Chọn khách"}
        </button>
      </div>

      {debt && customer ? (
        <div className="grid grid-cols-2 gap-1.5 border-b border-[var(--tlkv-line)] px-3 py-2 text-[10px]">
          <span className="text-[var(--tlkv-muted)]">
            CH nợ KH: <strong className="text-[var(--tlkv-text)]">{formatDong(debt.payableDong)}</strong>
          </span>
          <span className="text-[var(--tlkv-muted)]">
            KH nợ CH:{" "}
            <strong className="text-[var(--tlkv-text)]">{formatDong(debt.receivableDong)}</strong>
          </span>
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {lines.length === 0 ? (
          <p className="px-4 py-6 text-[13px] text-[var(--tlkv-muted)]">
            Chưa có hàng. Chọn từ lưới bên trái - chỉnh SL và giá mua ngay trên phiếu.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--tlkv-line)]">
            {lines.map((line) => {
              const exception = lineHasPriceException(line);
              const shownLineDong = buyLineDisplayDong(line);
              const priceLocked = line.invoiceLineDong != null && line.invoiceLineDong > 0;
              const bounds = !line.isMarketGold
                ? buyUnitPriceBounds(line.referencePriceDongPerChi)
                : null;
              const formulaMarket =
                line.isMarketGold && line.kind === "market" && line.marketClass !== "SILVER";
              const formulaJewelry = line.kind === "jewelry";
              const formulaLocked = formulaMarket || formulaJewelry;
              return (
                <li key={line.localId} className="px-3 py-2.5">
                  <div className="flex gap-2">
                    <span className="relative h-10 w-10 shrink-0 overflow-hidden rounded-md bg-[#f8f1e7]">
                      <PurchaseProductThumb name={line.productName} imageUrl={line.imageUrl} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-[12px] font-medium">{line.productName}</p>
                          <p className="text-[12.1px] text-[var(--tlkv-muted)]">
                            {line.isMarketGold
                              ? "Vàng thị trường"
                              : line.kind === "jewelry"
                                ? "Vàng trang sức"
                                : line.kind === "catalog"
                                  ? line.sku
                                  : ""}
                            {/* Cursor - no-hl-piece-display - 16/12/2026 */}
                            {line.kind === "catalog"
                              ? ` · ${formatWeightChiOrPiece(line.weightChi, line.goldAge, {
                                  metalClass: line.metalClass,
                                  measuredWeightChi: line.measuredWeightChi, // Cursor - silver-chi-by-weight - 18/12/2026
                                })}`
                              : ""}
                          </p>
                          {line.isMarketGold || line.kind === "jewelry" ? (
                            <p className="text-[12.1px] text-[var(--tlkv-muted)]">
                              Tuổi vàng {line.goldAge.trim() || "—"}
                              {` · Trọng lượng vàng ${formatWeightChiOrPiece(line.weightChi, line.goldAge, {
                                marketClass: line.kind === "market" ? line.marketClass : null,
                              })}`}
                            </p>
                          ) : null}
                          {buyLineHasStone(line) ? (
                            <p className="text-[12.1px] text-[var(--tlkv-muted)]">
                              Đá {formatStoneDetail(line)} · {formatDong(lineStonePieceDong(line))}
                            </p>
                          ) : null}
                          {catalogLineNeedsMetalClass(line) ? (
                            <label className="mt-1.5 block text-[12px]">
                              <span className="text-[var(--tlkv-muted)]">Loại vàng/bạc</span>
                              <select
                                value={(line as CatalogBuyLine).pickedMetalClass ?? ""}
                                onChange={(e) =>
                                  onChangeLine(line.localId, {
                                    pickedMetalClass: e.target.value || null,
                                  } as Partial<CatalogBuyLine>)
                                }
                                className="mt-0.5 h-8 w-full rounded-md border border-[var(--tlkv-line)] px-2 text-[12px]"
                              >
                                <option value="">— Chọn loại —</option>
                                {METAL_CLASS_OPTIONS.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          aria-label="Xóa dòng"
                          disabled={buybackLinesLocked}
                          onClick={() => onRemove(line.localId)}
                          className="text-[var(--tlkv-muted)] hover:text-[var(--tlkv-red)] disabled:opacity-40"
                        >
                          <Trash size={14} />
                        </button>
                      </div>

                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        {formulaLocked || buybackLinesLocked ? (
                          <span className="text-[12.1px] text-[var(--tlkv-muted)]">
                            {buybackLinesLocked ? `SL ${line.quantity} · ` : ""}
                            Trọng lượng vàng{" "}
                            {formatWeightChiOrPiece(line.weightChi, line.goldAge, {
                              marketClass: line.isMarketGold ? line.marketClass : null,
                            })}
                          </span>
                        ) : (
                          <CartQtyStepper
                            value={line.quantity}
                            onCommit={(next) => onChangeLine(line.localId, { quantity: next })}
                          />
                        )}
                        <p className="text-[12px] font-semibold">
                          {formatDong(shownLineDong)}
                        </p>
                      </div>

                      {priceLocked ? null : (
                      <label className="mt-1.5 block text-[12.1px] text-[var(--tlkv-muted)]">
                        {formulaLocked ? "Giá mua thực tế (vàng)" : "Giá mua / chỉ"}
                        {!line.isMarketGold && !formulaJewelry
                          ? ` (±${formatDongDigits(PRICE_EXCEPTION_THRESHOLD_DONG)}đ)`
                          : formulaLocked
                            ? ""
                            : " (tự do)"}
                        <div className="mt-0.5 flex items-center gap-0.5">
                          {!line.isMarketGold && !formulaJewelry ? (
                            <button
                              type="button"
                              aria-label="Giảm giá"
                              onClick={() => setUnitPrice(line, line.unitPriceDong - PRICE_STEP)}
                              className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--tlkv-line)]"
                            >
                              <Minus size={11} />
                            </button>
                          ) : null}
                          {formulaLocked ? (
                            <p
                              className={`flex h-7 min-w-0 flex-1 items-center rounded-md border border-[var(--tlkv-line)] bg-[var(--tlkv-bg)] px-2 text-[12px] tabular-nums`}
                            >
                              {formatDong(line.unitPriceDong)}
                            </p>
                          ) : (
                            <DongInput
                              value={String(line.unitPriceDong)}
                              onValueChange={(digits) =>
                                onChangeLine(line.localId, {
                                  unitPriceDong: digits ? Number(digits) : 0,
                                })
                              }
                              className={`h-7 min-w-0 flex-1 rounded-md border px-2 text-[12px] outline-none focus:border-[var(--tlkv-red)] ${
                                exception
                                  ? "border-[var(--tlkv-red)] text-[var(--tlkv-red)]"
                                  : "border-[var(--tlkv-line)] text-[var(--tlkv-text)]"
                              }`}
                            />
                          )}
                          {!line.isMarketGold && !formulaJewelry ? (
                            <button
                              type="button"
                              aria-label="Tăng giá"
                              onClick={() => setUnitPrice(line, line.unitPriceDong + PRICE_STEP)}
                              className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--tlkv-line)]"
                            >
                              <Plus size={11} />
                            </button>
                          ) : null}
                        </div>
                      </label>
                      )}
                      {!priceLocked && !line.isMarketGold && !formulaJewelry && bounds ? (
                        <p className="mt-0.5 text-[11.6px] text-[var(--tlkv-muted)]">
                          Niêm yết {formatDong(line.referencePriceDongPerChi)} · Cho phép{" "}
                          {formatDong(bounds.min)}–{formatDong(bounds.max)}
                        </p>
                      ) : null}
                      {!priceLocked && exception ? (
                        <p className="mt-0.5 flex items-start gap-1 text-[10px] font-medium text-[var(--tlkv-red)]">
                          <Warning size={12} className="mt-0.5 shrink-0" />
                          <span>{PRICE_OUT_OF_RANGE_INLINE}</span>
                        </p>
                      ) : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {showCharges ? (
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
        ) : null}

        {showVoucherSlot ? (
          <div className="px-4 py-3">
            <PurchaseBuybackVoucherPanel
              vouchers={buybackVouchers}
              voucherId={buybackVoucherId}
              onVoucherId={(value) => onBuybackVoucherId?.(value)}
            />
          </div>
        ) : null}

        <div className={showVoucherSlot ? "px-4 pb-3" : "px-4 py-3"}>
          <textarea
            value={note}
            onChange={(e) => onNote(e.target.value)}
            placeholder="Ghi chú phiếu mua..."
            rows={2}
            className="w-full rounded-lg border border-[var(--tlkv-line)] px-3 py-2 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
          />
        </div>
      </div>

      <div className="border-t border-[var(--tlkv-line)] px-4 py-3">
        {showCharges || buybackAmountDong != null ? (
          <>
            <div className="flex justify-between text-[12px] text-[var(--tlkv-muted)]">
              <span>Tiền hàng</span>
              <span className="font-medium text-[var(--tlkv-text)]">
                {formatDong(buybackAmountDong != null ? invoiceDisplayDong : merchandiseDong)}
              </span>
            </div>
            {showCharges ? (
              <div className="mt-1 flex justify-between text-[12px] text-[var(--tlkv-muted)]">
                <span>Khoản thu thêm</span>
                <span className="font-medium text-[var(--tlkv-text)]">{formatDong(extraDong)}</span>
              </div>
            ) : null}
            {voucherDiscountDong > 0 ? (
              <div className="mt-1 flex items-center justify-between text-[13px]">
                <span>Giảm giá voucher</span>
                <span className="font-medium text-green-700">-{formatDong(voucherDiscountDong)}</span>
              </div>
            ) : null}
          </>
        ) : null}
        <div className={`flex items-start justify-between ${showCharges || buybackAmountDong != null ? "mt-2" : ""}`}>
          <span className="text-[13px] font-semibold">Tổng cộng</span>
          <div className="text-right">
            <p className="text-[22px] leading-none font-bold text-[var(--tlkv-red)]">
              {formatDong(totalDong)}
            </p>
            {totalDong > 0 ? (
              <p className="mt-1 max-w-[220px] text-[12.1px] text-[var(--tlkv-muted)]">
                {formatDongInWords(totalDong)}
              </p>
            ) : null}
          </div>
        </div>
        <div className="mt-2 flex justify-between text-[12px] text-[var(--tlkv-muted)]">
          <span>Trả ngay</span>
          <span className="font-medium text-[var(--tlkv-text)]">{formatDong(effectivePaid)}</span>
        </div>
        <div className="mt-1 flex justify-between text-[12px] text-[var(--tlkv-muted)]">
          <span>Còn trả</span>
          <span className="font-semibold text-[var(--tlkv-red)]">{formatDong(remainingDong)}</span>
        </div>

        {anyCatalogException ? (
          <div className="mt-3 flex items-start gap-1.5 rounded-lg border border-[var(--tlkv-red)]/40 bg-[var(--tlkv-red-soft)] px-2.5 py-2 text-[11px] font-medium text-[var(--tlkv-red)]">
            <Warning size={14} className="mt-0.5 shrink-0" />
            {PRICE_OUT_OF_RANGE_INLINE} Bấm xác nhận sẽ bị chặn đến khi chỉnh lại.
          </div>
        ) : null}

        {employeeFundEnabled ? null : (
          <>
          <label className="mt-3 block text-[13px]">

            Hình thức

            <select

              value={paymentMethod}

              onChange={(e) => onPaymentMethod(e.target.value as PaymentMethod)}

              className={`${purchaseInputClass} mt-1`}

            >

              <option value="CASH">Tiền mặt</option>

              <option value="TRANSFER">Chuyển khoản</option>

              <option value="CARD">Thẻ</option>

            </select>

          </label>



          {paymentMethod === "TRANSFER" ? (

            <div className="mt-3 space-y-2 rounded-lg border border-[var(--tlkv-line)] p-2.5">

              <p className="text-[12px] font-medium">Loại TK nhận của khách</p>

              <div className="grid grid-cols-2 gap-1.5">

                {(

                  [

                    { value: "COMPANY" as const, label: "Công ty" },

                    { value: "PERSONAL" as const, label: "Cá nhân" },

                  ] as const

                ).map((opt) => {

                  const active = receiveAccountKind === opt.value;

                  return (

                    <button

                      key={opt.value}

                      type="button"

                      onClick={() => onReceiveAccountKind(opt.value)}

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

              {receiveAccountKind === "PERSONAL" && !bankAccount.trim() && !bankAccountHolder.trim() ? (

                <label className="block text-[12px] text-[var(--tlkv-muted)]">

                  TK cá nhân

                  <select
                    value={receiveAccountNote}
                    onChange={(e) => onReceiveAccountNote(e.target.value)}
                    className={`${purchaseInputClass} mt-0.5`}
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

              <label className="block text-[13px]">

                Số tài khoản

                <input

                  type="text"

                  value={bankAccount}

                  onChange={(e) => onBankAccount(e.target.value)}

                  placeholder="Số TK ngân hàng của khách"

                  autoComplete="off"

                  className={`${purchaseInputClass} mt-1`}

                />

              </label>

              <label className="block text-[13px]">

                Chủ tài khoản

                <input

                  type="text"

                  value={bankAccountHolder}

                  onChange={(e) => onBankAccountHolder(e.target.value)}

                  placeholder="Tên chủ tài khoản"

                  autoComplete="off"

                  className={`${purchaseInputClass} mt-1`}

                />

              </label>

            </div>

          ) : null}



          <fieldset className="mt-3">

            <legend className="text-[13px]">Trả cho khách</legend>

            <div className="mt-1 grid grid-cols-3 gap-1.5">

              {(

                [

                  { value: "FULL" as const, label: "Đủ" },

                  { value: "PARTIAL" as const, label: "Một phần" },

                  { value: "UNPAID" as const, label: "Chờ TT" },

                ] as const

              ).map((option) => {

                const active = payMode === option.value;

                return (

                  <button

                    key={option.value}

                    type="button"

                    onClick={() => onPayMode(option.value)}

                    className={`h-9 rounded-lg text-[12px] font-semibold ${

                      active

                        ? "bg-[var(--tlkv-red)] text-white"

                        : "border border-[var(--tlkv-line)] hover:bg-[var(--tlkv-bg)]"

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

              Số tiền trả (VND)

              <DongInput

                value={paidDong > 0 ? String(paidDong) : ""}

                onValueChange={(digits) => onPaidDong(digits ? Number(digits) : 0)}

                className={`${purchaseInputClass} mt-1`}

              />

            </label>

          ) : null}



          {remainingDong > 0 ? (

            <label className="mt-3 block text-[13px]">

              Ngày hẹn trả

              <input

                type="date"

                value={dueDate}

                onChange={(e) => onDueDate(e.target.value)}

                className={`${purchaseInputClass} mt-1`}

              />

            </label>

          ) : null}


          </>
        )}

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onClear}
            className="h-11 rounded-lg border border-[var(--tlkv-line)] text-[13px] font-medium hover:bg-[var(--tlkv-bg)]"
          >
            Hủy nháp
          </button>
          <button
            type="button"
            disabled={pending || lines.length === 0}
            onClick={onCheckout}
            className="h-11 rounded-lg bg-[var(--tlkv-red)] text-[13px] font-semibold text-white disabled:opacity-40"
          >
            Xác nhận F9
          </button>
        </div>
      </div>
    </aside>
  );
}
