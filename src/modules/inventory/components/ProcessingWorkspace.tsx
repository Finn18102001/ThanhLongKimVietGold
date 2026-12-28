"use client";

// START - ECO0692_ANHNT - P21 processing - 24/12/2026
import { useMemo, useState, useTransition } from "react";
import { Plus, Trash, XCircle } from "@phosphor-icons/react";
import { useMspSkuIdSearch } from "@/modules/label-print/use-msp-sku-search";
import { formatViDateTime } from "@/shared/lib/datetime";
import { PRODUCT_CLASS_OPTIONS } from "@/shared/lib/metal-class";
import { formatDong } from "@/shared/lib/money";
import { ResultAlert, type ResultAlertModel } from "@/shared/ui/ResultAlert";
import {
  completeProcessingReturn,
  createProcessingOut,
  getProcessingOrder,
  listProcessingOrders,
  voidProcessingOrder,
} from "../processing-actions";
import {
  PROCESSING_STATUS_LABEL,
  type ProcessingOrderDetail,
  type ProcessingOrderStatus,
  type ProcessingOrderSummary,
} from "../processing-types";
import { filterStockRows } from "../stock-filter";
import type { ProductTypeOption, StockRow } from "../types";

const PAGE_SIZE = 10;

const PROCESSING_CLASS_OPTIONS = PRODUCT_CLASS_OPTIONS.filter((o) => o.value !== "ACCESSORY");

type DraftOutLine = { skuId: string; quantity: number };
type DraftReturnLine = {
  key: string;
  skuId: string;
  quantity: number;
  costPriceDong: number;
  laborDong: number;
};

function fmtChi(v: number): string {
  return `${Number(v.toFixed(4))} chỉ`;
}

