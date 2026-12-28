"use client";

// START - ECO0692_ANHNT - P21 processing - 24/12/2026
import { useEffect, useMemo, useState, useTransition } from "react";
import { Trash, XCircle } from "@phosphor-icons/react";
import { formatViDateTime } from "@/shared/lib/datetime";
import { formatDong } from "@/shared/lib/money";
import { ResultAlert, type ResultAlertModel } from "@/shared/ui/ResultAlert";
import {
  confirmProcessingInbound,
  createProcessingOut,
  getProcessingOrder,
  listProcessingFacilityReceivers,
  listProcessingOrders,
  voidProcessingOrder,
} from "../processing-actions";
import type { ProcessingFacilityReceiver } from "../processing-types";
import {
  PROCESSING_STATUS_LABEL,
  type ProcessingOrderDetail,
  type ProcessingOrderStatus,
  type ProcessingOrderSummary,
} from "../processing-types";
import {
  formatInventoryChi,
  inventoryLineWeightChi,
} from "../stock-weight";
import type { ProductTypeOption, StockRow } from "../types";
import { ProcessingStockPickerTable } from "./ProcessingStockPickerTable";

type DraftOutLine = { skuId: string; quantity: number };
function fmtChi(v: number): string {
  return formatInventoryChi(v);
}

