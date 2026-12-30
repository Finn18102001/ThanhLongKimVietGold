"use client";

// START - Cursor - P24 - 26/12/2026
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { SignOut, UserCircle, WarningCircle } from "@phosphor-icons/react";
import { signOut } from "@/app/login/actions";
import { loadGoldFundOpeningDetail, openGoldFundSession } from "./actions";
import { formatSignedQty, formatWhen, goldDiscrepancyNote, GROUP_LABEL } from "./format";
import type { GoldFundState, GoldOpeningDetailItem, GoldOwnerOption } from "./types";

type Step = "count" | "owner";

export function GoldFundOpeningGate({
  state,
  owners,
  loadedAt,
  onSessionOpened,
}: {
  state: GoldFundState;
  owners: GoldOwnerOption[];
  loadedAt: string;
  onSessionOpened?: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [step, setStep] = useState<Step>("count");
  const [countedJewelry, setCountedJewelry] = useState<number | null>(null);
  const [countedInvestment, setCountedInvestment] = useState<number | null>(null);
  const [countedOther, setCountedOther] = useState<number | null>(null);
  const [ownerId, setOwnerId] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detail, setDetail] = useState<GoldOpeningDetailItem[] | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  const yesterday = state.yesterday ?? { jewelry: 0, investment: 0, other: 0, total: 0 };
  const system = state.system ?? { jewelry: 0, investment: 0, other: 0, total: 0 };
  const countReady = countedJewelry != null && countedInvestment != null && countedOther != null;
  const diffJewelry = countedJewelry == null ? 0 : countedJewelry - system.jewelry;
  const diffInvestment = countedInvestment == null ? 0 : countedInvestment - system.investment;
  const diffOther = countedOther == null ? 0 : countedOther - system.other;

  const filteredOwners = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return owners;
    return owners.filter((o) => `${o.fullName} ${o.email}`.toLowerCase().includes(q));
  }, [owners, query]);
  const owner = owners.find((o) => o.id === ownerId) ?? null;

  function openDetail() {
    setDetailError(null);
    setDetailOpen(true);
    startTransition(async () => {
      const res = await loadGoldFundOpeningDetail();
      if (!res.ok) {
        setDetailError(res.message);
        return;
      }
      setDetail(res.data);
    });
  }

  function submit() {
    if (!countReady || !ownerId) return;
    setError(null);
    startTransition(async () => {
      const res = await openGoldFundSession({
        countedJewelry: countedJewelry ?? 0,
        countedInvestment: countedInvestment ?? 0,
        countedOther: countedOther ?? 0,
        ownerStaffId: ownerId,
      });
      if (!res.ok) {
        setError(res.message);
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
        aria-labelledby="gold-fund-gate-title"
        className="flex max-h-[92dvh] w-full max-w-[720px] flex-col overflow-hidden rounded-[12px] bg-white shadow-[0_24px_60px_rgb(31_41_55/0.18)]"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--tlkv-line)] px-6 py-4">
          <div className="min-w-0">
            <h2 id="gold-fund-gate-title" className="text-[17px] font-semibold tracking-tight">
              {state.account?.name ?? "Quỹ vàng chính"}
            </h2>
            <p className="mt-0.5 text-[12.5px] text-[var(--tlkv-muted)]">
              {step === "count" ? "Bước 1/2: Kiểm kê vàng" : "Bước 2/2: Người sở hữu phiên"}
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
                  <span>{goldDiscrepancyNote(d)}</span>
                </li>
              ))}
            </ul>
          ) : null}

          <div className="rounded-[12px] border border-[var(--tlkv-line)]">
            <div className="flex items-baseline justify-between border-b border-[var(--tlkv-line)] px-4 py-2.5">
              <p className="text-[13px] font-semibold">Tồn cuối ngày hôm qua</p>
              <p className="text-[12px] text-[var(--tlkv-muted)]">{formatWhen(loadedAt)}</p>
            </div>
            <div className="grid grid-cols-2 divide-x divide-y divide-[var(--tlkv-line)] sm:grid-cols-4 sm:divide-y-0">
              <QtyCell label="Tổng số món" value={yesterday.total} strong />
              <QtyCell label="Trang sức" value={yesterday.jewelry} />
              <QtyCell label="Tích trữ" value={yesterday.investment} />
              <QtyCell label="Loại khác" value={yesterday.other} />
            </div>
          </div>

          {step === "count" ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[13px] font-semibold">Tồn hiện tại trên hệ thống</p>
                <button
                  type="button"
                  onClick={openDetail}
                  className="h-8 rounded-lg border border-[var(--tlkv-line)] px-3 text-[12.5px] font-medium hover:bg-[var(--tlkv-bg)]"
                >
                  Chi tiết
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <QtyCell label="Tổng số món" value={system.total} strong boxed />
                <QtyCell label="Trang sức" value={system.jewelry} boxed />
                <QtyCell label="Tích trữ" value={system.investment} boxed />
                <QtyCell label="Loại khác" value={system.other} boxed />
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <CountField
                  label="Trang sức thực tế"
                  value={countedJewelry}
                  onChange={setCountedJewelry}
                  diff={countedJewelry == null ? null : diffJewelry}
                />
                <CountField
                  label="Tích trữ thực tế"
                  value={countedInvestment}
                  onChange={setCountedInvestment}
                  diff={countedInvestment == null ? null : diffInvestment}
                />
                <CountField
                  label="Loại khác thực tế"
                  value={countedOther}
                  onChange={setCountedOther}
                  diff={countedOther == null ? null : diffOther}
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-3 rounded-lg bg-[var(--tlkv-bg)] px-4 py-3 text-[13px]">
                <SummaryLine label="Trang sức đếm được" value={countedJewelry ?? 0} diff={diffJewelry} />
                <SummaryLine label="Tích trữ đếm được" value={countedInvestment ?? 0} diff={diffInvestment} />
                <SummaryLine label="Loại khác đếm được" value={countedOther ?? 0} diff={diffOther} />
              </div>
              <div className="grid gap-2">
                <label htmlFor="gold-fund-owner-search" className="text-[13px] font-medium">
                  Người sở hữu phiên
                </label>
                <input
                  id="gold-fund-owner-search"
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

      {detailOpen ? (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[rgb(17_24_39/0.35)] p-4">
          <div className="flex max-h-[80dvh] w-full max-w-[760px] flex-col overflow-hidden rounded-[12px] bg-white shadow-[0_24px_60px_rgb(31_41_55/0.18)]">
            <div className="flex items-center justify-between border-b border-[var(--tlkv-line)] px-5 py-3.5">
              <h3 className="text-[15px] font-semibold">Chi tiết SKU</h3>
              <button
                type="button"
                onClick={() => setDetailOpen(false)}
                className="h-8 rounded-lg border border-[var(--tlkv-line)] px-3 text-[12.5px] font-medium hover:bg-[var(--tlkv-bg)]"
              >
                Đóng
              </button>
            </div>
            <div className="overflow-auto px-5 py-4">
              {detailError ? (
                <p className="text-[13px] text-[var(--tlkv-red)]">{detailError}</p>
              ) : detail == null ? (
                <p className="text-[13px] text-[var(--tlkv-muted)]">Đang tải...</p>
              ) : detail.length === 0 ? (
                <p className="text-[13px] text-[var(--tlkv-muted)]">Không có SKU tồn.</p>
              ) : (
                <table className="w-full min-w-[560px] text-left text-[13px]">
                  <thead className="text-[12px] text-[var(--tlkv-muted)]">
                    <tr className="border-b border-[var(--tlkv-line)]">
                      <th className="py-2 pr-3 font-medium">SKU</th>
                      <th className="py-2 pr-3 font-medium">Tên</th>
                      <th className="py-2 pr-3 font-medium">Nhóm</th>
                      <th className="py-2 pr-3 text-right font-medium">Hôm qua</th>
                      <th className="py-2 text-right font-medium">Hiện tại</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.map((row) => (
                      <tr key={row.skuId} className="border-b border-[var(--tlkv-line)]">
                        <td className="py-2 pr-3 font-medium">{row.skuCode}</td>
                        <td className="py-2 pr-3">{row.skuName}</td>
                        <td className="py-2 pr-3">{GROUP_LABEL[row.group]}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{row.yesterdayQty}</td>
                        <td className="py-2 text-right tabular-nums">{row.currentQty}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function QtyCell({ // ECO0692_ANHNT - P26 - 28/12/2026
  label,
  value,
  strong,
  boxed,
}: {
  label: string;
  value: number;
  strong?: boolean;
  boxed?: boolean;
}) {
  return (
    <div className={boxed ? "rounded-lg border border-[var(--tlkv-line)] px-3 py-2.5" : "px-4 py-3"}>
      <p className="text-[12px] text-[var(--tlkv-muted)]">{label}</p>
      <p className={`mt-1 tabular-nums ${strong ? "text-[17px] font-semibold" : "text-[15px] font-semibold"}`}>
        {value}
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
      <input
        inputMode="numeric"
        value={value == null ? "" : String(value)}
        onChange={(e) => {
          const raw = e.target.value.replace(/[^\d]/g, "");
          onChange(raw === "" ? null : Number(raw));
        }}
        placeholder="0"
        className="h-11 rounded-lg border border-[var(--tlkv-line)] px-3 text-right text-[15px] font-semibold tabular-nums outline-none focus:border-[var(--tlkv-red)]"
      />
      <p
        className={`text-[12.5px] tabular-nums ${
          diff == null ? "text-transparent" : diff === 0 ? "text-[var(--tlkv-green)]" : "text-[var(--tlkv-red)]"
        }`}
      >
        {diff == null ? "-" : diff === 0 ? "Khớp" : `Lệch ${formatSignedQty(diff)} món`}
      </p>
    </div>
  );
}

export function SummaryLine({ label, value, diff }: { label: string; value: number; diff: number }) { // ECO0692_ANHNT - P26 - 28/12/2026
  return (
    <div>
      <p className="text-[12px] text-[var(--tlkv-muted)]">{label}</p>
      <p className="mt-0.5 font-semibold tabular-nums">{value}</p>
      <p className={`text-[12px] tabular-nums ${diff === 0 ? "text-[var(--tlkv-green)]" : "text-[var(--tlkv-red)]"}`}>
        {diff === 0 ? "Khớp" : `Lệch ${formatSignedQty(diff)} món`}
      </p>
    </div>
  );
}
// END - Cursor - P24 - 26/12/2026
