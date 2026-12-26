"use client";

// START - Cursor - P24 - 26/12/2026
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  cancelGoldFundTransfer,
  confirmGoldFundTransfer,
  createGoldFundTransfer,
  refreshGoldFundTransfers,
} from "./actions";
import { formatWhen } from "./format";
import type { GoldFundPeer, GoldFundTransfer } from "./types";
import type { EmployeeGoldStockRow } from "../types";

export function GoldFundPeerTransfer({
  peers,
  stock,
  initialTransfers,
}: {
  peers: GoldFundPeer[];
  stock: EmployeeGoldStockRow[];
  initialTransfers: GoldFundTransfer[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [transfers, setTransfers] = useState(initialTransfers);
  const [toAccountId, setToAccountId] = useState(peers[0]?.id ?? "");
  const [skuId, setSkuId] = useState("");
  const [qty, setQty] = useState("");
  const [content, setContent] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const skuOptions = useMemo(
    () => stock.filter((row) => row.quantity > 0),
    [stock],
  );

  function reload() {
    startTransition(async () => {
      const res = await refreshGoldFundTransfers();
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setTransfers(res.data);
      router.refresh();
    });
  }

  function submit() {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const res = await createGoldFundTransfer({
        toAccountId,
        skuId,
        quantity: Number(qty),
        content,
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setNotice(`Đã tạo ${res.data.code}. Chờ bên nhận xác nhận.`);
      setQty("");
      setContent("");
      reload();
    });
  }

  function confirm(id: string) {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const res = await confirmGoldFundTransfer(id);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setNotice(`Đã xác nhận ${res.data.code}.`);
      reload();
    });
  }

  function cancel(id: string) {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const res = await cancelGoldFundTransfer(id);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setNotice("Đã hủy phiếu chuyển.");
      reload();
    });
  }

  return (
    <section className="mb-4 rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
      <h2 className="text-[15px] font-semibold">Chuyển vàng chính / phụ</h2>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <label className="grid gap-1 text-[12px] text-[var(--tlkv-muted)]">
          Quỹ nhận
          <select
            value={toAccountId}
            onChange={(e) => setToAccountId(e.target.value)}
            className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] text-[var(--tlkv-text)]"
          >
            {peers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} · {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-[12px] text-[var(--tlkv-muted)]">
          SKU
          <select
            value={skuId}
            onChange={(e) => setSkuId(e.target.value)}
            className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] text-[var(--tlkv-text)]"
          >
            <option value="">Chọn SKU</option>
            {skuOptions.map((row) => (
              <option key={row.skuId} value={row.skuId}>
                {row.skuCode} · {row.skuName} · {row.quantity}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-[12px] text-[var(--tlkv-muted)]">
          Số lượng
          <input
            inputMode="numeric"
            value={qty}
            onChange={(e) => setQty(e.target.value.replace(/[^\d]/g, ""))}
            className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] text-[var(--tlkv-text)]"
          />
        </label>
        <label className="grid gap-1 text-[12px] text-[var(--tlkv-muted)]">
          Nội dung
          <input
            value={content}
            onChange={(e) => setContent(e.target.value)}
            className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] text-[var(--tlkv-text)]"
          />
        </label>
      </div>
      <button
        type="button"
        disabled={pending || !toAccountId || !skuId || !qty || !content.trim()}
        onClick={submit}
        className="mt-3 h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white hover:bg-[var(--tlkv-red-hover)] disabled:opacity-40"
      >
        Tạo phiếu chuyển
      </button>

      {error ? <p className="mt-3 text-[13px] text-[var(--tlkv-red)]">{error}</p> : null}
      {notice ? <p className="mt-3 text-[13px] text-[var(--tlkv-green)]">{notice}</p> : null}

      <div className="mt-5 overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-[13px]">
          <thead className="text-[12px] text-[var(--tlkv-muted)]">
            <tr className="border-b border-[var(--tlkv-line)]">
              <th className="py-2 pr-3 font-medium">Phiếu</th>
              <th className="py-2 pr-3 font-medium">SKU</th>
              <th className="py-2 pr-3 font-medium">SL</th>
              <th className="py-2 pr-3 font-medium">Từ / đến</th>
              <th className="py-2 pr-3 font-medium">Trạng thái</th>
              <th className="py-2 font-medium"> </th>
            </tr>
          </thead>
          <tbody>
            {transfers.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-6 text-center text-[var(--tlkv-muted)]">
                  Chưa có phiếu chuyển.
                </td>
              </tr>
            ) : (
              transfers.map((row) => (
                <tr key={row.id} className="border-b border-[var(--tlkv-line)]">
                  <td className="py-2 pr-3">
                    <p className="font-medium">{row.code}</p>
                    <p className="text-[12px] text-[var(--tlkv-muted)]">{formatWhen(row.createdAt)}</p>
                  </td>
                  <td className="py-2 pr-3">
                    {row.skuCode}
                    <span className="block text-[12px] text-[var(--tlkv-muted)]">{row.skuName}</span>
                  </td>
                  <td className="py-2 pr-3 tabular-nums">{row.quantity}</td>
                  <td className="py-2 pr-3">
                    {row.fromCode} → {row.toCode}
                  </td>
                  <td className="py-2 pr-3">
                    {row.status === "PENDING" ? "Chờ xác nhận" : row.status === "CONFIRMED" ? "Đã nhận" : "Đã hủy"}
                  </td>
                  <td className="py-2">
                    <div className="flex gap-2">
                      {row.canConfirm ? (
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => confirm(row.id)}
                          className="h-8 rounded-lg bg-[var(--tlkv-red)] px-3 text-[12px] font-semibold text-white disabled:opacity-40"
                        >
                          Xác nhận
                        </button>
                      ) : null}
                      {row.status === "PENDING" ? (
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => cancel(row.id)}
                          className="h-8 rounded-lg border border-[var(--tlkv-line)] px-3 text-[12px] font-medium disabled:opacity-40"
                        >
                          Hủy
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
// END - Cursor - P24 - 26/12/2026
