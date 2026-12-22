"use client";

import type { ReceiveMetalKind } from "../priceLink";

/**
 * Reading this as: POS admin receive metal switch for TLKV staff,
 * matching existing --tlkv-* tab buttons (not a marketing landing).
 */
export function ReceiveMetalTabs({
  value,
  onChange,
  includeAccessory = false,
}: {
  value: ReceiveMetalKind;
  onChange: (next: ReceiveMetalKind) => void;
  includeAccessory?: boolean;
}) {
  const options = includeAccessory
    ? ([
        { value: "gold" as const, label: "Nhập vàng" },
        { value: "silver" as const, label: "Nhập bạc" },
        { value: "accessory" as const, label: "Nhập sản phẩm phụ" },
      ] as const)
    : ([
        { value: "gold" as const, label: "Nhập vàng" },
        { value: "silver" as const, label: "Nhập bạc" },
      ] as const);

  return (
    <div
      className={`grid gap-1.5 ${includeAccessory ? "grid-cols-3 sm:max-w-xl" : "grid-cols-2 sm:max-w-md"}`}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={`h-9 rounded-lg text-[12px] font-semibold active:scale-[0.98] ${
            value === option.value
              ? "bg-[var(--tlkv-red)] text-white"
              : "border border-[var(--tlkv-line)]"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
