"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { Trash } from "@phosphor-icons/react";
import type { Branch } from "@/modules/branch/types";
import { formatViDateTime } from "@/shared/lib/datetime";
import { formatDong } from "@/shared/lib/money";
import { ResultAlert, type ResultAlertModel } from "@/shared/ui/ResultAlert";
import {
  ProcessingFacilityOrderProductForm,
  type ProcessingOrderProductPayload,
} from "./ProcessingFacilityOrderProductForm";
import {
  getProcessingOrder,
  listProcessingStockAtBranch,
  saveProcessingDraft,
  shipProcessingInbound,
} from "../processing-actions";
import {
  PROCESSING_STATUS_LABEL,
  type ProcessingDraftLineKind,
  type ProcessingOrderDetail,
  type ProcessingOrderSummary,
  type ProcessingOutLine,
} from "../processing-types";
import {
  formatInventoryChi,
  inventoryUnitWeightChi,
} from "../stock-weight";
import type {
  BrandCategoryLink,
  BrandOption,
  CategoryOption,
  PriceRowOption,
  ProductTypeOption,
  StockRow,
} from "../types";
import { ProcessingStockPickerTable } from "./ProcessingStockPickerTable";

const FIELD =
  "mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)]";

type DraftRow = {
  key: string;
  lineKind: ProcessingDraftLineKind;
  targetSkuId?: string;
  sourceOutLineId?: string;
  newProductJson?: Record<string, unknown>;
  quantity: number;
  weightChi: number;
  costPriceDong: number;
  laborDong: number;
  label: string;
};

function fmtChi(v: number): string {
  return formatInventoryChi(v);
}

