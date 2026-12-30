"use client";

// START - Cursor - P23 - 25/12/2026
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bank, Money, SignOut, UserCircle, WarningCircle } from "@phosphor-icons/react";
import { signOut } from "@/app/login/actions";
import { formatDong } from "@/shared/lib/money";
import { DongNumberInput } from "@/shared/ui/DongInput";
import { openCashFundSession } from "./actions";
import { discrepancyNoteText, formatSignedDong, formatWhen } from "./format";
import type { CashFundState, OwnerOption } from "./types";

type Step = "count" | "owner";

export function CashFundOpeningGate({
  state,
  owners,
  loadedAt,
  onSessionOpened,
}: {
  state: CashFundState;
  owners: OwnerOption[];
  loadedAt: string;
  onSessionOpened?: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [step, setStep] = useState<Step>("count");
  const [countedCash, setCountedCash] = useState<number | null>(null);
  const [countedBank, setCountedBank] = useState<number | null>(null);
  const [ownerId, setOwnerId] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);

  const expectedCash = state.storeCash?.balanceDong ?? 0;
  const expectedBank = state.storeBank?.balanceDong ?? 0;
  const diffCash = countedCash == null ? 0 : countedCash - expectedCash;
  const diffBank = countedBank == null ? 0 : countedBank - expectedBank;
  const countReady = countedCash != null && countedBank != null;

  const filteredOwners = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return owners;
    return owners.filter((o) => `${o.fullName} ${o.email}`.toLowerCase().includes(q));
  }, [owners, query]);
  const owner = owners.find((o) => o.id === ownerId) ?? null;

  function submit() {
    if (!countReady || !ownerId) return;
    setError(null);
    startTransition(async () => {
      const res = await openCashFundSession({
        expectedCashDong: expectedCash,
        expectedBankDong: expectedBank,
        countedCashDong: countedCash,
        countedBankDong: countedBank,
        ownerStaffId: ownerId,
      });
      if (!res.ok) {
        setError(res.message);
        if (/Số dư vừa thay đổi/i.test(res.message)) router.refresh();
        return;
      }
      onSessionOpened?.();
      router.refresh();
    });
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-[rgb(17_24_39/0.45)] p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="fund-gate-title"
        className="flex max-h-[92dvh] w-full max-w-[640px] flex-col overflow-hidden rounded-[12px] bg-white shadow-[0_24px_60px_rgb(31_41_55/0.18)]"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--tlkv-line)] px-6 py-4">
          <div className="min-w-0">
            <h2 id="fund-gate-title" className="text-[17px] font-semibold tracking-tight">
              {state.qtAccount?.name ?? "Quỹ tiền chính"}
            </h2>
            <p className="mt-0.5 text-[12.5px] text-[var(--tlkv-muted)]">
              {step === "count" ? "Bước 1/2: Kiểm kê tiền" : "Bước 2/2: Người sở hữu phiên"}
            </p>
          </div>
          <form action={signOut}>
            <button
              type="submit"
              className="flex h-9 items-center gap-1.5 rounded-lg border border-[var(--tlkv-line)] px-3 text-[12.5px] font-medium hover:bg-[var(--tlkv-bg)]"
            >
              <SignOut size={15} />
              Thoát
            </button>
          </form>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {state.openDiscrepancies.length > 0 ? (
            <ul className="max-h-[28dvh] space-y-1.5 overflow-y-auto">
              {state.openDiscrepancies.map((d) => (
                <li
                  key={d.id}
                  className="flex items-start gap-2 rounded-lg bg-[var(--tlkv-red-soft)] px-3 py-2 text-[13px] font-medium text-[var(--tlkv-red)]"
                >
                  <WarningCircle size={17} weight="fill" className="mt-px shrink-0" />
                  <span>{discrepancyNoteText(d)}</span>
                </li>
              ))}
            </ul>
          ) : null}

          <div className="rounded-[12px] border border-[var(--tlkv-line)]">
            <div className="flex items-baseline justify-between border-b border-[var(--tlkv-line)] px-4 py-2.5">
              <p className="text-[13px] font-semibold">Tồn cuối trên hệ thống</p>
              <p className="text-[12px] text-[var(--tlkv-muted)]">{formatWhen(loadedAt)}</p>
            </div>
            <div className="grid grid-cols-1 divide-y divide-[var(--tlkv-line)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <BalanceCell icon={<Money size={16} />} label="Tiền mặt" value={expectedCash} />
              <BalanceCell icon={<Bank size={16} />} label="Ngân hàng" value={expectedBank} />
              <BalanceCell label="Tổng" value={expectedCash + expectedBank} strong />
            </div>
          </div>

          {step === "count" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <CountField
                label="Tiền mặt thực tế"
                value={countedCash}
                onChange={setCountedCash}
                diff={countedCash == null ? null : diffCash}
              />
              <CountField
                label="Ngân hàng thực tế"
                value={countedBank}
                onChange={setCountedBank}
                diff={countedBank == null ? null : diffBank}
              />
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3 rounded-lg bg-[var(--tlkv-bg)] px-4 py-3 text-[13px]">
                <SummaryLine label="Tiền mặt đếm được" value={countedCash ?? 0} diff={diffCash} />
                <SummaryLine label="Ngân hàng đếm được" value={countedBank ?? 0} diff={diffBank} />
              </div>
              <div className="grid gap-2">
                <label htmlFor="fund-owner-search" className="text-[13px] font-medium">
                  Người sở hữu phiên
                </label>
                <input
                  id="fund-owner-search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Tìm tên hoặc email"
                  className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
                />
                <ul className="max-h-[220px] space-y-1 overflow-y-auto rounded-lg border border-[var(--tlkv-line)] p-1.5">
                  {filteredOwners.map((o) => {
                    const active = o.id === ownerId;
                    return (
                      <li key={o.id}>
                        <button
                          type="button"
                          onClick={() => setOwnerId(o.id)}
                          className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left ${
                            active
                              ? "bg-[var(--tlkv-red-soft)] text-[var(--tlkv-red)]"
                              : "hover:bg-[var(--tlkv-bg)]"
                          }`}
                        >
                          <UserCircle size={20} weight={active ? "fill" : "regular"} className="shrink-0" />
                          <span className="min-w-0">
                            <span className="block truncate text-[13px] font-semibold">{o.fullName}</span>
                            <span className="block truncate text-[12px] text-[var(--tlkv-muted)]">{o.email}</span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                  {filteredOwners.length === 0 ? (
                    <li className="px-2.5 py-4 text-center text-[13px] text-[var(--tlkv-muted)]">
                      Không có nhân viên phù hợp
                    </li>
                  ) : null}
                </ul>
              </div>
            </div>
          )}

          {error ? (
            <p role="alert" className="rounded-lg bg-[var(--tlkv-red-soft)] px-3 py-2 text-[13px] text-[var(--tlkv-red)]">
              {error}
            </p>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--tlkv-line)] px-6 py-3.5">
          {step === "owner" ? (
            <button
              type="button"
              onClick={() => setStep("count")}
              disabled={pending}
              className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium hover:bg-[var(--tlkv-bg)] disabled:opacity-50"
            >
              Quay lại
            </button>
          ) : (
            <span />
          )}
          {step === "count" ? (
            <button
              type="button"
              disabled={!countReady}
              onClick={() => setStep("owner")}
              className="h-10 rounded-lg bg-[var(--tlkv-red)] px-5 text-[13px] font-semibold text-white transition-transform hover:bg-[var(--tlkv-red-hover)] active:scale-[0.98] disabled:opacity-40"
            >
              Tiếp tục
            </button>
          ) : (
            <button
              type="button"
              disabled={!owner || pending}
              onClick={submit}
              className="h-10 rounded-lg bg-[var(--tlkv-red)] px-5 text-[13px] font-semibold text-white transition-transform hover:bg-[var(--tlkv-red-hover)] active:scale-[0.98] disabled:opacity-40"
            >
              {pending ? "Đang mở phiên..." : "Bắt đầu phiên"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function BalanceCell({ // ECO0692_ANHNT - P26 - 28/12/2026
  icon,
  label,
  value,
  strong,
}: {
  icon?: React.ReactNode;
  label: string;
  value: number;
  strong?: boolean;
}) {
  return (
    <div className="px-4 py-3">
      <p className="flex items-center gap-1.5 text-[12px] text-[var(--tlkv-muted)]">
        {icon}
        {label}
      </p>
      <p className={`mt-1 tabular-nums ${strong ? "text-[17px] font-semibold" : "text-[15px] font-semibold"}`}>
        {formatDong(value)}
      </p>
    </div>
  );
}

export function CountField({ // ECO0692_ANHNT - P26 - 28/12/2026
  label,
  value,
  onChange,
  diff,
}: {
  label: string;
  value: number | null;
  onChange: (v: number | null) => void;
  diff: number | null;
}) {
  return (
    <div className="grid gap-2">
      <label className="text-[13px] font-medium">{label}</label>
      <DongNumberInput
        value={value}
        onValueChange={onChange}
        placeholder="0"
        className="h-11 rounded-lg border border-[var(--tlkv-line)] px-3 text-right text-[15px] font-semibold tabular-nums outline-none focus:border-[var(--tlkv-red)]"
      />
      <p
        className={`text-[12.5px] tabular-nums ${
          diff == null ? "text-transparent" : diff === 0 ? "text-[var(--tlkv-green)]" : "text-[var(--tlkv-red)]"
        }`}
      >
        {diff == null ? "-" : diff === 0 ? "Khớp" : `Lệch ${formatSignedDong(diff)} đ`}
      </p>
    </div>
  );
}

function SummaryLine({ label, value, diff }: { label: string; value: number; diff: number }) {
  return (
    <div>
      <p className="text-[12px] text-[var(--tlkv-muted)]">{label}</p>
      <p className="mt-0.5 font-semibold tabular-nums">{formatDong(value)}</p>
      <p className={`text-[12px] tabular-nums ${diff === 0 ? "text-[var(--tlkv-green)]" : "text-[var(--tlkv-red)]"}`}>
        {diff === 0 ? "Khớp" : `Lệch ${formatSignedDong(diff)} đ`}
      </p>
    </div>
  );
}
// END - Cursor - P23 - 25/12/2026
