"use client";

import { useMemo, useState } from "react";
import { MagnifyingGlass, Ticket, X } from "@phosphor-icons/react";
import { formatDong } from "@/shared/lib/money";

export type BuybackVoucherChoice = {
  id: string;
  code: string;
  name: string;
  discountValue: number;
  buybackAmountDong: number;
};

export function PurchaseBuybackVoucherPanel({
  vouchers,
  voucherId,
  onVoucherId,
  disabled = false,
}: {
  vouchers: BuybackVoucherChoice[];
  voucherId: string;
  onVoucherId: (value: string) => void;
  disabled?: boolean;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [search, setSearch] = useState("");
  const selected = vouchers.find((voucher) => voucher.id === voucherId) ?? null;

  const matching = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return vouchers;
    return vouchers.filter(
      (voucher) =>
        voucher.code.toLowerCase().includes(q) || voucher.name.toLowerCase().includes(q),
    );
  }, [search, vouchers]);

  return (
    <div>
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-1.5 text-[12px] font-semibold">
          <Ticket size={15} className="text-[var(--tlkv-red)]" />
          Voucher
        </p>
        <button
          type="button"
          aria-expanded={pickerOpen}
          disabled={disabled}
          onClick={() => setPickerOpen((open) => !open)}
          className="text-[12px] font-medium text-[var(--tlkv-red)] disabled:opacity-40"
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
          {matching.length === 0 ? (
            <p className="mt-2 px-1 py-2 text-[12px] text-[var(--tlkv-muted)]">Không có voucher phù hợp.</p>
          ) : (
            <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto">
              {matching.map((voucher) => {
                const applied = voucher.id === voucherId;
                return (
                  <li key={voucher.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onVoucherId(voucher.id);
                        setPickerOpen(false);
                        setSearch("");
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left transition-colors active:scale-[0.99] ${
                        applied
                          ? "border-[var(--tlkv-red)] bg-[var(--tlkv-red-soft)]/50"
                          : "border-[var(--tlkv-line)] hover:border-[var(--tlkv-red)]/50 hover:bg-[var(--tlkv-bg)]"
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-[12px]">
                          <span className="font-mono font-semibold">{voucher.code}</span> {voucher.name}
                        </span>
                        <span className="block text-[11px] text-[var(--tlkv-muted)]">
                          Trả khách {formatDong(voucher.buybackAmountDong)}
                        </span>
                      </span>
                      <span className="shrink-0 text-right text-[12px] font-semibold text-[var(--tlkv-red)]">
                        {voucher.discountValue}%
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

      {selected ? (
        <div className="mt-2 rounded-lg border border-[var(--tlkv-line)] bg-white p-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-[12.5px]">
                <span className="font-mono font-semibold">{selected.code}</span>{" "}
                <span className="text-[var(--tlkv-text)]">{selected.name}</span>
              </p>
              <p className="text-[11px] text-[var(--tlkv-muted)]">
                {selected.discountValue}% · Trả khách {formatDong(selected.buybackAmountDong)}
              </p>
            </div>
            <button
              type="button"
              aria-label={`Bỏ voucher ${selected.code}`}
              onClick={() => onVoucherId("")}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--tlkv-muted)] hover:bg-[var(--tlkv-bg)] hover:text-[var(--tlkv-red)]"
            >
              <X size={13} />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
