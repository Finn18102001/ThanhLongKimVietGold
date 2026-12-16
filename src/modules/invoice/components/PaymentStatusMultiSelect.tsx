"use client";

import { useEffect, useRef, useState } from "react";
import { CaretDown, Check } from "@phosphor-icons/react";
import type { PaymentStatusFilter } from "../types";
import { PAYMENT_STATUS_FILTER_LABEL } from "../types";

const OPTIONS: { value: PaymentStatusFilter; label: string }[] = [
  { value: "PAID", label: PAYMENT_STATUS_FILTER_LABEL.PAID },
  { value: "PARTIALLY_PAID", label: PAYMENT_STATUS_FILTER_LABEL.PARTIALLY_PAID },
  { value: "UNPAID", label: PAYMENT_STATUS_FILTER_LABEL.UNPAID },
  { value: "OVERDUE", label: PAYMENT_STATUS_FILTER_LABEL.OVERDUE },
  { value: "VOIDED", label: PAYMENT_STATUS_FILTER_LABEL.VOIDED },
];

/**
 * Multi-select Trạng thái TT with trailing checkmarks (incl. Đã hủy hóa đơn).
 * Empty selection = Tất cả (null filter).
 */
export function PaymentStatusMultiSelect({
  value,
  onChange,
}: {
  value: PaymentStatusFilter[];
  onChange: (next: PaymentStatusFilter[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const selected = new Set(value);
  const label =
    value.length === 0
      ? "Trạng thái TT: Tất cả"
      : value.length === 1
        ? `TT: ${PAYMENT_STATUS_FILTER_LABEL[value[0]]}`
        : `TT: ${value.length} trạng thái`;

  function toggle(status: PaymentStatusFilter) {
    if (selected.has(status)) {
      onChange(value.filter((v) => v !== status));
    } else {
      onChange([...value, status]);
    }
  }

  return (
    <div ref={rootRef} className="relative min-w-0">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Trạng thái thanh toán"
        onClick={() => setOpen((v) => !v)}
        className="flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-left text-[13px] outline-none focus:border-[var(--tlkv-red)]"
      >
        <span className="truncate">{label}</span>
        <CaretDown size={14} className="shrink-0 text-[var(--tlkv-muted)]" />
      </button>
      {open ? (
        <ul
          role="listbox"
          aria-multiselectable
          className="absolute z-30 mt-1 max-h-64 w-full min-w-[14rem] overflow-auto rounded-lg border border-[var(--tlkv-line)] bg-white py-1 shadow-[var(--tlkv-shadow)]"
        >
          <li>
            <button
              type="button"
              role="option"
              aria-selected={value.length === 0}
              onClick={() => {
                onChange([]);
                setOpen(false);
              }}
              className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[13px] hover:bg-[var(--tlkv-bg)]"
            >
              <span>Tất cả</span>
              {value.length === 0 ? (
                <Check size={14} className="shrink-0 text-[var(--tlkv-red)]" weight="bold" />
              ) : null}
            </button>
          </li>
          {OPTIONS.map((opt) => {
            const active = selected.has(opt.value);
            return (
              <li key={opt.value}>
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => toggle(opt.value)}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[13px] hover:bg-[var(--tlkv-bg)]"
                >
                  <span>{opt.label}</span>
                  {active ? (
                    <Check size={14} className="shrink-0 text-[var(--tlkv-red)]" weight="bold" />
                  ) : (
                    <span className="inline-block w-3.5 shrink-0" aria-hidden />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