export function ProcessingWorkspace({
  initialOrders,
  initialInboundOrders,
  pendingInboundCount,
  rows,
  productTypes,
}: {
  initialOrders: ProcessingOrderSummary[];
  initialInboundOrders: ProcessingOrderSummary[];
  pendingInboundCount: number;
  rows: StockRow[];
  productTypes: ProductTypeOption[];
}) {
  const [tab, setTab] = useState<"out" | "inbound">("out");
  const [orders, setOrders] = useState<ProcessingOrderSummary[]>(initialOrders);
  const [inboundOrders, setInboundOrders] =
    useState<ProcessingOrderSummary[]>(initialInboundOrders);
  const [inboundDetail, setInboundDetail] = useState<ProcessingOrderDetail | null>(null);
  const [statusFilter, setStatusFilter] = useState<"" | ProcessingOrderStatus>("");
  const [selectedOrder, setSelectedOrder] = useState<ProcessingOrderDetail | null>(null);
  const [alert, setAlert] = useState<ResultAlertModel | null>(null);
  const [pending, startTransition] = useTransition();

  const [outLines, setOutLines] = useState<DraftOutLine[]>([]);
  const [outNote, setOutNote] = useState("");
  const [facilityReceivers, setFacilityReceivers] = useState<ProcessingFacilityReceiver[]>([]);
  const [facilityReceiverStaffId, setFacilityReceiverStaffId] = useState("");
  const [confirmOutOpen, setConfirmOutOpen] = useState(false);
  const [voidGcNo, setVoidGcNo] = useState<string | null>(null);
  const [voidReason, setVoidReason] = useState("");

  useEffect(() => {
    void listProcessingFacilityReceivers().then((res) => {
      if (res.ok) setFacilityReceivers(res.data);
    });
  }, []);

  const skuMap = useMemo(() => new Map(rows.map((s) => [s.skuId, s])), [rows]);

  const totalOutQty = useMemo(
    () => outLines.reduce((sum, l) => sum + l.quantity, 0),
    [outLines],
  );
  const totalOutChi = useMemo(
    () =>
      Number(
        outLines
          .reduce((sum, l) => {
            const row = skuMap.get(l.skuId);
            if (!row) return sum;
            return sum + inventoryLineWeightChi(l.quantity, row);
          }, 0)
          .toFixed(4),
      ),
    [outLines, skuMap],
  );

  const filteredOrders = useMemo(
    () => orders.filter((o) => !statusFilter || o.status === statusFilter),
    [orders, statusFilter],
  );

  async function refreshOrders() {
    const [sourceRes, inboundRes] = await Promise.all([
      listProcessingOrders("", 100, 0, "SOURCE"),
      listProcessingOrders("", 100, 0, "INBOUND"),
    ]);
    if (sourceRes.ok) setOrders(sourceRes.data.items);
    if (inboundRes.ok) setInboundOrders(inboundRes.data.items);
  }

  function addOutSku(skuId: string) {
    setOutLines((prev) => {
      const existing = prev.find((l) => l.skuId === skuId);
      const maxQty = skuMap.get(skuId)?.quantity ?? 1;
      if (existing) {
        return prev.map((l) =>
          l.skuId === skuId ? { ...l, quantity: Math.min(maxQty, l.quantity + 1) } : l,
        );
      }
      return [...prev, { skuId, quantity: 1 }];
    });
  }

  function handleCreateOut() {
    if (!facilityReceiverStaffId) {
      setAlert({
        tone: "error",
        title: "Chọn tài khoản tiếp nhận",
        reason: "Bắt buộc chọn NV xưởng trước khi tạo phiếu.",
      });
      return;
    }
    setConfirmOutOpen(true);
  }

  function submitCreateOut() {
    setConfirmOutOpen(false);
    setAlert(null);
    startTransition(async () => {
      const res = await createProcessingOut({
        lines: outLines,
        note: outNote,
        facilityReceiverStaffId,
      });
      if (!res.ok) {
        setAlert({ tone: "error", title: "Không tạo được phiếu xuất gia công", reason: res.message });
        return;
      }
      setOutLines([]);
      setOutNote("");
      setFacilityReceiverStaffId("");
      setSelectedOrder(res.data);
      await refreshOrders();
      setAlert({
        tone: "success",
        title: `Đã tạo phiếu ${res.data.gcNo}`,
        reason: `${res.data.totalOutQty} sản phẩm · ${fmtChi(res.data.totalOutChi)}.`,
      });
    });
  }

  function loadInbound(gcNo: string) {
    setAlert(null);
    startTransition(async () => {
      const res = await getProcessingOrder(gcNo);
      if (!res.ok || !res.data) {
        setAlert({
          tone: "error",
          title: "Không tải được yêu cầu nhập",
          reason: !res.ok ? res.message : "",
        });
        return;
      }
      setInboundDetail(res.data);
    });
  }

  function handleConfirmInbound() {
    if (!inboundDetail) return;
    setAlert(null);
    startTransition(async () => {
      const res = await confirmProcessingInbound(inboundDetail.gcNo);
      if (!res.ok) {
        setAlert({ tone: "error", title: "Không xác nhận được", reason: res.message });
        return;
      }
      setInboundDetail(null);
      await refreshOrders();
      setAlert({
        tone: "success",
        title: `Đã nhập kho ${res.data.gcNo}`,
        reason: `${res.data.totalReturnQty} SP · ${fmtChi(res.data.totalReturnChi)}.`,
      });
    });
  }

  function handleVoid(gcNo: string) {
    setVoidGcNo(gcNo);
    setVoidReason("");
  }

  function submitVoid() {
    if (!voidGcNo || !voidReason.trim()) return;
    const gcNo = voidGcNo;
    const reason = voidReason.trim();
    setVoidGcNo(null);
    setAlert(null);
    startTransition(async () => {
      const res = await voidProcessingOrder(gcNo, reason);
      if (!res.ok) {
        setAlert({ tone: "error", title: "Không hủy được phiếu", reason: res.message });
        return;
      }
      if (selectedOrder?.gcNo === gcNo) setSelectedOrder(res.data);
      await refreshOrders();
      setAlert({ tone: "success", title: `Đã hủy phiếu ${gcNo}`, reason: "Đã hoàn tồn bán được." });
    });
  }

  function openDetail(gcNo: string) {
    startTransition(async () => {
      const res = await getProcessingOrder(gcNo);
      if (res.ok && res.data) setSelectedOrder(res.data);
    });
  }

  return (
    <div className="space-y-4">
      {alert ? <ResultAlert alert={alert} onClose={() => setAlert(null)} /> : null}

      {confirmOutOpen ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-[var(--tlkv-shadow)]">
            <h2 className="text-[15px] font-semibold">Xác nhận tạo phiếu xuất</h2>
            <p className="mt-2 text-[13px]">
              Tiếp nhận:{" "}
              <strong>
                {facilityReceivers.find((r) => r.id === facilityReceiverStaffId)?.fullName ?? ""}
              </strong>
            </p>
            <p className="text-[13px]">
              {totalOutQty} SP · {fmtChi(totalOutChi)}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmOutOpen(false)}
                className="h-9 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
              >
                Quay lại
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={submitCreateOut}
                className="h-9 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white"
              >
                Tạo phiếu GC
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {voidGcNo ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-[var(--tlkv-shadow)]">
            <h2 className="text-[15px] font-semibold">Hủy phiếu {voidGcNo}</h2>
            <label className="mt-3 block text-[13px]">
              Lý do hủy
              <input
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
              />
            </label>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVoidGcNo(null)}
                className="h-9 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={pending || !voidReason.trim()}
                onClick={submitVoid}
                className="h-9 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white disabled:opacity-40"
              >
                Xác nhận hủy
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[18px] font-semibold">Gia công</h1>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTab("out")}
              className={`h-9 rounded-lg px-3 text-[13px] font-semibold ${
                tab === "out"
                  ? "bg-[var(--tlkv-red)] text-white"
                  : "border border-[var(--tlkv-line)] hover:bg-[var(--tlkv-bg)]"
              }`}
            >
              Xuất đi gia công
            </button>
            <button
              type="button"
              onClick={() => setTab("inbound")}
              className={`relative h-9 rounded-lg px-3 text-[13px] font-semibold ${
                tab === "inbound"
                  ? "bg-[var(--tlkv-red)] text-white"
                  : "border border-[var(--tlkv-line)] hover:bg-[var(--tlkv-bg)]"
              }`}
            >
              Nhập từ xưởng
              {pendingInboundCount > 0 ? (
                <span className="ml-1 inline-flex min-w-[18px] items-center justify-center rounded-full bg-white px-1 text-[11px] font-bold text-[var(--tlkv-red)]">
                  {pendingInboundCount}
                </span>
              ) : null}
            </button>
          </div>
        </div>

        {tab === "out" ? (
          <div className="mt-4 space-y-4">
            <ProcessingStockPickerTable
              rows={rows}
              productTypes={productTypes}
              onlyInStock={false}
              onPick={addOutSku}
            />

            {outLines.length > 0 ? (
              <div className="space-y-3 rounded-lg border border-[var(--tlkv-line)] p-3">
                <table className="w-full text-left text-[13px]">
                  <thead className="text-[12px] text-[var(--tlkv-muted)]">
                    <tr className="border-b border-[var(--tlkv-line)]">
                      <th className="py-1.5 font-medium">Mã hàng</th>
                      <th className="py-1.5 font-medium">Tên sản phẩm</th>
                      <th className="py-1.5 font-medium">SL xuất</th>
                      <th className="py-1.5 font-medium">Số chỉ</th>
                      <th className="py-1.5 text-right font-medium">Xóa</th>
                    </tr>
                  </thead>
                  <tbody>
                    {outLines.map((l) => {
                      const s = skuMap.get(l.skuId);
                      const maxQty = s?.quantity ?? 1;
                      return (
                        <tr key={l.skuId} className="border-b border-[var(--tlkv-line)] last:border-b-0">
                          <td className="py-2 font-semibold text-[var(--tlkv-red)]">{s?.sku}</td>
                          <td className="py-2">{s?.name}</td>
                          <td className="py-2">
                            <input
                              type="number"
                              min={1}
                              max={maxQty}
                              value={l.quantity}
                              onChange={(e) => {
                                const val = Math.max(1, Math.min(maxQty, Number(e.target.value) || 1));
                                setOutLines((prev) =>
                                  prev.map((x) => (x.skuId === l.skuId ? { ...x, quantity: val } : x)),
                                );
                              }}
                              className="h-8 w-20 rounded border border-[var(--tlkv-line)] px-2 tabular-nums"
                            />
                            <span className="ml-2 text-[11px] text-[var(--tlkv-muted)]">/ {maxQty}</span>
                          </td>
                          <td className="py-2 tabular-nums">
                            {s ? fmtChi(inventoryLineWeightChi(l.quantity, s)) : "—"}
                          </td>
                          <td className="py-2 text-right">
                            <button
                              type="button"
                              onClick={() => setOutLines((prev) => prev.filter((x) => x.skuId !== l.skuId))}
                              className="text-[var(--tlkv-muted)] hover:text-[var(--tlkv-red)]"
                            >
                              <Trash size={15} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--tlkv-line)] pt-3">
                  <div className="text-[13px]">
                    Tổng xuất: <strong>{totalOutQty}</strong> sản phẩm ·{" "}
                    <strong>{fmtChi(totalOutChi)}</strong>
                  </div>
                  <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
                    <select
                      value={facilityReceiverStaffId}
                      onChange={(e) => setFacilityReceiverStaffId(e.target.value)}
                      className="h-9 min-w-[200px] rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
                      required
                    >
                      <option value="">Tài khoản tiếp nhận xưởng</option>
                      {facilityReceivers.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.fullName} ({r.email})
                        </option>
                      ))}
                    </select>
                    <input
                      value={outNote}
                      onChange={(e) => setOutNote(e.target.value)}
                      placeholder="Ghi chú phiếu xuất gia công (bắt buộc)..."
                      className="h-9 min-w-[240px] flex-1 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
                    />
                    <button
                      type="button"
                      disabled={
                        pending ||
                        outLines.length === 0 ||
                        !outNote.trim() ||
                        !facilityReceiverStaffId
                      }
                      onClick={handleCreateOut}
                      className="h-9 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white disabled:opacity-40"
                    >
                      {pending ? "Đang tạo..." : "Tạo phiếu xuất GC"}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {inboundOrders.length === 0 ? (
              <p className="text-[13px] text-[var(--tlkv-muted)]">Không có yêu cầu nhập từ xưởng.</p>
            ) : (
              <ul className="divide-y rounded-lg border border-[var(--tlkv-line)]">
                {inboundOrders.map((o) => (
                  <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <div>
                      <span className="font-semibold text-[var(--tlkv-red)]">{o.gcNo}</span>
                      <span className="ml-2 text-[12px] text-[var(--tlkv-muted)]">
                        Xuất {fmtChi(o.totalOutChi)}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="h-8 rounded-lg border border-[var(--tlkv-line)] px-3 text-[12px] font-medium"
                      onClick={() => loadInbound(o.gcNo)}
                    >
                      Xem & xác nhận
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {inboundDetail ? (
              <div className="space-y-3 rounded-lg border border-[var(--tlkv-line)] p-4">
                <h2 className="text-[15px] font-semibold">{inboundDetail.gcNo}</h2>
                <p className="text-[12px] text-[var(--tlkv-muted)]">{inboundDetail.note}</p>
                <table className="w-full text-[12px]">
                  <thead>
                    <tr className="border-b text-left text-[var(--tlkv-muted)]">
                      <th className="py-1">Dòng trả</th>
                      <th>SL</th>
                      <th>Chỉ</th>
                      <th>Vốn</th>
                      <th>Công</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inboundDetail.draftLines.map((l) => (
                      <tr key={l.id} className="border-b">
                        <td className="py-1">
                          {l.lineKind === "NEW_PRODUCT" ? "SP mới · " : ""}
                          {l.productName ?? "—"}
                        </td>
                        <td>{l.quantity}</td>
                        <td>{fmtChi(l.totalChi)}</td>
                        <td>{formatDong(l.costPriceDong)}</td>
                        <td>{formatDong(l.laborDong)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="h-9 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
                    onClick={() => setInboundDetail(null)}
                  >
                    Đóng
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={handleConfirmInbound}
                    className="h-9 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white disabled:opacity-40"
                  >
                    Xác nhận nhập kho
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </section>

      <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold">Danh sách phiếu gia công</h2>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "" | ProcessingOrderStatus)}
            className="h-9 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
          >
            <option value="">Tất cả trạng thái</option>
            <option value="AT_FACILITY">Đang ở xưởng</option>
            <option value="PENDING_INBOUND">Chờ nhập kho</option>
            <option value="CLOSED">Đã nhập trả</option>
            <option value="VOIDED">Đã hủy</option>
            <option value="OPEN">Đang gia công (cũ)</option>
          </select>
        </div>

        <table className="mt-3 w-full text-left text-[13px]">
          <thead className="text-[12px] text-[var(--tlkv-muted)]">
            <tr className="border-b border-[var(--tlkv-line)]">
              <th className="py-2 font-medium">Mã phiếu</th>
              <th className="py-2 font-medium">Trạng thái</th>
              <th className="py-2 font-medium">Xuất</th>
              <th className="py-2 font-medium">Nhập trả</th>
              <th className="py-2 font-medium">Hao hụt</th>
              <th className="py-2 font-medium">Ghi chú</th>
              <th className="py-2 font-medium">Thời gian</th>
              <th className="py-2 text-right font-medium">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {filteredOrders.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-6 text-[var(--tlkv-muted)]">
                  Chưa có phiếu gia công.
                </td>
              </tr>
            ) : (
              filteredOrders.map((o) => (
                <tr
                  key={o.id}
                  onClick={() => openDetail(o.gcNo)}
                  className="cursor-pointer border-b border-[var(--tlkv-line)] last:border-b-0 hover:bg-[var(--tlkv-bg)]"
                >
                  <td className="py-2.5 font-semibold text-[var(--tlkv-red)]">{o.gcNo}</td>
                  <td className="py-2.5">{PROCESSING_STATUS_LABEL[o.status]}</td>
                  <td className="py-2.5 tabular-nums">
                    {o.totalOutQty} SP · {fmtChi(o.totalOutChi)}
                  </td>
                  <td className="py-2.5 tabular-nums">
                    {o.status === "CLOSED" ? `${o.totalReturnQty} SP · ${fmtChi(o.totalReturnChi)}` : "—"}
                  </td>
                  <td className="py-2.5 tabular-nums">
                    {o.status === "CLOSED" ? fmtChi(o.lossChi) : "—"}
                  </td>
                  <td className="py-2.5 text-[var(--tlkv-muted)]">{o.note}</td>
                  <td className="py-2.5 text-[var(--tlkv-muted)]">{formatViDateTime(o.createdAt)}</td>
                  <td className="py-2.5 text-right">
                    {o.status === "OPEN" || o.status === "AT_FACILITY" ? (
                      <div className="inline-flex gap-1.5" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => handleVoid(o.gcNo)}
                          className="inline-flex h-7 items-center gap-1 rounded border border-[var(--tlkv-line)] px-2 text-[12px] hover:bg-[var(--tlkv-bg)]"
                        >
                          <XCircle size={13} /> Hủy
                        </button>
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      {selectedOrder ? (
        <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
          <h3 className="text-[15px] font-semibold">
            Chi tiết {selectedOrder.gcNo} · {PROCESSING_STATUS_LABEL[selectedOrder.status]}
          </h3>
          <p className="mt-1 text-[12px] text-[var(--tlkv-muted)]">
            Người tạo: {selectedOrder.actorEmail} · {formatViDateTime(selectedOrder.createdAt)} · Ghi chú:{" "}
            {selectedOrder.note}
            {selectedOrder.voidReason ? ` · Lý do hủy: ${selectedOrder.voidReason}` : ""}
          </p>
          <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <h4 className="text-[13px] font-semibold">Dòng xuất ({selectedOrder.totalOutQty} SP · {fmtChi(selectedOrder.totalOutChi)})</h4>
              <ul className="mt-1 space-y-1 text-[12px]">
                {selectedOrder.outLines.map((l) => (
                  <li key={l.id}>
                    <strong>{l.sku}</strong> — {l.productName} · SL {l.quantity} · {fmtChi(l.totalChi)}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h4 className="text-[13px] font-semibold">
                Dòng nhập trả ({selectedOrder.totalReturnQty} SP · {fmtChi(selectedOrder.totalReturnChi)} · Hao hụt {fmtChi(selectedOrder.lossChi)})
              </h4>
              <ul className="mt-1 space-y-1 text-[12px]">
                {selectedOrder.returnLines.length === 0 ? (
                  <li className="text-[var(--tlkv-muted)]">Chưa có dòng nhập trả.</li>
                ) : (
                  selectedOrder.returnLines.map((r) => (
                    <li key={r.id}>
                      <strong>{r.sku}</strong> — {r.productName} · SL {r.quantity} · {fmtChi(r.totalChi)} · Vốn{" "}
                      {formatDong(r.costPriceDong)} · Công {formatDong(r.laborDong)}
                    </li>
                  ))
                )}
              </ul>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
// END - ECO0692_ANHNT - P21 processing - 24/12/2026
