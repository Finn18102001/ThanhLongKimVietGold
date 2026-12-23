"use client";

import { useMemo, useState } from "react";
import { MagnifyingGlass, Ticket, X } from "@phosphor-icons/react";
import { formatDong } from "@/shared/lib/money";
import { DongInput } from "@/shared/ui/DongInput";
import {
  computeVoucherMaxDiscount,
  listEligibleGroupsInCart,
  validateActualDiscount,
  type ReconciledVoucherSlot,
  type VoucherCartLine,
  type VoucherSelections,
} from "@/modules/voucher/calculator";
import {
  VOUCHER_APPLY_GROUPS,
  VOUCHER_APPLY_GROUP_LABELS,
  VOUCHER_DISCOUNT_SCOPE_LABELS,
  formatVoucherAmountRange, // Cursor - p18-voucher-amount-range - 23/12/2026
  resolveVoucherGroupFromMetalClass,
  type AppliedSaleVoucherInput,
  type VoucherApplyGroup,
  type VoucherRecord,
} from "@/modules/voucher/types";

export type ReconciledVoucherSlots = Partial<Record<VoucherApplyGroup, ReconciledVoucherSlot>>;

export function toAppliedSaleVoucherInputs(slots: ReconciledVoucherSlots): AppliedSaleVoucherInput[] {
  const out: AppliedSaleVoucherInput[] = [];
  for (const group of VOUCHER_APPLY_GROUPS) {
    const slot = slots[group];
    if (!slot) continue;
    out.push({
      voucher_id: slot.voucher.id,
      target_sku_id: slot.voucher.discountScope === "ORDER_TOTAL" ? null : slot.targetSkuId,
      actual_discount_dong: slot.actualDiscountDong,
    });
  }
  return out;
}

export function voucherValueLabel(
  voucher: Pick<VoucherRecord, "discountType" | "discountValue"> &
    Partial<Pick<VoucherRecord, "maxDiscountAmountDong">>,
): string {
  if (voucher.discountType === "PERCENT") {
    return voucher.maxDiscountAmountDong != null
      ? `-${voucher.discountValue}% (tối đa ${formatDong(voucher.maxDiscountAmountDong)})`
      : `-${voucher.discountValue}%`;
  }
  return `-${formatDong(voucher.discountValue)}`;
}

/** Lỗi chặn thanh toán (voucher không còn hợp lệ trên giỏ hiện tại). */
export function voucherSlotsBlockingError(slots: ReconciledVoucherSlots): string | null {
  for (const group of VOUCHER_APPLY_GROUPS) {
    const slot = slots[group];
    if (slot && !slot.computation.eligible) {
      return `Voucher ${slot.voucher.code}: ${slot.computation.reason ?? "không áp dụng được."}`;
    }
    if (slot?.inputError) {
      return `Voucher ${slot.voucher.code}: ${slot.inputError}`;
    }
  }
  return null;
}

