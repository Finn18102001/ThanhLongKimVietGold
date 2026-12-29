"use client";

// START - Cursor - P23 - 25/12/2026
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Bank, Money } from "@phosphor-icons/react";
import { useFundOpeningGate } from "@/app/(admin)/_fund-session/FundOpeningProvider";
import { formatDong } from "@/shared/lib/money";
import { DongNumberInput } from "@/shared/ui/DongInput";
import {
  cancelFundTransfer,
  confirmFundTransfer,
  createFundTransfer,
  refreshFundTransfers,
} from "./actions";
import { formatWhen } from "./format";
import { ErrorLine, NoticeLine, Pager, Panel, TableSkeleton, inputClass } from "./ui";
import type { FundAccountSummary, FundTransfer, MoneyKind, Paged } from "./types";

const LIMIT = 20;

const STATUS_LABEL: Record<FundTransfer["status"], string> = {
  PENDING: "Chờ xác nhận",
  CONFIRMED: "Đã nhận",
  CANCELLED: "Đã hủy",
};

function newKey() {
  return `fund-tr-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function FundTransferView({
  myAccountId,
  accounts,
  initialTransfers,
}: {
  myAccountId: string;
  accounts: FundAccountSummary[];
  initialTransfers: Paged<FundTransfer>;
}) {
  const router = useRouter();
  const { ensureSessionOpen } = useFundOpeningGate();
  const me = accounts.find((a) => a.id === myAccountId) ?? null;
  const targets = useMemo(
    () => accounts.filter((a) => a.id !== myAccountId && a.fundRole !== me?.fundRole),
    [accounts, myAccountId, me?.fundRole],
  );

  const [toId, setToId] = useState(targets[0]?.id ?? "");
  const [moneyKind, setMoneyKind] = useState<MoneyKind>("CASH");
  const [amount, setAmount] = useState<number | null>(null);
  const [content, setContent] = useState("");
  const [idemKey, setIdemKey] = useState(newKey);
  const [transfers, setTransfers] = useState(initialTransfers);
  const [status, setStatus] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, startBusy] = useTransition();
  const [loading, startLoading] = useTransition();

  const sourceBalance = moneyKind === "CASH" ? (me?.cashBalanceDong ?? 0) : (me?.bankBalanceDong ?? 0);
  const over = amount != null && amount > sourceBalance;

  function load(offset = 0, nextStatus = status) {
    startLoading(async () => {
      const res = await refreshFundTransfers({ status: nextStatus || null, limit: LIMIT, offset });
      if (!res.ok) return setError(res.message);
      setTransfers(res.data);
    });
  }

  function afterMutation(message: string) {
    setNotice(message);
    load(0);
    router.refresh();
  }

  function submit() {
    if (!toId || amount == null || amount <= 0) return;
    setError(null);
    setNotice(null);
    startBusy(async () => {
      const sessionOk = await ensureSessionOpen();
      if (!sessionOk) return;
      const res = await createFundTransfer({
        toAccountId: toId,
        moneyKind,
        amountDong: amount,
        content,
        idempotencyKey: idemKey,
      });
      if (!res.ok) return setError(res.message);
      setAmount(null);
      setContent("");
      setIdemKey(newKey());
      afterMutation(`Đã tạo ${res.data.code}. Chờ ${res.data.toAccountName} xác nhận.`);
    });
  }

  function confirm(t: FundTransfer) {
    setError(null);
    setNotice(null);
    startBusy(async () => {
      const sessionOk = await ensureSessionOpen();
      if (!sessionOk) return;
      const res = await confirmFundTransfer(t.id);
      if (!res.ok) return setError(res.message);
      afterMutation(`Đã nhận ${formatDong(t.amountDong)} theo ${t.code}.`);
    });
  }

  function cancel(t: FundTransfer) {
    const reason = window.prompt(`Lý do hủy ${t.code}`) ?? null;
    if (reason == null) return;
    setError(null);
    setNotice(null);
    startBusy(async () => {
      const res = await cancelFundTransfer({ transferId: t.id, reason });
      if (!res.ok) return setError(res.message);
      afterMutation(`Đã hủy ${t.code}.`);
    });
  }

  return (
    <div className="space-y-4">
      <ErrorLine message={error} />
      <NoticeLine message={notice} />

      <Panel>
        <h2 className="text-[15px] font-semibold">Chuyển tiền</h2>
        {targets.length === 0 ? (
          <p className="mt-3 text-[13px] text-[var(--tlkv-muted)]">Không có quỹ nhận.</p>
        ) : (
          <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="grid gap-4">
              <div className="grid gap-2">
                <span className="text-[13px] font-medium">Loại tiền</span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: "CASH", label: "Tiền mặt", icon: <Money size={16} />, bal: me?.cashBalanceDong ?? 0 },
                      { id: "BANK", label: "Ngân hàng", icon: <Bank size={16} />, bal: me?.bankBalanceDong ?? 0 },
                    ] as const
                  ).map((k) => (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => setMoneyKind(k.id)}
                      className={`rounded-lg border px-3 py-2.5 text-left ${
                        moneyKind === k.id
                          ? "border-[var(--tlkv-red)] bg-[var(--tlkv-red-soft)]"
                          : "border-[var(--tlkv-line)] hover:bg-[var(--tlkv-bg)]"
                      }`}
                    >
                      <span className="flex items-center gap-1.5 text-[13px] font-semibold">
                        {k.icon}
                        {k.label}
                      </span>
                      <span className="mt-0.5 block text-[12px] text-[var(--tlkv-muted)] tabular-nums">
                        Đang có {formatDong(k.bal)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid gap-2">
                <label htmlFor="fund-tr-to" className="text-[13px] font-medium">
                  Quỹ nhận
                </label>
                <select id="fund-tr-to" value={toId} onChange={(e) => setToId(e.target.value)} className={inputClass}>
                  {targets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid gap-4">
              <div className="grid gap-2">
                <label htmlFor="fund-tr-amount" className="text-[13px] font-medium">
                  Số tiền
                </label>
                <DongNumberInput
                  id="fund-tr-amount"
                  value={amount}
                  onValueChange={setAmount}
                  placeholder="0"
                  className={`${inputClass} h-11 text-right text-[15px] font-semibold tabular-nums`}
                />
                {over ? (
                  <p className="text-[12.5px] text-[var(--tlkv-red)] tabular-nums">
                    Đang có {formatDong(sourceBalance)}, thiếu {formatDong((amount ?? 0) - sourceBalance)}
                  </p>
                ) : null}
              </div>
              <div className="grid gap-2">
                <label htmlFor="fund-tr-content" className="text-[13px] font-medium">
                  Nội dung
                </label>
                <input
                  id="fund-tr-content"
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  className={inputClass}
                />
              </div>
              <button
                type="button"
                disabled={busy || !toId || amount == null || amount <= 0 || over}
                onClick={submit}
                className="flex h-10 items-center justify-center gap-2 rounded-lg bg-[var(--tlkv-red)] px-5 text-[13px] font-semibold text-white transition-transform hover:bg-[var(--tlkv-red-hover)] active:scale-[0.98] disabled:opacity-40"
              >
                Tạo chứng từ chuyển
                <ArrowRight size={15} />
              </button>
            </div>
          </div>
        )}
      </Panel>

      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[15px] font-semibold">Chứng từ chuyển tiền</h2>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              load(0, e.target.value);
            }}
            className={inputClass}
            aria-label="Trạng thái"
          >
            <option value="">Tất cả</option>
            <option value="PENDING">Chờ xác nhận</option>
            <option value="CONFIRMED">Đã nhận</option>
            <option value="CANCELLED">Đã hủy</option>
          </select>
        </div>
        {loading ? (
          <TableSkeleton />
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-[13px]">
              <thead className="text-[12px] text-[var(--tlkv-muted)]">
                <tr className="border-b border-[var(--tlkv-line)]">
                  <th className="py-2 pr-3 font-medium">Mã</th>
                  <th className="py-2 pr-3 font-medium">Tạo lúc</th>
                  <th className="py-2 pr-3 font-medium">Từ</th>
                  <th className="py-2 pr-3 font-medium">Đến</th>
                  <th className="py-2 pr-3 font-medium">TM/NH</th>
                  <th className="py-2 pr-3 text-right font-medium">Số tiền</th>
                  <th className="py-2 pr-3 font-medium">Trạng thái</th>
                  <th className="py-2 pr-3 font-medium">Người sở hữu</th>
                  <th className="py-2 font-medium" />
                </tr>
              </thead>
              <tbody>
                {transfers.items.map((t) => (
                  <tr key={t.id} className="border-b border-[var(--tlkv-line)] last:border-0 align-top">
                    <td className="py-2.5 pr-3 font-semibold whitespace-nowrap">{t.code}</td>
                    <td className="py-2.5 pr-3 whitespace-nowrap tabular-nums">{formatWhen(t.createdAt)}</td>
                    <td className="py-2.5 pr-3">{t.fromAccountName}</td>
                    <td className="py-2.5 pr-3">{t.toAccountName}</td>
                    <td className="py-2.5 pr-3">{t.moneyKind === "BANK" ? "Ngân hàng" : "Tiền mặt"}</td>
                    <td className="py-2.5 pr-3 text-right font-semibold tabular-nums">{formatDong(t.amountDong)}</td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`whitespace-nowrap ${t.status === "PENDING" ? "font-semibold text-[var(--tlkv-red)]" : ""}`}
                      >
                        {STATUS_LABEL[t.status]}
                      </span>
                      {t.status === "CONFIRMED" && t.confirmedAt ? (
                        <span className="block text-[12px] text-[var(--tlkv-muted)] tabular-nums">
                          {formatWhen(t.confirmedAt)}
                        </span>
                      ) : null}
                      {t.status === "CANCELLED" && t.cancelReason ? (
                        <span className="block text-[12px] text-[var(--tlkv-muted)]">{t.cancelReason}</span>
                      ) : null}
                    </td>
                    <td className="py-2.5 pr-3 text-[12px] text-[var(--tlkv-muted)]">
                      {t.confirmedOwnerEmail ?? t.createdOwnerEmail ?? t.createdByEmail}
                    </td>
                    <td className="py-2.5">
                      <div className="flex justify-end gap-1.5">
                        {t.canConfirm ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => confirm(t)}
                            className="h-8 rounded-lg bg-[var(--tlkv-red)] px-3 text-[12.5px] font-semibold text-white hover:bg-[var(--tlkv-red-hover)] disabled:opacity-40"
                          >
                            Xác nhận nhận
                          </button>
                        ) : null}
                        {t.canCancel ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => cancel(t)}
                            className="h-8 rounded-lg border border-[var(--tlkv-line)] px-3 text-[12.5px] font-medium hover:bg-[var(--tlkv-bg)] disabled:opacity-40"
                          >
                            Hủy
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
                {transfers.items.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-[var(--tlkv-muted)]">
                      Chưa có chứng từ.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        )}
        <Pager
          total={transfers.total}
          limit={transfers.limit || LIMIT}
          offset={transfers.offset}
          disabled={loading}
          onChange={(o) => load(o)}
        />
      </Panel>
    </div>
  );
}
// END - Cursor - P23 - 25/12/2026
