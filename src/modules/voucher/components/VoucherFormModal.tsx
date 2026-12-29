"use client";

import { useState, useTransition } from "react";
import { DongInput } from "@/shared/ui/DongInput";
import { upsertVoucher } from "../actions";
import {
  BUY_VOUCHER_WINDOW_MONTHS,
  VOUCHER_APPLY_GROUPS,
  VOUCHER_APPLY_GROUP_LABELS,
  VOUCHER_DISCOUNT_SCOPES,
  VOUCHER_DISCOUNT_SCOPE_LABELS,
  VOUCHER_DISCOUNT_TYPES,
  VOUCHER_DISCOUNT_TYPE_LABELS,
  VOUCHER_USAGE_SCOPE_LABELS,
  VOUCHER_USAGE_SCOPES,
  type BuyVoucherWindowMonths,
  type VoucherApplyGroup,
  type VoucherDiscountScope,
  type VoucherDiscountType,
  type VoucherRecord,
  type VoucherUsageScope,
} from "../types";

const FIELD =
  "mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)]";

function toLocalDatetimeInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function defaultRange(): { start: string; end: string } {
  const now = new Date();
  const end = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  return {
    start: toLocalDatetimeInput(now.toISOString()),
    end: toLocalDatetimeInput(end.toISOString()),
  };
}