export function ProcessingFacilityWorkspace({
  initialOrders,
  branches,
  productTypes,
  brands,
  categories,
  priceRows,
  brandCategories,
}: {
  initialOrders: ProcessingOrderSummary[];
  branches: Branch[];
  productTypes: ProductTypeOption[];
  brands: BrandOption[];
  categories: CategoryOption[];
  priceRows: PriceRowOption[];
  brandCategories: BrandCategoryLink[];
}) {
  const retailBranches = useMemo(
    () => branches.filter((b) => b.code !== "GCONG" && b.isActive),
    [branches],
  );

  const [orders] = useState(initialOrders);
  const [selectedGc, setSelectedGc] = useState<string | null>(
    initialOrders[0]?.gcNo ?? null,
  );
  const [detail, setDetail] = useState<ProcessingOrderDetail | null>(null);
  const [targetBranchId, setTargetBranchId] = useState("");
  const [targetStock, setTargetStock] = useState<StockRow[]>([]);
  const [targetStockLoading, setTargetStockLoading] = useState(false);
  const [draftRows, setDraftRows] = useState<DraftRow[]>([]);
  const [selectedOutLine, setSelectedOutLine] = useState<ProcessingOutLine | null>(null);
  const [alert, setAlert] = useState<ResultAlertModel | null>(null);
  const [pending, startTransition] = useTransition();

  const draftChi = useMemo(
    () =>
      Number(
        draftRows.reduce((s, r) => s + r.quantity * r.weightChi, 0).toFixed(4),
      ),
    [draftRows],
  );

  function syncDraftFromDetail(d: ProcessingOrderDetail) {
    setDraftRows(
      d.draftLines.map((l) => ({
        key: l.id,
        lineKind: l.lineKind,
        targetSkuId: l.targetSkuId ?? undefined,
        sourceOutLineId: l.sourceOutLineId ?? undefined,
        newProductJson: l.newProductJson ?? undefined,
        quantity: l.quantity,
        weightChi: l.weightChi,
        costPriceDong: l.costPriceDong,
        laborDong: l.laborDong,
        label: l.productName ?? l.lineKind,
      })),
    );
    const branchFromDraft = d.draftLines[0]?.targetBranchId;
    if (branchFromDraft) setTargetBranchId(branchFromDraft);
  }

  function openOrder(gcNo: string) {
    setSelectedGc(gcNo);
    setAlert(null);
    startTransition(async () => {
      const res = await getProcessingOrder(gcNo);
      if (!res.ok || !res.data) {
        setAlert({
          tone: "error",
          title: "Không mở được phiếu",
          reason: !res.ok ? res.message : "",
        });
        return;
      }
      setDetail(res.data);
      syncDraftFromDetail(res.data);
      setSelectedOutLine(res.data.outLines[0] ?? null);
    });
  }

  useEffect(() => {
    if (!targetBranchId) {
      setTargetStock([]);
      setTargetStockLoading(false);
      return;
    }
    let cancelled = false;
    setTargetStockLoading(true);
    void listProcessingStockAtBranch(targetBranchId).then((res) => {
      if (cancelled) return;
      setTargetStockLoading(false);
      if (!res.ok) {
        setAlert({ tone: "error", title: "Không tải được tồn", reason: res.message });
        setTargetStock([]);
        return;
      }
      setTargetStock(res.data);
    });
    return () => {
      cancelled = true;
    };
  }, [targetBranchId]);

  const targetStockMap = useMemo(
    () => new Map(targetStock.map((s) => [s.skuId, s])),
    [targetStock],
  );

  const draftOverOut = detail != null && draftChi > detail.totalOutChi + 1e-9;

  function addExistingSku(skuId: string) {
    const row = targetStockMap.get(skuId);
    if (!row || !targetBranchId) {
      setAlert({
        tone: "error",
        title: "Chưa chọn cơ sở",
        reason: "Chọn cơ sở nhận hàng trước.",
      });
      return;
    }
    const unitChi = inventoryUnitWeightChi(row);
    setDraftRows((prev) => [
      ...prev,
      {
        key: crypto.randomUUID(),
        lineKind: "EXISTING_SKU",
        targetSkuId: skuId,
        sourceOutLineId: selectedOutLine?.id,
        quantity: 1,
        weightChi: unitChi,
        costPriceDong: 0,
        laborDong: 0,
        label: `${row.sku} · ${row.name}`,
      },
    ]);
  }

  function addNewProductFromOrder(payload: ProcessingOrderProductPayload) {
    if (!targetBranchId) {
      setAlert({
        tone: "error",
        title: "Chưa chọn cơ sở",
        reason: "Chọn cơ sở nhận hàng trước khi thêm SP mới.",
      });
      return;
    }
    setDraftRows((prev) => [
      ...prev,
      {
        key: crypto.randomUUID(),
        lineKind: "NEW_PRODUCT",
        sourceOutLineId: selectedOutLine?.id,
        newProductJson: payload.newProductJson,
        quantity: payload.quantity,
        weightChi: payload.weightChi,
        costPriceDong: payload.costPriceDong,
        laborDong: payload.laborDong,
        label: payload.label,
      },
    ]);
  }

  function saveDraft() {
    if (!detail || !targetBranchId) {
      setAlert({
        tone: "error",
        title: "Chưa chọn cơ sở",
        reason: "Chọn cơ sở nhận hàng.",
      });
      return;
    }
    if (draftChi > detail.totalOutChi + 1e-9) {
      setAlert({
        tone: "error",
        title: "Vượt chỉ đã xuất",
        reason: `Tổng chỉ soạn ${fmtChi(draftChi)} lớn hơn chỉ xuất ${fmtChi(detail.totalOutChi)}.`,
      });
      return;
    }
    startTransition(async () => {
      const res = await saveProcessingDraft({
        gcNo: detail.gcNo,
        lines: draftRows.map((r) => ({
          lineKind: r.lineKind,
          targetBranchId,
          targetSkuId: r.targetSkuId,
          sourceOutLineId: r.sourceOutLineId,
          newProductJson: r.newProductJson,
          quantity: r.quantity,
          weightChi: r.weightChi,
          costPriceDong: r.costPriceDong,
          laborDong: r.laborDong,
        })),
      });
      if (!res.ok) {
        setAlert({ tone: "error", title: "Không lưu được", reason: res.message });
        return;
      }
      setDetail(res.data);
      syncDraftFromDetail(res.data);
      setAlert({ tone: "success", title: "Đã lưu dòng trả", reason: "" });
    });
  }

  function ship() {
    if (!detail || !targetBranchId) {
      setAlert({
        tone: "error",
        title: "Chưa chọn cơ sở",
        reason: "Chọn cơ sở nhận hàng trước khi gửi.",
      });
      return;
    }
    if (draftChi > detail.totalOutChi + 1e-9) {
      setAlert({
        tone: "error",
        title: "Vượt chỉ đã xuất",
        reason: `Tổng chỉ soạn ${fmtChi(draftChi)} lớn hơn chỉ xuất ${fmtChi(detail.totalOutChi)}.`,
      });
      return;
    }
    startTransition(async () => {
      await saveProcessingDraft({
        gcNo: detail.gcNo,
        lines: draftRows.map((r) => ({
          lineKind: r.lineKind,
          targetBranchId,
          targetSkuId: r.targetSkuId,
          sourceOutLineId: r.sourceOutLineId,
          newProductJson: r.newProductJson,
          quantity: r.quantity,
          weightChi: r.weightChi,
          costPriceDong: r.costPriceDong,
          laborDong: r.laborDong,
        })),
      });
      const res = await shipProcessingInbound({
        gcNo: detail.gcNo,
        targetBranchId,
      });
      if (!res.ok) {
        setAlert({ tone: "error", title: "Không gửi được", reason: res.message });
        return;
      }
      setAlert({
        tone: "success",
        title: `Đã gửi ${detail.gcNo} về cơ sở`,
        reason: "",
      });
      setDetail(null);
      setSelectedGc(null);
      setDraftRows([]);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-lg font-semibold text-[var(--tlkv-text)]">Gia công — xưởng</h1>
      {alert ? <ResultAlert alert={alert} onClose={() => setAlert(null)} /> : null}

      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <div className="rounded-xl bg-white p-3 shadow-[var(--tlkv-shadow)]">
          <p className="mb-2 text-[12px] font-semibold uppercase text-[var(--tlkv-faint)]">
            Phiếu tại xưởng
          </p>
          <ul className="max-h-[70vh] space-y-1 overflow-y-auto">
            {orders.length === 0 ? (
              <li className="text-[13px] text-[var(--tlkv-muted)]">Chưa có phiếu mới</li>
            ) : (
              orders.map((o) => (
                <li key={o.id}>
                  <button
                    type="button"
                    onClick={() => openOrder(o.gcNo)}
                    className={`w-full rounded-lg px-2 py-2 text-left text-[13px] ${
                      selectedGc === o.gcNo
                        ? "bg-[var(--tlkv-red-soft)] text-[var(--tlkv-red)]"
                        : "hover:bg-[var(--tlkv-bg)]"
                    }`}
                  >
                    <span className="font-semibold">{o.gcNo}</span>
                    <span className="mt-0.5 block text-[12px] text-[var(--tlkv-muted)]">
                      {PROCESSING_STATUS_LABEL[o.status]} · {fmtChi(o.totalOutChi)}
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>

        <div className="rounded-xl bg-white p-4 shadow-[var(--tlkv-shadow)]">
          {!detail ? (
            <p className="text-[13px] text-[var(--tlkv-muted)]">Chọn phiếu để soạn hàng trả.</p>
          ) : (
            <>
              <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold">{detail.gcNo}</h2>
                  <p className="text-[12px] text-[var(--tlkv-muted)]">
                    Xuất {fmtChi(detail.totalOutChi)} · {formatViDateTime(detail.createdAt)}
                  </p>
                  <p className="text-[13px]">{detail.note}</p>
                </div>
              </div>

              <div className="mb-4 rounded-lg border border-[var(--tlkv-line)] p-3">
                <p className="mb-2 text-[12px] font-semibold">Hàng đã xuất (chọn dòng để soạn trả)</p>
                <ul className="space-y-1">
                  {detail.outLines.map((line) => (
                    <li key={line.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedOutLine(line)}
                        className={`w-full rounded-lg px-2 py-2 text-left text-[12px] ${
                          selectedOutLine?.id === line.id
                            ? "bg-[var(--tlkv-red-soft)] text-[var(--tlkv-red)]"
                            : "hover:bg-[var(--tlkv-bg)]"
                        }`}
                      >
                        <strong>{line.sku}</strong> · {line.productName} · SL {line.quantity} ·{" "}
                        {fmtChi(line.totalChi)}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mb-4">
                <label className="text-[12px] font-medium">
                  Cơ sở nhận hàng
                  <select
                    className={FIELD}
                    value={targetBranchId}
                    onChange={(e) => {
                      setTargetBranchId(e.target.value);
                      setTargetStock([]);
                    }}
                  >
                    <option value="">Chọn cơ sở</option>
                    {retailBranches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="mb-4 space-y-3 rounded-lg border border-[var(--tlkv-line)] p-3">
                {!targetBranchId ? (
                  <p className="text-[13px] text-[var(--tlkv-muted)]">
                    Chọn cơ sở nhận hàng để xem danh mục tại cơ sở đó.
                  </p>
                ) : (
                  <ProcessingStockPickerTable
                    title="SP có sẵn tại cơ sở đích"
                    rows={targetStock}
                    productTypes={productTypes}
                    onlyInStock={false}
                    loading={targetStockLoading}
                    onPick={addExistingSku}
                  />
                )}
              </div>

              <div className="mb-4 rounded-lg border border-[var(--tlkv-line)] p-3">
                <ProcessingFacilityOrderProductForm
                  key={selectedOutLine?.id ?? "no-line"}
                  brands={brands}
                  categories={categories}
                  priceRows={priceRows}
                  productTypes={productTypes}
                  brandCategories={brandCategories}
                  seedName={selectedOutLine?.productName ?? ""}
                  seedWeightChi={selectedOutLine?.weightChi}
                  onAdd={addNewProductFromOrder}
                />
              </div>

              <div className="mb-4 space-y-3 rounded-lg border border-[var(--tlkv-line)] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                  <span>
                    Soạn hàng: <strong>{fmtChi(draftChi)}</strong>
                  </span>
                  <span className="text-[var(--tlkv-muted)]">
                    Chỉ đã xuất: <strong>{fmtChi(detail.totalOutChi)}</strong>
                  </span>
                </div>
                {draftOverOut ? (
                  <p className="text-[12px] font-medium text-[var(--tlkv-red)]">
                    Tổng chỉ soạn vượt chỉ xuất. Giảm SL hoặc bỏ dòng trước khi gửi.
                  </p>
                ) : null}
                <table className="w-full text-left text-[13px]">
                  <thead className="text-[12px] text-[var(--tlkv-muted)]">
                    <tr className="border-b border-[var(--tlkv-line)]">
                      <th className="py-1.5 font-medium">Dòng</th>
                      <th className="py-1.5 font-medium">SL</th>
                      <th className="py-1.5 font-medium">Tổng chỉ</th>
                      <th className="py-1.5 font-medium">Vốn</th>
                      <th className="py-1.5 text-right font-medium">Xóa</th>
                    </tr>
                  </thead>
                  <tbody>
                    {draftRows.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-4 text-center text-[var(--tlkv-muted)]">
                          Chưa có dòng soạn hàng.
                        </td>
                      </tr>
                    ) : (
                      draftRows.map((r) => (
                        <tr key={r.key} className="border-b border-[var(--tlkv-line)] last:border-b-0">
                          <td className="py-2 pr-2">{r.label}</td>
                          <td className="py-2">
                            <input
                              type="number"
                              min={1}
                              className="h-8 w-16 rounded border border-[var(--tlkv-line)] px-2 tabular-nums"
                              value={r.quantity}
                              onChange={(e) =>
                                setDraftRows((prev) =>
                                  prev.map((x) =>
                                    x.key === r.key
                                      ? {
                                          ...x,
                                          quantity: Math.max(1, Number(e.target.value) || 1),
                                        }
                                      : x,
                                  ),
                                )
                              }
                            />
                          </td>
                          <td className="py-2 tabular-nums">
                            {fmtChi(Number((r.quantity * r.weightChi).toFixed(4)))}
                          </td>
                          <td className="py-2 tabular-nums">{formatDong(r.costPriceDong)}</td>
                          <td className="py-2 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                setDraftRows((prev) => prev.filter((x) => x.key !== r.key))
                              }
                              className="text-[var(--tlkv-muted)] hover:text-[var(--tlkv-red)]"
                            >
                              <Trash size={15} />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={saveDraft}
                  className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium disabled:opacity-50"
                >
                  Lưu soạn hàng
                </button>
                <button
                  type="button"
                  disabled={pending || draftRows.length === 0 || draftOverOut}
                  onClick={ship}
                  className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white disabled:opacity-50"
                >
                  Gửi về cơ sở
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}