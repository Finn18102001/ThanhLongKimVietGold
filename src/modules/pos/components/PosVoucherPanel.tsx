"use client";

import { useMemo, useState } from "react";
import { MagnifyingGlass, Ticket, X } from "@phosphor-icons/react";
import { formatDong } from "@/shared/lib/money";
import { DongInput } from "@/shared/ui/DongInput";
import {
  computeVoucherItemDiscount, // Cursor - p18-voucher-type2-type4 - 24/12/2026
  computeVoucherMaxDiscount,
  defaultLaborTargetSkuId, // Cursor - p18-voucher-stack-scope - 26/12/2026
  listEligibleGroupsInCart,
  listVoucherCandidateLines, // Cursor - p18-voucher-type2-type4 - 24/12/2026
  validateActualDiscount,
  validateItemActualDiscount, // Cursor - p18-voucher-type2-type4 - 24/12/2026
  type ReconciledVoucherSlot,
  type VoucherCartLine,
  type VoucherItemSelection, // Cursor - p18-voucher-type2-type4 - 24/12/2026
  type VoucherSelections,
} from "@/modules/voucher/calculator";
import {
  VOUCHER_APPLY_GROUP_LABELS,
  VOUCHER_DISCOUNT_SCOPE_LABELS,
  formatVoucherAmountRange, // Cursor - p18-voucher-amount-range - 23/12/2026
  isMultiItemVoucherScope, // Cursor - p18-voucher-type2-type4 - 24/12/2026
  isSpreadVoucher, // Cursor - p18-voucher-type2-type4 - 24/12/2026
  resolveVoucherGroupFromMetalClass,
  voucherSlotKey, // Cursor - p18-voucher-stack-scope - 26/12/2026
  type AppliedSaleVoucherInput,
  type VoucherApplyGroup,
  type VoucherRecord,
} from "@/modules/voucher/types";

export type ReconciledVoucherSlots = Record<string, ReconciledVoucherSlot>;

function orderedSlots(slots: ReconciledVoucherSlots): ReconciledVoucherSlot[] {
  return Object.values(slots);
}

