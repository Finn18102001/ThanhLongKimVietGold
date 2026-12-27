"use client";

import { useMemo, useState, useTransition } from "react";
import { formatActionError } from "@/shared/lib/action-result";
import { formatViDateTime } from "@/shared/lib/datetime";
import { ResultAlert, type ResultAlertModel } from "@/shared/ui/ResultAlert";
import type { Branch } from "@/modules/branch/types";
import {
  cancelBranchTransfer,
  confirmBranchTransfer,
  createBranchTransfer,
  receiveQtyBranchTransfer,
  scanBranchTransfer,
} from "./actions";
import type { BranchTransfer, TransferCandidate, TransferList } from "./types";

const STATUS_LABEL: Record<string, string> = {
  IN_TRANSIT: "Đang vận chuyển",
  RECEIVED: "Đã nhận",
  CANCELLED: "Đã hủy",
  DISCREPANCY: "Đang kiểm tra lệch",
};

type DraftLine = { skuId: string; sku: string; name: string; quantity: number; msp?: string };

export function BranchTransferWorkspace({
  initial,
  candidates,
  branches,
  currentBranchId,
  canMutate,
}: {
  initial: TransferList;
  candidates: TransferCandidate[];
  branches: Branch[];
  currentBranchId: string;
  canMutate: boolean;
}) {
  const current = branches.find((branch) => branch.id === currentBranchId) ?? null;
  const destinations = branches.filter((branch) => {
    if (!current || branch.id === current.id || !branch.isActive) return false;
    return current.isMain ? !branch.isMain : branch.isMain;
  });
  const [rows, setRows] = useState(initial.items);
  const [toBranchId, setToBranchId] = useState(destinations[0]?.id ?? "");
  const [skuId, setSkuId] = useState(candidates[0]?.skuId ?? "");
  const [quantity, setQuantity] = useState("1");
  const [msp, setMsp] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [note, setNote] = useState("");
  const [scanFor, setScanFor] = useState<string | null>(null);
  const [scanMsp, setScanMsp] = useState("");
  const [alert, setAlert] = useState<ResultAlertModel | null>(null);
  const [pending, startTransition] = useTransition();
  const selected = candidates.find((row) => row.skuId === skuId) ?? null;

  const incoming = useMemo(
    () => rows.filter((row) => row.toBranchId === currentBranchId && row.status === "IN_TRANSIT"),
    [rows, currentBranchId],
  );

  function replace(next: BranchTransfer) {
    setRows((prev) => {
      const exists = prev.some((row) => row.id === next.id);
      return exists ? prev.map((row) => (row.id === next.id ? next : row)) : [next, ...prev];
    });
  }

  function run(task: () => Promise<{ ok: true; data: BranchTransfer } | { ok: false; message: string }>, fail: string) {
    startTransition(async () => {
      const result = await task();
      if (!result.ok) {
        setAlert({ tone: "error", title: fail, reason: formatActionError(result.message, fail) });
        return;
      }
      replace(result.data);
      setAlert({ tone: "success", title: "Đã cập nhật phiếu luân chuyển", reason: result.data.docNo });
    });
  }

  function addLine() {
    if (!selected) return;
    if (selected.msps.length > 0) {
      if (!msp || lines.some((line) => line.msp === msp)) return;
      setLines((prev) => [...prev, { skuId: selected.skuId, sku: selected.sku, name: selected.name, quantity: 1, msp }]);
      setMsp("");
      return;
    }
    const qty = Number(quantity) || 0;
    if (qty <= 0 || qty > selected.quantity) return;
    setLines((prev) => [...prev, { skuId: selected.skuId, sku: selected.sku, name: selected.name, quantity: qty }]);
  }

  return (
    <div className="space-y-4">
      <h1 className="text-[18px] font-semibold">Luân chuyển vàng</h1>
      {alert ? <ResultAlert alert={alert} onClose={() => setAlert(null)} /> : null}

      {canMutate ? (
        <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
          <h2 className="text-[15px] font-semibold">Xuất luân chuyển</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="text-[13px]">
              Cơ sở nhận
              <select
                value={toBranchId}
                onChange={(event) => setToBranchId(event.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3"
              >
                {destinations.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-[13px]">
              Hàng tồn
              <select
                value={skuId}
                onChange={(event) => {
                  setSkuId(event.target.value);
                  setMsp("");
                }}
                className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3"
              >
                {candidates.map((row) => (
                  <option key={row.skuId} value={row.skuId}>
                    {row.sku} · {row.name} · SL {row.quantity}
                  </option>
                ))}
              </select>
            </label>
            {selected && selected.msps.length > 0 ? (
              <label className="text-[13px] sm:col-span-2">
                MSP
                <select
                  value={msp}
                  onChange={(event) => setMsp(event.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3"
                >
                  <option value="">Chọn MSP</option>
                  {selected.msps
                    .filter((code) => !lines.some((line) => line.msp === code))
                    .map((code) => (
                      <option key={code} value={code}>
                        {code}
                      </option>
                    ))}
                </select>
              </label>
            ) : (
              <label className="text-[13px]">
                Số lượng
                <input
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3"
                />
              </label>
            )}
            <label className="text-[13px] sm:col-span-2">
              Ghi chú phiếu
              <input
                value={note}
                onChange={(event) => setNote(event.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3"
              />
            </label>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={addLine}
              className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px]"
            >
              Thêm dòng
            </button>
            <button
              type="button"
              disabled={pending || !toBranchId || lines.length === 0}
              onClick={() =>
                run(
                  () =>
                    createBranchTransfer({
                      toBranchId,
                      note,
                      items: lines.map((line) => ({
                        skuId: line.skuId,
                        quantity: line.quantity,
                        msp: line.msp,
                      })),
                    }).then((result) => {
                      if (result.ok) setLines([]);
                      return result;
                    }),
                  "Không xuất được phiếu",
                )
              }
              className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white disabled:opacity-40"
            >
              Xuất kho
            </button>
          </div>
          {lines.length > 0 ? (
            <ul className="mt-3 space-y-1 text-[13px]">
              {lines.map((line, index) => (
                <li key={`${line.skuId}-${line.msp ?? index}`} className="flex items-center justify-between gap-2">
                  <span>
                    {line.sku} · {line.name} · SL {line.quantity}
                    {line.msp ? ` · ${line.msp}` : ""}
                  </span>
                  <button
                    type="button"
                    className="text-[12px] text-[var(--tlkv-red)]"
                    onClick={() => setLines((prev) => prev.filter((_, i) => i !== index))}
                  >
                    Xóa
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      {incoming.length > 0 ? (
        <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
          <h2 className="text-[15px] font-semibold">Chờ nhận</h2>
          {incoming.map((row) => (
            <div key={row.id} className="mt-3 border-t border-[var(--tlkv-line)] pt-3">
              <p className="text-[13px] font-medium">
                {row.docNo} · {row.fromBranchName}
              </p>
              <ul className="mt-2 space-y-1 text-[13px]">
                {row.items.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center gap-2">
                    <span>
                      {item.sku} · {item.name} · SL {item.quantity}
                      {item.msp ? ` · ${item.msp}` : ""} · {item.scanStatus}
                    </span>
                    {canMutate && !item.msp && item.scanStatus !== "SCANNED" ? (
                      <button
                        type="button"
                        className="h-8 rounded-md border border-[var(--tlkv-line)] px-2 text-[12px]"
                        onClick={() => run(() => receiveQtyBranchTransfer(item.id), "Không nhận được dòng")}
                      >
                        Nhận đủ
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
              {canMutate ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  <input
                    value={scanFor === row.id ? scanMsp : ""}
                    onChange={(event) => {
                      setScanFor(row.id);
                      setScanMsp(event.target.value);
                    }}
                    placeholder="Quét MSP"
                    className="h-9 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
                  />
                  <button
                    type="button"
                    className="h-9 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
                    onClick={() => run(() => scanBranchTransfer(row.id, scanMsp), "Không quét được MSP")}
                  >
                    Quét
                  </button>
                  <button
                    type="button"
                    className="h-9 rounded-lg bg-[var(--tlkv-red)] px-3 text-[13px] font-semibold text-white"
                    onClick={() => run(() => confirmBranchTransfer(row.id), "Không xác nhận được")}
                  >
                    Xác nhận nhận
                  </button>
                </div>
              ) : null}
            </div>
          ))}
        </section>
      ) : null}

      <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
        <h2 className="text-[15px] font-semibold">Phiếu luân chuyển</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-[13px]">
            <thead className="text-[12px] text-[var(--tlkv-muted)]">
              <tr className="border-b border-[var(--tlkv-line)]">
                <th className="py-2 pr-3 font-medium">Số phiếu</th>
                <th className="py-2 pr-3 font-medium">Từ</th>
                <th className="py-2 pr-3 font-medium">Đến</th>
                <th className="py-2 pr-3 font-medium">Trạng thái</th>
                <th className="py-2 pr-3 font-medium">Lúc tạo</th>
                <th className="py-2 font-medium">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[var(--tlkv-muted)]">
                    Chưa có phiếu.
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.id} className="border-b border-[var(--tlkv-line)]">
                    <td className="py-2 pr-3 font-mono text-[12px]">{row.docNo}</td>
                    <td className="py-2 pr-3">{row.fromBranchName}</td>
                    <td className="py-2 pr-3">{row.toBranchName}</td>
                    <td className="py-2 pr-3">{STATUS_LABEL[row.status] ?? row.status}</td>
                    <td className="py-2 pr-3">{formatViDateTime(row.createdAt)}</td>
                    <td className="py-2">
                      {canMutate && row.status === "IN_TRANSIT" && row.fromBranchId === currentBranchId && !row.closeBranch ? (
                        <button
                          type="button"
                          className="h-8 rounded-md border border-[var(--tlkv-line)] px-2 text-[12px]"
                          onClick={() => run(() => cancelBranchTransfer(row.id), "Không hủy được phiếu")}
                        >
                          Hủy
                        </button>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
