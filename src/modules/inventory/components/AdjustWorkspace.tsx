"use client";

import Image from "next/image";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { FileXls, MagnifyingGlass } from "@phosphor-icons/react";
import { useMspSkuIdSearch } from "@/modules/label-print/use-msp-sku-search";
import { formatActionError } from "@/shared/lib/action-result";
import { downloadCsv } from "@/shared/lib/csv";
import { formatViDateTime } from "@/shared/lib/datetime";
import { formatWeightChiOrPiece } from "@/shared/lib/weight-display";
import { ResultAlert, type ResultAlertModel } from "@/shared/ui/ResultAlert";
import { adjustStockBatch } from "../actions";
import { ledgerTypeLabel, STOCK_STATUS_LABEL } from "../labels";
import {
  stockStatus,
  type LedgerRow,
  type ProductTypeOption,
  type StockFilter,
  type StockRow,
} from "../types";

const PAGE_SIZES = [10, 20, 50] as const;
const TH = "px-2 py-2.5 align-bottom font-medium leading-snug";
const TD = "px-2 py-3 align-middle";

type SortKey = "sku" | "name" | "quantity";

export function AdjustWorkspace({
  initialRows,
  initialLedger = [],
  productTypes = [],
  canMutate = true,
}: {
  initialRows: StockRow[];
  initialLedger?: LedgerRow[];
  productTypes?: ProductTypeOption[];
  canMutate?: boolean;
}) {
  const [rows, setRows] = useState(initialRows);
  const [ledger, setLedger] = useState(initialLedger);
  const [direction, setDirection] = useState<"IN" | "OUT">("OUT");
  const [reason, setReason] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [qtyBySku, setQtyBySku] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [query, setQuery] = useState("");
  const mspSkuIds = useMspSkuIdSearch(query, 300);
  const [brand, setBrand] = useState("");
  const [category, setCategory] = useState("");
  const [productTypeId, setProductTypeId] = useState("");
  const [stockFilter, setStockFilter] = useState<StockFilter>("ALL");
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState<(typeof PAGE_SIZES)[number]>(10);
  const [alert, setAlert] = useState<ResultAlertModel | null>(null);

  useEffect(() => {
    setRows(initialRows);
  }, [initialRows]);

  useEffect(() => {
    setLedger(initialLedger);
  }, [initialLedger]);

  const brands = useMemo(
    () =>
      (Array.from(new Set(rows.map((row) => row.brandName).filter(Boolean))) as string[]).sort(
        (a, b) => a.localeCompare(b, "vi"),
      ),
    [rows],
  );
  const hasNoBrand = useMemo(() => rows.some((row) => !row.brandName), [rows]);

  const brandScoped = useMemo(() => {
    return rows.filter((row) => {
      if (!brand) return true;
      if (brand === "__none__") return !row.brandName;
      return row.brandName === brand;
    });
  }, [brand, rows]);

  const categories = useMemo(
    () =>
      Array.from(new Set(brandScoped.map((row) => row.category).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, "vi"),
      ),
    [brandScoped],
  );

  const productTypeOptions = useMemo(() => {
    const ids = new Set(
      brandScoped.map((row) => row.productTypeId).filter((id): id is string => Boolean(id)),
    );
    return {
      types: productTypes.filter((type) => ids.has(type.id)),
      hasNone: brandScoped.some((row) => !row.productTypeId),
    };
  }, [brandScoped, productTypes]);

  useEffect(() => {
    if (category && !categories.includes(category)) setCategory("");
  }, [category, categories]);

  useEffect(() => {
    if (!productTypeId) return;
    if (productTypeId === "__none__") {
      if (!productTypeOptions.hasNone) setProductTypeId("");
      return;
    }
    if (!productTypeOptions.types.some((type) => type.id === productTypeId)) {
      setProductTypeId("");
    }
  }, [productTypeId, productTypeOptions]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = brandScoped.filter((row) => {
      if (direction === "OUT" && row.quantity <= 0) return false;
      const status = stockStatus(row.quantity);
      const matchesStock = stockFilter === "ALL" || status === stockFilter;
      const matchesCategory = !category || row.category === category;
      const matchesType =
        !productTypeId ||
        (productTypeId === "__none__" ? !row.productTypeId : row.productTypeId === productTypeId);
      const matchesQuery =
        !q ||
        row.name.toLowerCase().includes(q) ||
        row.sku.toLowerCase().includes(q) ||
        row.category.toLowerCase().includes(q) ||
        (row.brandName ?? "").toLowerCase().includes(q) ||
        (q.length >= 2 && mspSkuIds.includes(row.skuId));
      return matchesStock && matchesCategory && matchesType && matchesQuery;
    });
    const dir = sortDir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortKey === "quantity") return (a.quantity - b.quantity) * dir;
      if (sortKey === "sku") return a.sku.localeCompare(b.sku, "vi") * dir;
      return a.name.localeCompare(b.name, "vi") * dir;
    });
  }, [
    brandScoped,
    query,
    stockFilter,
    category,
    productTypeId,
    mspSkuIds,
    sortKey,
    sortDir,
    direction,
  ]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = filtered.slice(safePage * pageSize, safePage * pageSize + pageSize);

  function resetFilters() {
    setQuery("");
    setBrand("");
    setCategory("");
    setProductTypeId("");
    setStockFilter("ALL");
    setSortKey("name");
    setSortDir("asc");
    setPage(0);
  }

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "quantity" ? "desc" : "asc");
    }
    setPage(0);
  }

  useEffect(() => {
    setSelectedIds((prev) => {
      const visible = new Set(filtered.map((row) => row.skuId));
      const next = new Set([...prev].filter((id) => visible.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [filtered]);

  function toggleRow(skuId: string, checked: boolean) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(skuId);
      else next.delete(skuId);
      return next;
    });
    if (checked) {
      setQtyBySku((prev) => (prev[skuId] ? prev : { ...prev, [skuId]: "1" }));
    }
  }

  function togglePage(checked: boolean) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const row of pageRows) {
        if (checked) next.add(row.skuId);
        else next.delete(row.skuId);
      }
      return next;
    });
    if (checked) {
      setQtyBySku((prev) => {
        const next = { ...prev };
        for (const row of pageRows) {
          if (!next[row.skuId]) next[row.skuId] = "1";
        }
        return next;
      });
    }
  }

  const selectedRows = useMemo(
    () => rows.filter((row) => selectedIds.has(row.skuId)),
    [rows, selectedIds],
  );
  const pageSelectedCount = pageRows.filter((row) => selectedIds.has(row.skuId)).length;
  const pageAllSelected = pageRows.length > 0 && pageSelectedCount === pageRows.length;

  async function submitBatch() {
    if (!canMutate || pending) return;
    const lines = selectedRows.map((row) => {
      const qty = Number(qtyBySku[row.skuId]);
      return { skuId: row.skuId, quantity: qty, stock: row.quantity, sku: row.sku };
    });
    if (lines.length === 0) {
      setAlert({
        tone: "error",
        title: "Chưa chọn sản phẩm",
        reason: "Chọn ít nhất một sản phẩm.",
      });
      return;
    }
    const reasonText = reason.trim();
    if (!reasonText) {
      setAlert({
        tone: "error",
        title: "Thiếu lý do",
        reason: "Điều chỉnh kho bắt buộc có lý do.",
      });
      return;
    }
    for (const line of lines) {
      if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
        setAlert({
          tone: "error",
          title: "Số lượng không hợp lệ",
          reason: `${line.sku}: số lượng phải là số nguyên lớn hơn 0.`,
        });
        return;
      }
      if (direction === "OUT" && line.quantity > line.stock) {
        setAlert({
          tone: "error",
          title: "Không đủ tồn",
          reason: `${line.sku}: xuất ${line.quantity} nhưng tồn ${line.stock}.`,
        });
        return;
      }
    }
    setPending(true);
    try {
      const result = await adjustStockBatch({
        direction,
        reason: reasonText,
        lines: lines.map((line) => ({ skuId: line.skuId, quantity: line.quantity })),
      });
      if (!result.ok) {
        setAlert({
          tone: "error",
          title: "Điều chỉnh kho thất bại",
          reason: formatActionError(result.message),
          detail: "Tồn kho không đổi. Không có bản ghi biến động.",
        });
        return;
      }
      const now = new Date().toISOString();
      const sign = direction === "IN" ? 1 : -1;
      setRows((prev) =>
        prev.map((row) => {
          const line = lines.find((item) => item.skuId === row.skuId);
          if (!line) return row;
          return {
            ...row,
            quantity: row.quantity + sign * line.quantity,
            stockUpdatedAt: now,
          };
        }),
      );
      setLedger((prev) => [
        ...lines.map((line, index) => {
          const row = selectedRows.find((item) => item.skuId === line.skuId);
          const before = row?.quantity ?? 0;
          const after = before + sign * line.quantity;
          return {
            id: result.data.adjustment_ids[index] ?? `local-${line.skuId}-${now}`,
            sku: row?.sku ?? "",
            name: row?.name ?? "",
            type: direction === "IN" ? "STOCK_ADJUSTMENT_IN" : "STOCK_ADJUSTMENT_OUT",
            quantity: sign * line.quantity,
            beforeQuantity: before,
            afterQuantity: after,
            reason: reasonText,
            createdAt: now,
            actorEmail: "",
            referenceType: "ADJUSTMENT",
            referenceId: result.data.adjustment_ids[index] ?? "",
            costPriceDong: null,
            brandName: row?.brandName ?? null,
            customerName: null,
            customerPhone: null,
            customerCitizenId: null,
          } satisfies LedgerRow;
        }),
        ...prev,
      ].slice(0, 40));
      setSelectedIds(new Set());
      setQtyBySku({});
      setReason("");
      setAlert({
        tone: "success",
        title: "Điều chỉnh kho thành công",
        reason: `${direction === "IN" ? "Nhập điều chỉnh" : "Xuất kho"} ${result.data.count} mã hàng.`,
        detail: `Lý do: ${reasonText}.`,
      });
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[15px] font-semibold">Điều chỉnh kho</h1>
          <p className="mt-1 text-[12px] text-[var(--tlkv-muted)]">
            Chọn loại thao tác, tick sản phẩm, nhập số lượng từng dòng và lý do chung.
          </p>
        </div>
        {!canMutate ? (
          <p className="rounded-lg bg-[var(--tlkv-bg)] px-3 py-2 text-[12px] text-[var(--tlkv-muted)]">
            Tài khoản chỉ xem — không được ghi điều chỉnh kho.
          </p>
        ) : null}
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-2">
        <label className="text-[12px] text-[var(--tlkv-muted)]">
          Loại thao tác
          <select
            value={direction}
            onChange={(event) => {
              setDirection(event.target.value as "IN" | "OUT");
              setSelectedIds(new Set());
              setPage(0);
            }}
            className="mt-1 h-10 w-full min-w-[200px] rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            aria-label="Loại thao tác"
          >
            <option value="OUT">Xuất kho</option>
            <option value="IN">Nhập điều chỉnh</option>
          </select>
        </label>
        <label className="min-w-[240px] flex-1 text-[12px] text-[var(--tlkv-muted)]">
          Lý do *
          <input
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
            aria-label="Lý do"
          />
        </label>
        <button
          type="button"
          disabled={!canMutate || pending}
          onClick={() => void submitBatch()}
          className="h-10 rounded-lg bg-[var(--tlkv-amber)] px-4 text-[13px] font-semibold text-white disabled:opacity-40"
        >
          {pending ? "Đang ghi..." : `Ghi ${selectedIds.size} dòng`}
        </button>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <label className="relative min-w-[220px] flex-1">
          <MagnifyingGlass
            size={16}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--tlkv-faint)]"
          />
          <input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(0);
            }}
            placeholder="Tìm mã hàng, tên sản phẩm, MSP..."
            className="h-10 w-full rounded-lg border border-[var(--tlkv-line)] pr-3 pl-9 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
          />
        </label>
        <select
          value={brand}
          onChange={(event) => {
            setBrand(event.target.value);
            setCategory("");
            setProductTypeId("");
            setPage(0);
          }}
          className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
          aria-label="Thương hiệu"
        >
          <option value="">Tất cả thương hiệu</option>
          {brands.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
          {hasNoBrand ? <option value="__none__">Không brand</option> : null}
        </select>
        <select
          value={category}
          onChange={(event) => {
            setCategory(event.target.value);
            setPage(0);
          }}
          className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
          aria-label="Danh mục"
        >
          <option value="">Tất cả danh mục</option>
          {categories.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <select
          value={productTypeId}
          onChange={(event) => {
            setProductTypeId(event.target.value);
            setPage(0);
          }}
          className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
          aria-label="Loại sản phẩm"
        >
          <option value="">Tất cả loại sản phẩm</option>
          {productTypeOptions.types.map((type) => (
            <option key={type.id} value={type.id}>
              {type.name}
            </option>
          ))}
          {productTypeOptions.hasNone ? <option value="__none__">Chưa phân loại</option> : null}
        </select>
        <select
          value={stockFilter}
          onChange={(event) => {
            setStockFilter(event.target.value as StockFilter);
            setPage(0);
          }}
          className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
          aria-label="Tình trạng tồn kho"
        >
          <option value="ALL">Tất cả tình trạng tồn</option>
          <option value="IN_STOCK">{STOCK_STATUS_LABEL.IN_STOCK}</option>
          <option value="LOW_STOCK">{STOCK_STATUS_LABEL.LOW_STOCK}</option>
          <option value="OUT_OF_STOCK">{STOCK_STATUS_LABEL.OUT_OF_STOCK}</option>
        </select>
        <button
          type="button"
          onClick={resetFilters}
          className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] font-medium hover:bg-[var(--tlkv-bg)]"
        >
          Làm mới bộ lọc
        </button>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[980px] border-collapse text-left text-[13px]">
          <thead className="text-[12px] text-[var(--tlkv-muted)]">
            <tr className="border-b border-[var(--tlkv-line)]">
              <th className={`${TH} w-10 pl-0`}>
                <input
                  type="checkbox"
                  checked={pageAllSelected}
                  onChange={(event) => togglePage(event.target.checked)}
                  disabled={!canMutate}
                  aria-label="Chọn trang"
                />
              </th>
              <th className={TH}>Sản phẩm</th>
              <th className={TH}>
                <SortButton active={sortKey === "sku"} dir={sortDir} onClick={() => toggleSort("sku")}>
                  Mã hàng
                </SortButton>
              </th>
              <th className={TH}>Thương hiệu</th>
              <th className={TH}>Danh mục</th>
              <th className={`${TH} text-right`}>Định lượng</th>
              <th className={`${TH} text-right`}>
                <SortButton
                  active={sortKey === "quantity"}
                  dir={sortDir}
                  onClick={() => toggleSort("quantity")}
                >
                  SL tồn
                </SortButton>
              </th>
              <th className={TH}>Cập nhật gần nhất</th>
              <th className={`${TH} pr-0 text-right`}>SL thao tác</th>
            </tr>
          </thead>
          <tbody>
            {pageRows.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-8 text-center text-[var(--tlkv-muted)]">
                  Không có mã hàng khớp bộ lọc.
                </td>
              </tr>
            ) : (
              pageRows.map((row) => {
                const status = stockStatus(row.quantity);
                const checked = selectedIds.has(row.skuId);
                return (
                  <tr key={row.skuId} className="border-b border-[var(--tlkv-line)] last:border-b-0">
                    <td className={`${TD} pl-0`}>
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={!canMutate}
                        onChange={(event) => toggleRow(row.skuId, event.target.checked)}
                        aria-label={`Chọn ${row.sku}`}
                      />
                    </td>
                    <td className={TD}>
                      <div className="flex items-center gap-3">
                        <span className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-[var(--tlkv-bg)]">
                          {row.imageUrl ? (
                            <Image
                              src={row.imageUrl}
                              alt={row.name}
                              fill
                              unoptimized
                              sizes="40px"
                              className="object-cover"
                            />
                          ) : (
                            <span className="flex h-full w-full items-center justify-center text-[12px] font-semibold text-[var(--tlkv-muted)]">
                              {row.name.slice(0, 1)}
                            </span>
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="font-medium leading-snug [overflow-wrap:anywhere]">{row.name}</p>
                          <p className="mt-0.5 text-[11px] text-[var(--tlkv-muted)]">
                            {STOCK_STATUS_LABEL[status]}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className={`${TD} font-semibold text-[var(--tlkv-red)]`}>{row.sku}</td>
                    <td className={TD}>{row.brandName || "Không brand"}</td>
                    <td className={TD}>{row.category}</td>
                    <td className={`${TD} text-right tabular-nums text-[var(--tlkv-muted)]`}>
                      {/* Cursor - no-hl-piece-display - 16/12/2026 */}
                      {formatWeightChiOrPiece(row.weightChi, row.purity, {
                        metalClass: row.metalClass,
                        marketClass: row.marketPurityClass,
                        measuredWeightChi: row.measuredWeightChi, // Cursor - silver-chi-by-weight - 18/12/2026
                      })}
                    </td>
                    <td className={`${TD} text-right tabular-nums font-semibold`}>{row.quantity}</td>
                    <td className={`${TD} text-[12px] text-[var(--tlkv-muted)]`}>
                      {row.stockUpdatedAt ? formatViDateTime(row.stockUpdatedAt) : "—"}
                    </td>
                    <td className={`${TD} pr-0 text-right`}>
                      <input
                        type="number"
                        min={1}
                        step={1}
                        max={direction === "OUT" ? row.quantity : undefined}
                        disabled={!canMutate || !checked}
                        value={qtyBySku[row.skuId] ?? (checked ? "1" : "")}
                        onChange={(event) =>
                          setQtyBySku((prev) => ({ ...prev, [row.skuId]: event.target.value }))
                        }
                        className="h-9 w-20 rounded-lg border border-[var(--tlkv-line)] px-2 text-right text-[13px] outline-none disabled:bg-[var(--tlkv-bg)]"
                        aria-label={`Số lượng ${row.sku}`}
                      />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-[12px] text-[var(--tlkv-muted)]">
        <p>
          Hiển thị {filtered.length === 0 ? 0 : safePage * pageSize + 1}–
          {Math.min((safePage + 1) * pageSize, filtered.length)} / {filtered.length} kết quả
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5">
            Số dòng
            <select
              value={pageSize}
              onChange={(event) => {
                setPageSize(Number(event.target.value) as (typeof PAGE_SIZES)[number]);
                setPage(0);
              }}
              className="h-8 rounded-lg border border-[var(--tlkv-line)] px-2 text-[12px]"
            >
              {PAGE_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={safePage === 0}
            onClick={() => setPage(safePage - 1)}
            className="h-8 rounded-lg border border-[var(--tlkv-line)] px-2 disabled:opacity-40"
          >
            Trước
          </button>
          <span>
            {safePage + 1}/{pageCount}
          </span>
          <button
            type="button"
            disabled={safePage + 1 >= pageCount}
            onClick={() => setPage(safePage + 1)}
            className="h-8 rounded-lg border border-[var(--tlkv-line)] px-2 disabled:opacity-40"
          >
            Sau
          </button>
        </div>
      </div>

      <div className="mt-6 border-t border-[var(--tlkv-line)] pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[14px] font-semibold">Lịch sử điều chỉnh</h2>
          <button
            type="button"
            disabled={ledger.length === 0}
            onClick={() => {
              downloadCsv(
                "dieu-chinh-kho.csv",
                [
                  "Thời gian",
                  "Mã hàng",
                  "Sản phẩm",
                  "Khách hàng",
                  "Loại",
                  "SL",
                  "Trước",
                  "Sau",
                  "Lý do",
                ],
                ledger.map((row) => [
                  formatViDateTime(row.createdAt),
                  row.sku,
                  row.name,
                  row.customerName ?? "",
                  ledgerTypeLabel(row.type),
                  row.quantity,
                  row.beforeQuantity,
                  row.afterQuantity,
                  row.reason,
                ]),
              );
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--tlkv-line)] px-3 text-[12px] font-semibold disabled:opacity-40"
          >
            <FileXls size={14} weight="bold" />
            Xuất Excel
          </button>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse text-left text-[13px]">
            <thead className="text-[12px] text-[var(--tlkv-muted)]">
              <tr className="border-b border-[var(--tlkv-line)]">
                <th className={`${TH} pl-0`}>Thời gian</th>
                <th className={TH}>Mã hàng</th>
                <th className={TH}>Sản phẩm</th>
                <th className={TH}>Khách hàng</th>
                <th className={TH}>Loại</th>
                <th className={`${TH} text-right`}>SL</th>
                <th className={`${TH} text-right`}>Trước → sau</th>
                <th className={`${TH} pr-0`}>Lý do</th>
              </tr>
            </thead>
            <tbody>
              {ledger.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-6 text-center text-[var(--tlkv-muted)]">
                    Chưa có điều chỉnh.
                  </td>
                </tr>
              ) : (
                ledger.map((row) => (
                  <tr key={row.id} className="border-b border-[var(--tlkv-line)] last:border-b-0">
                    <td className={`${TD} pl-0 text-[12px] text-[var(--tlkv-muted)]`}>
                      {formatViDateTime(row.createdAt)}
                    </td>
                    <td className={`${TD} font-semibold text-[var(--tlkv-red)]`}>{row.sku}</td>
                    <td className={TD}>{row.name}</td>
                    <td className={TD}>{row.customerName ?? ""}</td>
                    <td className={TD}>{ledgerTypeLabel(row.type)}</td>
                    <td className={`${TD} text-right tabular-nums`}>{row.quantity}</td>
                    <td className={`${TD} text-right tabular-nums`}>
                      {row.beforeQuantity} → {row.afterQuantity}
                    </td>
                    <td className={`${TD} pr-0`}>{row.reason}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {alert ? (
        <ResultAlert alert={alert} onClose={() => setAlert(null)}>
          <button
            type="button"
            onClick={() => setAlert(null)}
            className={`h-10 rounded-lg px-4 text-[13px] font-semibold text-white ${
              alert.tone === "success" ? "bg-[var(--tlkv-green)]" : "bg-[var(--tlkv-red)]"
            }`}
          >
            Đã hiểu
          </button>
        </ResultAlert>
      ) : null}
    </section>
  );
}

function SortButton({
  active,
  dir,
  onClick,
  children,
}: {
  active: boolean;
  dir: "asc" | "desc";
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1 ${active ? "text-[var(--tlkv-text)]" : ""}`}
    >
      {children}
      {active ? <span className="text-[10px]">{dir === "asc" ? "↑" : "↓"}</span> : null}
    </button>
  );
}