export function VoucherFormModal({
  editing,
  onClose,
  onSaved,
}: {
  editing: VoucherRecord | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const defaults = defaultRange();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [code, setCode] = useState(editing?.code ?? "");
  const [name, setName] = useState(editing?.name ?? "");
  const [description, setDescription] = useState(editing?.description ?? "");
  const [usageScope, setUsageScope] = useState<VoucherUsageScope>(
    editing?.usageScope ?? "SALE",
  );
  const [invoiceWindowMonths, setInvoiceWindowMonths] = useState<BuyVoucherWindowMonths>(
    editing?.invoiceWindowMonths ?? 1,
  );
  const [applyGroup, setApplyGroup] = useState<VoucherApplyGroup>(
    editing?.applyGroup ?? "JEWELRY",
  );
  const [discountScope, setDiscountScope] = useState<VoucherDiscountScope>(
    editing?.discountScope ?? "ORDER_TOTAL",
  );
  const [discountType, setDiscountType] = useState<VoucherDiscountType>(
    editing?.discountType ?? "PERCENT",
  );
  const [percentText, setPercentText] = useState(
    editing?.discountType === "PERCENT" ? String(editing.discountValue) : "",
  );
  const [maxDiscountDigits, setMaxDiscountDigits] = useState(
    editing?.discountType === "PERCENT" && editing.maxDiscountAmountDong != null
      ? String(Math.round(editing.maxDiscountAmountDong))
      : "",
  ); // Cursor - p18-voucher-max-discount-cap - 23/12/2026
  const [discountOnSpread, setDiscountOnSpread] = useState(Boolean(editing?.discountOnSpread)); // Cursor - p18-voucher-type2-type4 - 24/12/2026
  const spreadAvailable = discountScope === "ITEM_UNIT_PRICE" && discountType === "PERCENT"; // Cursor - p18-voucher-type2-type4 - 24/12/2026
  const [fixedDigits, setFixedDigits] = useState(
    editing?.discountType === "FIXED_AMOUNT" ? String(Math.round(editing.discountValue)) : "",
  );
  // START - Cursor - p18-voucher-amount-range - 23/12/2026
  const [minOrderDigits, setMinOrderDigits] = useState(
    editing?.minOrderAmountDong != null ? String(Math.round(editing.minOrderAmountDong)) : "",
  );
  const [maxOrderDigits, setMaxOrderDigits] = useState(
    editing?.maxOrderAmountDong != null ? String(Math.round(editing.maxOrderAmountDong)) : "",
  );
  // END - Cursor - p18-voucher-amount-range - 23/12/2026
  const [startsAt, setStartsAt] = useState(
    editing ? toLocalDatetimeInput(editing.startsAt) : defaults.start,
  );
  const [endsAt, setEndsAt] = useState(
    editing ? toLocalDatetimeInput(editing.endsAt) : defaults.end,
  );
  const [isActive, setIsActive] = useState(editing ? editing.isActive : true);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const discountValue =
      discountType === "PERCENT"
        ? Number(percentText.replace(",", "."))
        : Number(fixedDigits);

    startTransition(async () => {
      const res = await upsertVoucher({
        id: editing?.id ?? null,
        code,
        name,
        description,
        applyGroup,
        discountScope,
        discountType,
        discountValue,
        usageScope,
        invoiceWindowMonths: usageScope === "BUY" ? invoiceWindowMonths : null,
        // START - Cursor - p18-voucher-amount-range - 23/12/2026
        minOrderAmountDong: minOrderDigits.trim() === "" ? null : Number(minOrderDigits),
        maxOrderAmountDong: maxOrderDigits.trim() === "" ? null : Number(maxOrderDigits),
        maxDiscountAmountDong:
          discountType === "PERCENT" && maxDiscountDigits.trim() !== ""
            ? Number(maxDiscountDigits)
            : null, // Cursor - p18-voucher-max-discount-cap - 23/12/2026
        // END - Cursor - p18-voucher-amount-range - 23/12/2026
        discountOnSpread: spreadAvailable && discountOnSpread, // Cursor - p18-voucher-type2-type4 - 24/12/2026
        startsAt,
        endsAt,
        isActive,
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      onSaved();
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <form
        onSubmit={handleSubmit}
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-[14px] bg-white p-5 shadow-[var(--tlkv-shadow)]"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--tlkv-line)] pb-3">
          <h2 className="text-[16px] font-semibold">
            {editing ? `Chỉnh sửa voucher ${editing.code}` : "Tạo voucher mới"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-[13px] text-[var(--tlkv-muted)] hover:bg-[var(--tlkv-bg)]"
          >
            Đóng
          </button>
        </div>

        {error ? (
          <div className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-[var(--tlkv-red)]">
            {error}
          </div>
        ) : null}

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="text-[13px]">
            Mã voucher <span className="text-[var(--tlkv-red)]">*</span>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="VD: TS10, TL05"
              className={FIELD}
              required
            />
          </label>
          <label className="text-[13px]">
            Phạm vi <span className="text-[var(--tlkv-red)]">*</span>
            <select
              value={usageScope}
              onChange={(e) => {
                const next = e.target.value as VoucherUsageScope;
                setUsageScope(next);
                if (next === "BUY") {
                  setDiscountType("PERCENT");
                  setDiscountScope("ORDER_TOTAL");
                  setApplyGroup("JEWELRY");
                  setDiscountOnSpread(false);
                }
              }}
              className={FIELD}
            >
              {VOUCHER_USAGE_SCOPES.map((scope) => (
                <option key={scope} value={scope}>
                  {VOUCHER_USAGE_SCOPE_LABELS[scope]}
                </option>
              ))}
            </select>
          </label>
          {usageScope === "BUY" ? (
            <fieldset className="text-[13px] sm:col-span-2">
              <legend>
                Thời hạn hóa đơn <span className="text-[var(--tlkv-red)]">*</span>
              </legend>
              <div className="mt-1 grid grid-cols-3 gap-2">
                {BUY_VOUCHER_WINDOW_MONTHS.map((months) => {
                  const active = invoiceWindowMonths === months;
                  return (
                    <button
                      key={months}
                      type="button"
                      onClick={() => setInvoiceWindowMonths(months)}
                      className={`h-10 rounded-lg border text-[13px] font-semibold ${
                        active
                          ? "border-[var(--tlkv-red)] bg-[var(--tlkv-red)] text-white"
                          : "border-[var(--tlkv-line)] bg-white text-[var(--tlkv-text)]"
                      }`}
                    >
                      {months} tháng
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ) : null}

          <label className="text-[13px]">
            Nhóm áp dụng <span className="text-[var(--tlkv-red)]">*</span>
            <select
              value={applyGroup}
              onChange={(e) => setApplyGroup(e.target.value as VoucherApplyGroup)}
              className={FIELD}
            >
              {VOUCHER_APPLY_GROUPS.map((g) => (
                <option key={g} value={g}>
                  {VOUCHER_APPLY_GROUP_LABELS[g]}
                </option>
              ))}
            </select>
          </label>

          <label className="text-[13px] sm:col-span-2">
            Tên chương trình <span className="text-[var(--tlkv-red)]">*</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="VD: Ưu đãi Trang sức tháng 12"
              className={FIELD}
              required
            />
          </label>

          <label className="text-[13px]">
            Hình thức giảm <span className="text-[var(--tlkv-red)]">*</span>
            <select
              value={discountScope}
              onChange={(e) => setDiscountScope(e.target.value as VoucherDiscountScope)}
              className={FIELD}
              disabled={usageScope === "BUY"}
            >
              {VOUCHER_DISCOUNT_SCOPES.map((s) => (
                <option key={s} value={s}>
                  {VOUCHER_DISCOUNT_SCOPE_LABELS[s]}
                </option>
              ))}
            </select>
          </label>

          <label className="text-[13px]">
            Phương thức giảm <span className="text-[var(--tlkv-red)]">*</span>
            <select
              value={discountType}
              onChange={(e) => setDiscountType(e.target.value as VoucherDiscountType)}
              className={FIELD}
              disabled={usageScope === "BUY"}
            >
              {(usageScope === "BUY" ? (["PERCENT"] as const) : VOUCHER_DISCOUNT_TYPES).map((t) => (
                <option key={t} value={t}>
                  {VOUCHER_DISCOUNT_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </label>

          {discountType === "PERCENT" ? (
            <>
              <label className="text-[13px]">
                Tỷ lệ giảm (%) <span className="text-[var(--tlkv-red)]">*</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={percentText}
                  onChange={(e) => setPercentText(e.target.value)}
                  placeholder="VD: 10 hoặc 47.52"
                  className={FIELD}
                  required
                />
              </label>
              {/* START - Cursor - p18-voucher-max-discount-cap - 23/12/2026 */}
              <label className="text-[13px]">
                Giảm tối đa (VNĐ)
                <DongInput
                  value={maxDiscountDigits}
                  onValueChange={setMaxDiscountDigits}
                  placeholder="VD: 500.000 (trống = không giới hạn)"
                  className={FIELD}
                />
              </label>
              {/* END - Cursor - p18-voucher-max-discount-cap - 23/12/2026 */}
              {/* START - Cursor - p18-voucher-type2-type4 - 24/12/2026 */}
              {spreadAvailable ? (
                <label className="flex items-center gap-2 text-[13px] font-medium sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={discountOnSpread}
                    onChange={(e) => setDiscountOnSpread(e.target.checked)}
                    className="h-4 w-4 accent-[var(--tlkv-red)]"
                  />
                  GIẢM % CHÊNH LỆCH BÁN RA - MUA VÀO
                </label>
              ) : null}
              {/* END - Cursor - p18-voucher-type2-type4 - 24/12/2026 */}
            </>
          ) : (
            <label className="text-[13px] sm:col-span-2">
              Số tiền giảm cố định (VNĐ) <span className="text-[var(--tlkv-red)]">*</span>
              <DongInput
                value={fixedDigits}
                onValueChange={setFixedDigits}
                placeholder="VD: 450.000"
                className={FIELD}
              />
            </label>
          )}

          {/* START - Cursor - p18-voucher-amount-range - 23/12/2026 */}
          <label className="text-[13px]">
            Giá trị tối thiểu (VNĐ)
            <DongInput
              value={minOrderDigits}
              onValueChange={setMinOrderDigits}
              placeholder="VD: 2.000.000 (trống = không giới hạn)"
              className={FIELD}
            />
          </label>
          <label className="text-[13px]">
            Giá trị tối đa (VNĐ)
            <DongInput
              value={maxOrderDigits}
              onValueChange={setMaxOrderDigits}
              placeholder="VD: 10.000.000 (trống = không giới hạn)"
              className={FIELD}
            />
          </label>
          {/* END - Cursor - p18-voucher-amount-range - 23/12/2026 */}

          <label className="text-[13px]">
            Thời gian bắt đầu <span className="text-[var(--tlkv-red)]">*</span>
            <input
              type="datetime-local"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
              className={FIELD}
              required
            />
          </label>

          <label className="text-[13px]">
            Thời gian kết thúc <span className="text-[var(--tlkv-red)]">*</span>
            <input
              type="datetime-local"
              value={endsAt}
              onChange={(e) => setEndsAt(e.target.value)}
              className={FIELD}
              required
            />
          </label>

          <label className="text-[13px] sm:col-span-2">
            Nội dung / Mô tả
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Mô tả ngắn (không bắt buộc)"
              className={FIELD}
            />
          </label>

          <label className="flex items-center gap-2 text-[13px] sm:col-span-2">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 accent-[var(--tlkv-red)]"
            />
            Kích hoạt voucher
          </label>
        </div>

        <div className="mt-5 flex justify-end gap-2 border-t border-[var(--tlkv-line)] pt-3">
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={pending}
            className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white disabled:opacity-50"
          >
            {pending ? "Đang lưu..." : editing ? "Lưu thay đổi" : "Tạo voucher"}
          </button>
        </div>
      </form>
    </div>
  );
}