export function toAppliedSaleVoucherInputs(slots: ReconciledVoucherSlots): AppliedSaleVoucherInput[] {
  const out: AppliedSaleVoucherInput[] = [];
  for (const slot of orderedSlots(slots)) {
    if (!slot) continue;
    // START - Cursor - p18-voucher-type2-type4 - 24/12/2026
    if (isMultiItemVoucherScope(slot.voucher.discountScope)) {
      out.push({
        voucher_id: slot.voucher.id,
        target_sku_id: null,
        actual_discount_dong: slot.actualDiscountDong,
        items: (slot.itemResults ?? []).map((item) => ({
          target_sku_id: item.skuId,
          actual_discount_dong: item.actualDiscountDong,
        })),
      });
      continue;
    }
    // END - Cursor - p18-voucher-type2-type4 - 24/12/2026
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
    Partial<Pick<VoucherRecord, "maxDiscountAmountDong" | "discountScope" | "discountOnSpread">>, // Cursor - p18-voucher-type2-type4 - 24/12/2026
): string {
  if (voucher.discountType === "PERCENT") {
    // START - Cursor - p18-voucher-type2-type4 - 24/12/2026
    const percent =
      voucher.discountScope && isSpreadVoucher({ ...voucher, discountScope: voucher.discountScope })
        ? `-${voucher.discountValue}% chênh lệch`
        : `-${voucher.discountValue}%`;
    return voucher.maxDiscountAmountDong != null
      ? `${percent} (tối đa ${formatDong(voucher.maxDiscountAmountDong)})`
      : percent;
    // END - Cursor - p18-voucher-type2-type4 - 24/12/2026
  }
  return `-${formatDong(voucher.discountValue)}`;
}

/** Lỗi chặn thanh toán (voucher không còn hợp lệ trên giỏ hiện tại). */
export function voucherSlotsBlockingError(slots: ReconciledVoucherSlots): string | null {
  for (const slot of orderedSlots(slots)) {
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
  const [drafts, setDrafts] = useState<Partial<Record<string, string>>>({}); // Cursor - p18-voucher-type2-type4 - 24/12/2026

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

  // START - Cursor - p18-voucher-type2-type4 - 24/12/2026
  function itemDraftKey(slotKey: string, skuId: string) {
    return `${slotKey}:${skuId}`;
  }

  function clearSlotState(slotKey: string) {
    setDrafts((prev) => {
      const next: Partial<Record<string, string>> = {};
      for (const [key, value] of Object.entries(prev)) {
        if (key !== slotKey && !key.startsWith(`${slotKey}:`)) next[key] = value;
      }
      return next;
    });
  }

  function selectVoucher(voucher: VoucherRecord) {
    const multiItem = isMultiItemVoucherScope(voucher.discountScope);
    const slotKey = voucherSlotKey(voucher.applyGroup, voucher.discountScope);
    const laborTarget =
      voucher.discountScope === "ITEM_LABOR_FEE" ? defaultLaborTargetSkuId(voucher, cartLines) : null;
    clearSlotState(slotKey);
    onChange({
      ...selections,
      [slotKey]: {
        voucher,
        targetSkuId:
          voucher.discountScope === "ORDER_TOTAL" || multiItem ? null : laborTarget,
        actualDiscountDong: 0,
        followMax: true,
        items: undefined,
      },
    });
  // END - Cursor - p18-voucher-type2-type4 - 24/12/2026
    setSearch("");
  }

  function removeVoucher(slotKey: string) {
    clearSlotState(slotKey);
    const next = { ...selections };
    delete next[slotKey];
    onChange(next);
  }

  function changeTarget(slotKey: string, targetSkuId: string) {
    const slot = selections[slotKey];
    if (!slot) return;
    clearSlotState(slotKey);
    onChange({ ...selections, [slotKey]: { ...slot, targetSkuId, followMax: true, inputError: null } });
  }

  function editActual(slotKey: string, digits: string) {
    const slot = slots[slotKey];
    const raw = selections[slotKey];
    if (!slot || !raw) return;
    setDrafts((prev) => ({ ...prev, [slotKey]: digits }));
    const parsed = digits === "" ? 0 : Number(digits);
    const max = computeVoucherMaxDiscount(slot.voucher, cartLines, slot.targetSkuId).maxDiscountDong;
    const check = validateActualDiscount(parsed, max);
    onChange({
      ...selections,
      [slotKey]: check.ok
        ? { ...raw, actualDiscountDong: check.value, followMax: check.value === max, inputError: null }
        : { ...raw, inputError: check.message },
    });
  }

  function settleActualDraft(slotKey: string) {
    if (!selections[slotKey]?.inputError) clearSlotState(slotKey);
  }

  // START - Cursor - p18-voucher-type2-type4 - 24/12/2026
  function toggleItem(slotKey: string, skuId: string, checked: boolean) {
    const raw = selections[slotKey];
    if (!raw) return;
    const current: VoucherItemSelection[] = slots[slotKey]?.items ?? [];
    const items = checked
      ? [...current.filter((item) => item.skuId !== skuId), { skuId, actualDiscountDong: 0, followMax: true }]
      : current.filter((item) => item.skuId !== skuId);
    setDrafts((prev) => ({ ...prev, [itemDraftKey(slotKey, skuId)]: undefined }));
    onChange({ ...selections, [slotKey]: { ...raw, items } });
  }

  function editItemActual(slotKey: string, line: VoucherCartLine, digits: string) {
    const raw = selections[slotKey];
    const slot = slots[slotKey];
    if (!raw || !slot) return;
    setDrafts((prev) => ({ ...prev, [itemDraftKey(slotKey, line.skuId)]: digits }));
    const parsed = digits === "" ? 0 : Number(digits);
    const max = computeVoucherItemDiscount(slot.voucher, line).maxDiscountDong;
    const check = validateItemActualDiscount(parsed, max);
    const items = (slot.items ?? []).map((item) => {
      if (item.skuId !== line.skuId) return item;
      return check.ok
        ? { ...item, actualDiscountDong: check.value, followMax: check.value === max, inputError: null }
        : { ...item, inputError: check.message };
    });
    onChange({ ...selections, [slotKey]: { ...raw, items } });
  }

  function settleItemDraft(slotKey: string, skuId: string) {
    const item = slots[slotKey]?.items?.find((entry) => entry.skuId === skuId);
    if (!item?.inputError) {
      setDrafts((prev) => ({ ...prev, [itemDraftKey(slotKey, skuId)]: undefined }));
    }
  }
  // END - Cursor - p18-voucher-type2-type4 - 24/12/2026

  const selectedSlots = orderedSlots(slots);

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
                const slotKey = voucherSlotKey(voucher.applyGroup, voucher.discountScope);
                const applied = slots[slotKey]?.voucher.id === voucher.id;
                // START - Cursor - p18-voucher-amount-range - 23/12/2026
                const rangeLabel = formatVoucherAmountRange(voucher, formatDong);
                const previewTarget =
                  voucher.discountScope === "ITEM_LABOR_FEE"
                    ? defaultLaborTargetSkuId(voucher, cartLines)
                    : null;
                const previewCheck = computeVoucherMaxDiscount(
                  voucher,
                  cartLines,
                  voucher.discountScope === "ORDER_TOTAL" || isMultiItemVoucherScope(voucher.discountScope)
                    ? null
                    : previewTarget, // Cursor - p18-voucher-stack-scope - 26/12/2026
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

      {selectedSlots.length > 0 ? (
        <ul className="mt-2 space-y-2">
          {selectedSlots.map((slot) => {
            const group = slot.voucher.applyGroup;
            const slotKey = voucherSlotKey(group, slot.voucher.discountScope);
            const groupLines = cartLines.filter(
              (line) => line.quantity > 0 && resolveVoucherGroupFromMetalClass(line.metalClass) === group,
            );
            const inputId = `voucher-actual-${slotKey}`;
            const errorId = `${inputId}-error`;
            // START - Cursor - p18-voucher-type2-type4 - 24/12/2026
            const multiItem = isMultiItemVoucherScope(slot.voucher.discountScope);
            const error = multiItem ? null : (slot.inputError ?? null);
            const candidateLines = multiItem ? listVoucherCandidateLines(slot.voucher, cartLines) : [];
            const selectedItems = new Map((slot.itemResults ?? []).map((item) => [item.skuId, item]));
            // END - Cursor - p18-voucher-type2-type4 - 24/12/2026
            return (
              <li key={slotKey} className="rounded-lg border border-[var(--tlkv-line)] bg-white p-2">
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
                    onClick={() => removeVoucher(slotKey)}
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--tlkv-muted)] hover:bg-[var(--tlkv-bg)] hover:text-[var(--tlkv-red)]"
                  >
                    <X size={13} />
                  </button>
                </div>

                {/* START - Cursor - p18-voucher-type2-type4 - 24/12/2026 */}
                {multiItem && candidateLines.length > 0 ? (
                  <fieldset className="mt-1.5 min-w-0">
                    <legend className="text-[12.1px] text-[var(--tlkv-muted)]">Sản phẩm áp dụng</legend>
                    <ul className="mt-1 space-y-1">
                      {candidateLines.map((line) => {
                        const selected = selectedItems.get(line.skuId);
                        const itemCalc = selected?.computation ?? computeVoucherItemDiscount(slot.voucher, line);
                        const itemInputId = `voucher-item-${slotKey}-${line.skuId}`;
                        const itemErrorId = `${itemInputId}-error`;
                        const itemError = selected?.inputError ?? null;
                        return (
                          <li
                            key={line.skuId}
                            className={`rounded-md border px-2 py-1.5 transition-colors ${
                              selected
                                ? "border-[var(--tlkv-red)]/40 bg-[var(--tlkv-red-soft)]/30"
                                : "border-[var(--tlkv-line)]"
                            }`}
                          >
                            <div className="flex items-start gap-2">
                              <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2 has-[:disabled]:cursor-not-allowed">
                                <input
                                  type="checkbox"
                                  checked={Boolean(selected)}
                                  disabled={!itemCalc.eligible}
                                  onChange={(event) => toggleItem(slotKey, line.skuId, event.target.checked)}
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--tlkv-red)]"
                                />
                                <span className="min-w-0">
                                  <span className="block break-words text-[12px] leading-snug text-[var(--tlkv-text)]">
                                    <span className="font-mono">{line.sku}</span> {line.name}
                                  </span>
                                  <span
                                    className={`block text-[11px] tabular-nums ${
                                      itemCalc.eligible ? "text-[var(--tlkv-muted)]" : "text-[var(--tlkv-red)]"
                                    }`}
                                  >
                                    {itemCalc.eligible
                                      ? itemCalc.spreadAmountDong != null
                                        ? `Chênh lệch ${formatDong(itemCalc.spreadAmountDong)} · Tối đa ${formatDong(itemCalc.maxDiscountDong)}`
                                        : `Tối đa ${formatDong(itemCalc.maxDiscountDong)}`
                                      : itemCalc.reason}
                                  </span>
                                </span>
                              </label>
                              {selected ? (
                                <label htmlFor={itemInputId} className="shrink-0 text-[11px] text-[var(--tlkv-muted)]">
                                  <span className="sr-only">Giảm thực tế {line.sku} (VND)</span>
                                  <DongInput
                                    id={itemInputId}
                                    value={drafts[itemDraftKey(slotKey, line.skuId)] ?? String(selected.actualDiscountDong)}
                                    onValueChange={(digits) => editItemActual(slotKey, line, digits)}
                                    onBlur={() => settleItemDraft(slotKey, line.skuId)}
                                    onKeyDown={(event) => {
                                      if (event.key === "Enter") {
                                        event.preventDefault();
                                        settleItemDraft(slotKey, line.skuId);
                                      }
                                    }}
                                    aria-invalid={Boolean(itemError)}
                                    aria-describedby={itemError ? itemErrorId : undefined}
                                    className={`h-7 w-28 rounded-md border bg-white px-2 text-right text-[12.5px] font-semibold text-[var(--tlkv-text)] tabular-nums outline-none ${
                                      itemError
                                        ? "border-[var(--tlkv-red)]"
                                        : "border-[var(--tlkv-line)] focus:border-[var(--tlkv-red)]"
                                    }`}
                                  />
                                </label>
                              ) : null}
                            </div>
                            {itemError ? (
                              <p
                                id={itemErrorId}
                                role="alert"
                                className="mt-1 text-[11.5px] font-medium text-[var(--tlkv-red)]"
                              >
                                {itemError}
                              </p>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                    {slot.computation.eligible ? (
                      <p className="mt-1.5 flex justify-between text-[12px] text-[var(--tlkv-muted)]">
                        Tổng giảm
                        <span className="font-semibold text-[var(--tlkv-text)] tabular-nums">
                          {formatDong(slot.actualDiscountDong)}
                        </span>
                      </p>
                    ) : null}
                  </fieldset>
                ) : null}
                {/* END - Cursor - p18-voucher-type2-type4 - 24/12/2026 */}

                {slot.voucher.discountScope !== "ORDER_TOTAL" && !multiItem ? ( // Cursor - p18-voucher-type2-type4 - 24/12/2026
                  <label className="mt-1.5 block text-[12.1px] text-[var(--tlkv-muted)]">
                    Sản phẩm áp dụng
                    <select
                      value={slot.targetSkuId ?? ""}
                      onChange={(event) => changeTarget(slotKey, event.target.value)}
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

                {multiItem ? (
                  !slot.computation.eligible ? (
                    <p role="alert" className="mt-1.5 text-[12px] font-medium text-[var(--tlkv-red)]">
                      {slot.computation.reason}
                    </p>
                  ) : null
                ) : slot.computation.eligible ? ( // Cursor - p18-voucher-type2-type4 - 24/12/2026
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
                        value={drafts[slotKey] ?? String(slot.actualDiscountDong)}
                        onValueChange={(digits) => editActual(slotKey, digits)}
                        onBlur={() => settleActualDraft(slotKey)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            settleActualDraft(slotKey);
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