export function PosVoucherPanel({
  activeVouchers,
  loading,
  loadError,
  onReload,
  cartLines,
  selections,
  slots,
  onChange,
}: {
  activeVouchers: VoucherRecord[];
  loading: boolean;
  loadError: string | null;
  onReload: () => void;
  cartLines: VoucherCartLine[];
  selections: VoucherSelections;
  slots: ReconciledVoucherSlots;
  onChange: (next: VoucherSelections) => void;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [drafts, setDrafts] = useState<Partial<Record<VoucherApplyGroup, string>>>({});

  const eligibleGroups = useMemo(() => listEligibleGroupsInCart(cartLines), [cartLines]);

  const matching = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeVouchers.filter((voucher) => {
      if (!eligibleGroups.has(voucher.applyGroup)) return false;
      if (!q) return true;
      return voucher.code.toLowerCase().includes(q) || voucher.name.toLowerCase().includes(q);
    });
  }, [activeVouchers, eligibleGroups, search]);

  if (eligibleGroups.size === 0) return null;

  function clearGroupState(group: VoucherApplyGroup) {
    setDrafts((prev) => ({ ...prev, [group]: undefined }));
  }

  function selectVoucher(voucher: VoucherRecord) {
    const firstLine = cartLines.find(
      (line) =>
        line.quantity > 0 && resolveVoucherGroupFromMetalClass(line.metalClass) === voucher.applyGroup,
    );
    clearGroupState(voucher.applyGroup);
    onChange({
      ...selections,
      [voucher.applyGroup]: {
        voucher,
        targetSkuId: voucher.discountScope === "ORDER_TOTAL" ? null : (firstLine?.skuId ?? null),
        actualDiscountDong: 0,
        followMax: true,
      },
    });
    setPickerOpen(false);
    setSearch("");
  }

  function removeVoucher(group: VoucherApplyGroup) {
    clearGroupState(group);
    const next = { ...selections };
    delete next[group];
    onChange(next);
  }

  function changeTarget(group: VoucherApplyGroup, targetSkuId: string) {
    const slot = selections[group];
    if (!slot) return;
    clearGroupState(group);
    onChange({ ...selections, [group]: { ...slot, targetSkuId, followMax: true, inputError: null } });
  }

  function editActual(group: VoucherApplyGroup, digits: string) {
    const slot = slots[group];
    const raw = selections[group];
    if (!slot || !raw) return;
    setDrafts((prev) => ({ ...prev, [group]: digits }));
    const parsed = digits === "" ? 0 : Number(digits);
    const max = computeVoucherMaxDiscount(slot.voucher, cartLines, slot.targetSkuId).maxDiscountDong;
    const check = validateActualDiscount(parsed, max);
    onChange({
      ...selections,
      [group]: check.ok
        ? { ...raw, actualDiscountDong: check.value, followMax: check.value === max, inputError: null }
        : { ...raw, inputError: check.message },
    });
  }

  function settleActualDraft(group: VoucherApplyGroup) {
    if (!selections[group]?.inputError) clearGroupState(group);
  }

  const selectedGroups = VOUCHER_APPLY_GROUPS.filter((group) => slots[group]);

  return (
    <div className="px-4 py-3">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-1.5 text-[12px] font-semibold">
          <Ticket size={15} className="text-[var(--tlkv-red)]" />
          Voucher
        </p>
        <button
          type="button"
          aria-expanded={pickerOpen}
          onClick={() => setPickerOpen((open) => !open)}
          className="text-[12px] font-medium text-[var(--tlkv-red)]"
        >
          {pickerOpen ? "Đóng" : "+ Chọn voucher"}
        </button>
      </div>

      {pickerOpen ? (
        <div className="mt-2 rounded-lg border border-[var(--tlkv-line)] bg-white p-2">
          <label className="relative block">
            <span className="sr-only">Tìm voucher</span>
            <MagnifyingGlass
              size={14}
              className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[var(--tlkv-muted)]"
            />
            <input
              autoFocus
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Mã hoặc tên chương trình"
              className="h-8 w-full rounded-md border border-[var(--tlkv-line)] pr-2 pl-8 text-[12px] outline-none focus:border-[var(--tlkv-red)]"
            />
          </label>

          {loading ? (
            <div className="mt-2 space-y-1.5" aria-busy="true">
              <div className="h-10 animate-pulse rounded-md bg-[var(--tlkv-bg)]" />
              <div className="h-10 animate-pulse rounded-md bg-[var(--tlkv-bg)]" />
            </div>
          ) : loadError ? (
            <div role="alert" className="mt-2 flex items-center justify-between gap-2 text-[12px]">
              <span className="text-[var(--tlkv-red)]">{loadError}</span>
              <button
                type="button"
                onClick={onReload}
                className="h-7 shrink-0 rounded-md border border-[var(--tlkv-line)] px-2 font-medium"
              >
                Tải lại
              </button>
            </div>
          ) : matching.length === 0 ? (
            <p className="mt-2 px-1 py-2 text-[12px] text-[var(--tlkv-muted)]">Không có voucher phù hợp.</p>
          ) : (
            <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto">
              {matching.map((voucher) => {
                const applied = slots[voucher.applyGroup]?.voucher.id === voucher.id;
                // START - Cursor - p18-voucher-amount-range - 23/12/2026
                const rangeLabel = formatVoucherAmountRange(voucher, formatDong);
                const firstLine = cartLines.find(
                  (line) =>
                    line.quantity > 0 &&
                    resolveVoucherGroupFromMetalClass(line.metalClass) === voucher.applyGroup,
                );
                const previewCheck = computeVoucherMaxDiscount(
                  voucher,
                  cartLines,
                  voucher.discountScope === "ORDER_TOTAL" ? null : (firstLine?.skuId ?? null),
                );
                const disabledByRule = !previewCheck.eligible && !applied;
                // END - Cursor - p18-voucher-amount-range - 23/12/2026
                return (
                  <li key={voucher.id}>
                    <button
                      type="button"
                      disabled={disabledByRule}
                      onClick={() => selectVoucher(voucher)}
                      className={`flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left transition-colors active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-55 ${
                        applied
                          ? "border-[var(--tlkv-red)] bg-[var(--tlkv-red-soft)]/50"
                          : "border-[var(--tlkv-line)] hover:border-[var(--tlkv-red)]/50 hover:bg-[var(--tlkv-bg)]"
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-[12px]">
                          <span className="font-mono font-semibold">{voucher.code}</span>{" "}
                          {voucher.name}
                        </span>
                        <span className="block text-[11px] text-[var(--tlkv-muted)]">
                          {VOUCHER_APPLY_GROUP_LABELS[voucher.applyGroup]} ·{" "}
                          {VOUCHER_DISCOUNT_SCOPE_LABELS[voucher.discountScope]}
                          {rangeLabel ? ` · ${rangeLabel}` : ""}
                        </span>
                        {disabledByRule && previewCheck.reason ? (
                          <span className="block text-[10.5px] text-[var(--tlkv-red)]">
                            {previewCheck.reason}
                          </span>
                        ) : null}
                      </span>
                      <span className="shrink-0 text-right text-[12px] font-semibold text-[var(--tlkv-red)]">
                        {voucherValueLabel(voucher)}
                        {applied ? (
                          <span className="block text-[10.5px] font-medium text-[var(--tlkv-muted)]">
                            Đang áp dụng
                          </span>
                        ) : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}

      {selectedGroups.length > 0 ? (
        <ul className="mt-2 space-y-2">
          {selectedGroups.map((group) => {
            const slot = slots[group]!;
            const groupLines = cartLines.filter(
              (line) => line.quantity > 0 && resolveVoucherGroupFromMetalClass(line.metalClass) === group,
            );
            const inputId = `voucher-actual-${group}`;
            const errorId = `${inputId}-error`;
            const error = slot.inputError ?? null;
            return (
              <li key={group} className="rounded-lg border border-[var(--tlkv-line)] bg-white p-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[12.5px]">
                      <span className="font-mono font-semibold">{slot.voucher.code}</span>{" "}
                      <span className="text-[var(--tlkv-text)]">{slot.voucher.name}</span>
                    </p>
                    <p className="text-[11px] text-[var(--tlkv-muted)]">
                      {VOUCHER_APPLY_GROUP_LABELS[group]} ·{" "}
                      {VOUCHER_DISCOUNT_SCOPE_LABELS[slot.voucher.discountScope]} ·{" "}
                      {voucherValueLabel(slot.voucher)}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Bỏ voucher ${slot.voucher.code}`}
                    onClick={() => removeVoucher(group)}
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--tlkv-muted)] hover:bg-[var(--tlkv-bg)] hover:text-[var(--tlkv-red)]"
                  >
                    <X size={13} />
                  </button>
                </div>

                {slot.voucher.discountScope !== "ORDER_TOTAL" ? (
                  <label className="mt-1.5 block text-[12.1px] text-[var(--tlkv-muted)]">
                    Sản phẩm áp dụng
                    <select
                      value={slot.targetSkuId ?? ""}
                      onChange={(event) => changeTarget(group, event.target.value)}
                      className="mt-0.5 h-8 w-full rounded-md border border-[var(--tlkv-line)] bg-white px-2 text-[12px] text-[var(--tlkv-text)] outline-none focus:border-[var(--tlkv-red)]"
                    >
                      {groupLines.map((line) => (
                        <option key={line.skuId} value={line.skuId}>
                          {line.sku} · {line.name} (SL {line.quantity})
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}

                {slot.computation.eligible ? (
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    <div className="text-[12.1px] text-[var(--tlkv-muted)]">
                      Mức tối đa
                      <p className="mt-0.5 flex h-8 items-center text-[13px] font-semibold text-[var(--tlkv-text)] tabular-nums">
                        {formatDong(slot.computation.maxDiscountDong)}
                      </p>
                    </div>
                    <label htmlFor={inputId} className="block text-[12.1px] text-[var(--tlkv-muted)]">
                      Giảm thực tế (VND)
                      <DongInput
                        id={inputId}
                        value={drafts[group] ?? String(slot.actualDiscountDong)}
                        onValueChange={(digits) => editActual(group, digits)}
                        onBlur={() => settleActualDraft(group)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            settleActualDraft(group);
                          }
                        }}
                        aria-invalid={Boolean(error)}
                        aria-describedby={error ? errorId : undefined}
                        className={`mt-0.5 h-8 w-full rounded-md border px-2 text-right text-[13px] font-semibold text-[var(--tlkv-text)] tabular-nums outline-none ${
                          error
                            ? "border-[var(--tlkv-red)]"
                            : "border-[var(--tlkv-line)] focus:border-[var(--tlkv-red)]"
                        }`}
                      />
                    </label>
                  </div>
                ) : (
                  <p role="alert" className="mt-1.5 text-[12px] font-medium text-[var(--tlkv-red)]">
                    {slot.computation.reason}
                  </p>
                )}

                {error ? (
                  <p id={errorId} role="alert" className="mt-1 text-[12px] font-medium text-[var(--tlkv-red)]">
                    {error}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