function StockPickerTable({
  rows,
  productTypes,
  onlyInStock,
  onPick,
}: {
  rows: StockRow[];
  productTypes: ProductTypeOption[];
  onlyInStock: boolean;
  onPick: (skuId: string) => void;
}) {
  const [query, setQuery] = useState("");
  const mspSkuIds = useMspSkuIdSearch(query, 300);
  const [brand, setBrand] = useState("");
  const [category, setCategory] = useState("");
  const [productTypeId, setProductTypeId] = useState("");
  const [metalClass, setMetalClass] = useState("");
  const [page, setPage] = useState(0);

  const baseRows = useMemo(
    () => (onlyInStock ? rows.filter((r) => r.quantity > 0) : rows),
    [rows, onlyInStock],
  );

  const brands = useMemo(
    () =>
      (Array.from(new Set(baseRows.map((r) => r.brandName).filter(Boolean))) as string[]).sort(
        (a, b) => a.localeCompare(b, "vi"),
      ),
    [baseRows],
  );

  const categories = useMemo(
    () =>
      Array.from(new Set(baseRows.map((r) => r.category).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, "vi"),
      ),
    [baseRows],
  );

  const filtered = useMemo(
    () =>
      filterStockRows(baseRows, {
        query,
        mspSkuIds,
        tab: onlyInStock ? "IN_STOCK" : "ALL",
        brand,
        category,
        productTypeId,
        metalClass,
      }),
    [baseRows, query, mspSkuIds, onlyInStock, brand, category, productTypeId, metalClass],
  );

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(0);
          }}
          placeholder="Tìm mã hàng, MSP, tên sản phẩm..."
          className="h-9 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
        />
        <select
          value={brand}
          onChange={(e) => {
            setBrand(e.target.value);
            setPage(0);
          }}
          className="h-9 rounded-lg border border-[var(--tlkv-line)] px-2.5 text-[13px]"
        >
          <option value="">Tất cả thương hiệu</option>
          {brands.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>
        <select
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            setPage(0);
          }}
          className="h-9 rounded-lg border border-[var(--tlkv-line)] px-2.5 text-[13px]"
        >
          <option value="">Tất cả danh mục</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={productTypeId}
          onChange={(e) => {
            setProductTypeId(e.target.value);
            setPage(0);
          }}
          className="h-9 rounded-lg border border-[var(--tlkv-line)] px-2.5 text-[13px]"
        >
          <option value="">Tất cả loại SP</option>
          {productTypes.map((pt) => (
            <option key={pt.id} value={pt.id}>
              {pt.name}
            </option>
          ))}
        </select>
        <select
          value={metalClass}
          onChange={(e) => {
            setMetalClass(e.target.value);
            setPage(0);
          }}
          className="h-9 rounded-lg border border-[var(--tlkv-line)] px-2.5 text-[13px]"
        >
          <option value="">Tất cả nhóm</option>
          {PROCESSING_CLASS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto rounded-lg border border-[var(--tlkv-line)]">
        <table className="w-full text-left text-[13px]">
          <thead className="bg-[var(--tlkv-bg)] text-[12px] text-[var(--tlkv-muted)]">
            <tr>
              <th className="px-3 py-2 font-medium">Mã hàng</th>
              <th className="px-3 py-2 font-medium">Tên sản phẩm</th>
              <th className="px-3 py-2 font-medium">Thương hiệu</th>
              <th className="px-3 py-2 font-medium">Danh mục</th>
              <th className="px-3 py-2 font-medium">Định lượng</th>
              <th className="px-3 py-2 font-medium">Tồn bán được</th>
              <th className="px-3 py-2 text-right font-medium">Chọn</th>
            </tr>
          </thead>
          <tbody>
            {pageRows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-[var(--tlkv-muted)]">
                  Không có sản phẩm phù hợp.
                </td>
              </tr>
            ) : (
              pageRows.map((s) => (
                <tr key={s.skuId} className="border-t border-[var(--tlkv-line)]">
                  <td className="px-3 py-2 font-semibold text-[var(--tlkv-red)]">{s.sku}</td>
                  <td className="px-3 py-2">{s.name}</td>
                  <td className="px-3 py-2 text-[var(--tlkv-muted)]">{s.brandName ?? "—"}</td>
                  <td className="px-3 py-2 text-[var(--tlkv-muted)]">{s.category}</td>
                  <td className="px-3 py-2 tabular-nums">{fmtChi(s.weightChi)}</td>
                  <td className="px-3 py-2 tabular-nums">{s.quantity}</td>
                  <td className="px-3 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => onPick(s.skuId)}
                      className="inline-flex h-7 items-center gap-1 rounded border border-[var(--tlkv-line)] px-2 text-[12px] hover:bg-[var(--tlkv-bg)]"
                    >
                      <Plus size={12} /> Thêm
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-[12px] text-[var(--tlkv-muted)]">
        <p>
          Hiển thị {filtered.length === 0 ? 0 : safePage * PAGE_SIZE + 1} -{" "}
          {Math.min((safePage + 1) * PAGE_SIZE, filtered.length)} trong {filtered.length}
        </p>
        <div className="flex items-center gap-2">
          <span>
            Trang {safePage + 1} / {pageCount}
          </span>
          <button
            type="button"
            disabled={safePage === 0}
            onClick={() => setPage(safePage - 1)}
            className="h-8 rounded-lg border border-[var(--tlkv-line)] px-2.5 disabled:opacity-40"
          >
            Trước
          </button>
          <button
            type="button"
            disabled={safePage + 1 >= pageCount}
            onClick={() => setPage(safePage + 1)}
            className="h-8 rounded-lg border border-[var(--tlkv-line)] px-2.5 disabled:opacity-40"
          >
            Sau
          </button>
        </div>
      </div>
    </div>
  );
}

export function ProcessingWorkspace({
  initialOrders,
  rows,
  productTypes,
}: {
  initialOrders: ProcessingOrderSummary[];
  rows: StockRow[];
  productTypes: ProductTypeOption[];
}) {
  const [tab, setTab] = useState<"out" | "return">("out");
  const [orders, setOrders] = useState<ProcessingOrderSummary[]>(initialOrders);
  const [statusFilter, setStatusFilter] = useState<"" | ProcessingOrderStatus>("");
  const [selectedOrder, setSelectedOrder] = useState<ProcessingOrderDetail | null>(null);
  const [alert, setAlert] = useState<ResultAlertModel | null>(null);
  const [pending, startTransition] = useTransition();

  const [outLines, setOutLines] = useState<DraftOutLine[]>([]);
  const [outNote, setOutNote] = useState("");

  const [gcInput, setGcInput] = useState("");
  const [returnOrder, setReturnOrder] = useState<ProcessingOrderDetail | null>(null);
  const [retLines, setRetLines] = useState<DraftReturnLine[]>([]);

  const skuMap = useMemo(() => new Map(rows.map((s) => [s.skuId, s])), [rows]);

  const totalOutQty = useMemo(
    () => outLines.reduce((sum, l) => sum + l.quantity, 0),
    [outLines],
  );
  const totalOutChi = useMemo(
    () =>
      Number(
        outLines
          .reduce((sum, l) => sum + l.quantity * (skuMap.get(l.skuId)?.weightChi ?? 0), 0)
          .toFixed(4),
      ),
    [outLines, skuMap],
  );

  const totalRetQty = useMemo(
    () => retLines.reduce((sum, l) => sum + l.quantity, 0),
    [retLines],
  );
  const totalRetChi = useMemo(
    () =>
      Number(
        retLines
          .reduce((sum, l) => sum + l.quantity * (skuMap.get(l.skuId)?.weightChi ?? 0), 0)
          .toFixed(4),
      ),
    [retLines, skuMap],
  );
  const overLimit = returnOrder != null && totalRetChi > returnOrder.totalOutChi;
  const estLossChi =
    returnOrder != null ? Number(Math.max(0, returnOrder.totalOutChi - totalRetChi).toFixed(4)) : 0;

  const filteredOrders = useMemo(
    () => orders.filter((o) => !statusFilter || o.status === statusFilter),
    [orders, statusFilter],
  );

  async function refreshOrders() {
    const res = await listProcessingOrders("", 100, 0);
    if (res.ok) setOrders(res.data.items);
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

  function addReturnSku(skuId: string) {
    setRetLines((prev) => [
      ...prev,
      {
        key: `${skuId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        skuId,
        quantity: 1,
        costPriceDong: 0,
        laborDong: 0,
      },
    ]);
  }

  function handleCreateOut() {
    setAlert(null);
    startTransition(async () => {
      const res = await createProcessingOut({ lines: outLines, note: outNote });
      if (!res.ok) {
        setAlert({ tone: "error", title: "Không tạo được phiếu xuất gia công", reason: res.message });
        return;
      }
      setOutLines([]);
      setOutNote("");
      setSelectedOrder(res.data);
      await refreshOrders();
      setAlert({
        tone: "success",
        title: `Đã tạo phiếu ${res.data.gcNo}`,
        reason: `${res.data.totalOutQty} sản phẩm · ${fmtChi(res.data.totalOutChi)}.`,
      });
    });
  }

  function loadOrderForReturn(gcNo: string) {
    const code = gcNo.trim();
    if (!code) return;
    setAlert(null);
    startTransition(async () => {
      const res = await getProcessingOrder(code);
      if (!res.ok) {
        setAlert({ tone: "error", title: "Không tải được phiếu gia công", reason: res.message });
        return;
      }
      if (!res.data) {
        setAlert({ tone: "error", title: "Không tìm thấy phiếu", reason: `Mã «${code}» không tồn tại.` });
        return;
      }
      setGcInput(res.data.gcNo);
      setReturnOrder(res.data);
      setRetLines([]);
      setTab("return");
    });
  }

  function handleCompleteReturn() {
    if (!returnOrder) return;
    setAlert(null);
    startTransition(async () => {
      const res = await completeProcessingReturn({
        gcNo: returnOrder.gcNo,
        lines: retLines.map((l) => ({
          skuId: l.skuId,
          quantity: l.quantity,
          costPriceDong: l.costPriceDong,
          laborDong: l.laborDong,
        })),
      });
      if (!res.ok) {
        setAlert({ tone: "error", title: "Không nhập trả được", reason: res.message });
        return;
      }
      setReturnOrder(res.data);
      setSelectedOrder(res.data);
      setRetLines([]);
      await refreshOrders();
      setAlert({
        tone: "success",
        title: `Đã đóng phiếu ${res.data.gcNo}`,
        reason: `Nhập trả ${res.data.totalReturnQty} SP (${fmtChi(res.data.totalReturnChi)}) · Hao hụt ${fmtChi(res.data.lossChi)}.`,
      });
    });
  }

  function handleVoid(gcNo: string) {
    const reason = window.prompt(`Nhập lý do hủy phiếu ${gcNo}:`);
    if (!reason || !reason.trim()) return;
    setAlert(null);
    startTransition(async () => {
      const res = await voidProcessingOrder(gcNo, reason);
      if (!res.ok) {
        setAlert({ tone: "error", title: "Không hủy được phiếu", reason: res.message });
        return;
      }
      if (selectedOrder?.gcNo === gcNo) setSelectedOrder(res.data);
      if (returnOrder?.gcNo === gcNo) setReturnOrder(res.data);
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

  function cancelReturnDraft() {
    setReturnOrder(null);
    setRetLines([]);
    setGcInput("");
    setAlert(null);
  }

  return (
    <div className="space-y-4">
      {alert ? <ResultAlert alert={alert} onClose={() => setAlert(null)} /> : null}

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
              onClick={() => setTab("return")}
              className={`h-9 rounded-lg px-3 text-[13px] font-semibold ${
                tab === "return"
                  ? "bg-[var(--tlkv-red)] text-white"
                  : "border border-[var(--tlkv-line)] hover:bg-[var(--tlkv-bg)]"
              }`}
            >
              Nhập trả gia công
            </button>
          </div>
        </div>

        {tab === "out" ? (
          <div className="mt-4 space-y-4">
            <StockPickerTable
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
                            {fmtChi(l.quantity * (s?.weightChi ?? 0))}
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
                    <input
                      value={outNote}
                      onChange={(e) => setOutNote(e.target.value)}
                      placeholder="Ghi chú phiếu xuất gia công (bắt buộc)..."
                      className="h-9 min-w-[240px] flex-1 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
                    />
                    <button
                      type="button"
                      disabled={pending || outLines.length === 0 || !outNote.trim()}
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
            <div className="flex flex-wrap gap-2">
              <input
                value={gcInput}
                onChange={(e) => setGcInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    loadOrderForReturn(gcInput);
                  }
                }}
                placeholder="Quét / nhập mã phiếu xuất gia công (vd. GC000001)..."
                className="h-10 min-w-[260px] flex-1 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
              />
              <button
                type="button"
                disabled={pending || !gcInput.trim()}
                onClick={() => loadOrderForReturn(gcInput)}
                className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white disabled:opacity-40"
              >
                Tải phiếu
              </button>
            </div>

            {returnOrder ? (
              <div className="space-y-4 rounded-lg border border-[var(--tlkv-line)] p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-semibold">
                    {returnOrder.gcNo} · {PROCESSING_STATUS_LABEL[returnOrder.status]}
                  </h2>
                  <p className="text-[12px] text-[var(--tlkv-muted)]">
                    Ghi chú: {returnOrder.note} · Đã xuất: <strong>{returnOrder.totalOutQty}</strong> SP ·{" "}
                    <strong>{fmtChi(returnOrder.totalOutChi)}</strong>
                  </p>
                </div>
                  <button
                    type="button"
                    onClick={cancelReturnDraft}
                    className="h-9 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] font-medium hover:bg-[var(--tlkv-bg)]"
                  >
                    Hủy nhập lại
                  </button>
                </div>

                {returnOrder.status === "OPEN" ? (
                  <>
                    <StockPickerTable
                      rows={rows}
                      productTypes={productTypes}
                      onlyInStock={false}
                      onPick={addReturnSku}
                    />

                    {retLines.length > 0 ? (
                      <table className="w-full text-left text-[13px]">
                        <thead className="text-[12px] text-[var(--tlkv-muted)]">
                          <tr className="border-b border-[var(--tlkv-line)]">
                            <th className="py-1.5 font-medium">Mã hàng</th>
                            <th className="py-1.5 font-medium">Tên sản phẩm</th>
                            <th className="py-1.5 font-medium">SL</th>
                            <th className="py-1.5 font-medium">Số chỉ</th>
                            <th className="py-1.5 font-medium">Giá vốn / chiếc (VND)</th>
                            <th className="py-1.5 font-medium">Tiền công nhập (VND)</th>
                            <th className="py-1.5 text-right font-medium">Xóa</th>
                          </tr>
                        </thead>
                        <tbody>
                          {retLines.map((l) => {
                            const s = skuMap.get(l.skuId);
                            return (
                              <tr key={l.key} className="border-b border-[var(--tlkv-line)] last:border-b-0">
                                <td className="py-2 font-semibold text-[var(--tlkv-red)]">{s?.sku}</td>
                                <td className="py-2">{s?.name}</td>
                                <td className="py-2">
                                  <input
                                    type="number"
                                    min={1}
                                    value={l.quantity}
                                    onChange={(e) => {
                                      const val = Math.max(1, Number(e.target.value) || 1);
                                      setRetLines((prev) =>
                                        prev.map((x) => (x.key === l.key ? { ...x, quantity: val } : x)),
                                      );
                                    }}
                                    className="h-8 w-16 rounded border border-[var(--tlkv-line)] px-2 tabular-nums"
                                  />
                                </td>
                                <td className="py-2 tabular-nums">
                                  {fmtChi(l.quantity * (s?.weightChi ?? 0))}
                                </td>
                                <td className="py-2">
                                  <input
                                    type="number"
                                    min={0}
                                    value={l.costPriceDong}
                                    onChange={(e) => {
                                      const val = Math.max(0, Math.round(Number(e.target.value) || 0));
                                      setRetLines((prev) =>
                                        prev.map((x) => (x.key === l.key ? { ...x, costPriceDong: val } : x)),
                                      );
                                    }}
                                    className="h-8 w-32 rounded border border-[var(--tlkv-line)] px-2 tabular-nums"
                                  />
                                </td>
                                <td className="py-2">
                                  <input
                                    type="number"
                                    min={0}
                                    value={l.laborDong}
                                    onChange={(e) => {
                                      const val = Math.max(0, Math.round(Number(e.target.value) || 0));
                                      setRetLines((prev) =>
                                        prev.map((x) => (x.key === l.key ? { ...x, laborDong: val } : x)),
                                      );
                                    }}
                                    className="h-8 w-28 rounded border border-[var(--tlkv-line)] px-2 tabular-nums"
                                  />
                                </td>
                                <td className="py-2 text-right">
                                  <button
                                    type="button"
                                    onClick={() => setRetLines((prev) => prev.filter((x) => x.key !== l.key))}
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
                    ) : null}

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--tlkv-line)] pt-3 text-[13px]">
                      <div className="space-x-3">
                        <span>
                          Nhập trả: <strong>{totalRetQty}</strong> SP ·{" "}
                          <strong className={overLimit ? "text-[var(--tlkv-red)]" : ""}>
                            {fmtChi(totalRetChi)}
                          </strong>{" "}
                          / {fmtChi(returnOrder.totalOutChi)}
                        </span>
                        <span>Hao hụt dự kiến: <strong>{fmtChi(estLossChi)}</strong></span>
                        <span>Tiền chi: <strong>{formatDong(0)}</strong></span>
                      </div>
                      <button
                        type="button"
                        disabled={pending || retLines.length === 0 || overLimit}
                        onClick={handleCompleteReturn}
                        className="h-9 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white disabled:opacity-40"
                      >
                        {pending ? "Đang lưu..." : "Hoàn tất nhập trả & đóng phiếu"}
                      </button>
                    </div>
                  </>
                ) : null}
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
            <option value="OPEN">Đang gia công</option>
            <option value="CLOSED">Đã nhập trả</option>
            <option value="VOIDED">Đã hủy</option>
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
                    {o.status === "OPEN" ? (
                      <div className="inline-flex gap-1.5" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => loadOrderForReturn(o.gcNo)}
                          className="h-7 rounded bg-[var(--tlkv-red)] px-2.5 text-[12px] font-semibold text-white"
                        >
                          Nhập trả
                        </button>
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
