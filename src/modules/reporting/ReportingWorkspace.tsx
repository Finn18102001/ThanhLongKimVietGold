"use client";

import { useEffect, useState, useTransition } from "react";
import { Printer } from "@phosphor-icons/react";
import { formatDong } from "@/shared/lib/money";
import { createEffectAbort, isAbortError, withAbortSignal } from "@/shared/lib/cancellable";
import { formatViDate, formatViDateTime, formatVnIsoDate } from "@/shared/lib/datetime";
import { PAYMENT_LABEL } from "@/modules/invoice/types"; // Cursor - tt-label-thu-chi - 22/12/2026
import { paymentStatusLabel } from "@/modules/invoice/labels"; // Cursor - tt-label-thu-chi - 22/12/2026
import { parseMetalClass, METAL_CLASS_LABELS } from "@/shared/lib/metal-class"; // Cursor - report-excel-void-metal - 22/12/2026
import { EXPORT_LIMIT_OPTIONS, limitExportRows, withExportTime } from "@/shared/lib/csv";
import {
  fetchPurchaseReport,
  fetchReportingSnapshot,
  fetchStaffSalesReport,
  fetchTransactionExport,
} from "./actions";
import type {
  PurchaseReportSnapshot,
  ReportingSnapshot,
  StaffSalesRow,
  TransactionExportRow,
} from "./types";

const REPORT_PAGE_SIZE = 20;

function usePagedRows<T>(rows: T[], pageSize = REPORT_PAGE_SIZE) {
  const [pageIndex, setPageIndex] = useState(0);
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(pageIndex, pageCount - 1);
  const pageRows = rows.slice(safePage * pageSize, safePage * pageSize + pageSize);

  useEffect(() => {
    setPageIndex(0);
  }, [rows]);

  useEffect(() => {
    if (pageIndex !== safePage) setPageIndex(safePage);
  }, [pageIndex, safePage]);

  return {
    pageRows,
    pageIndex: safePage,
    pageCount,
    total: rows.length,
    pageSize,
    setPageIndex,
  };
}

function ReportTablePager({
  total,
  pageIndex,
  pageCount,
  pageSize,
  onPrev,
  onNext,
}: {
  total: number;
  pageIndex: number;
  pageCount: number;
  pageSize: number;
  onPrev: () => void;
  onNext: () => void;
}) {
  if (total <= pageSize) return null;
  const from = pageIndex * pageSize + 1;
  const to = Math.min((pageIndex + 1) * pageSize, total);
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 print:hidden">
      <p className="text-[12px] text-[var(--tlkv-muted)]">
        {from}–{to} / {total} dòng
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={pageIndex === 0}
          onClick={onPrev}
          className="h-8 rounded-md border border-[var(--tlkv-line)] px-3 text-[12px] disabled:opacity-40"
        >
          Trước
        </button>
        <button
          type="button"
          disabled={pageIndex + 1 >= pageCount}
          onClick={onNext}
          className="h-8 rounded-md border border-[var(--tlkv-line)] px-3 text-[12px] disabled:opacity-40"
        >
          Sau
        </button>
      </div>
    </div>
  );
}

export function ReportingWorkspace({
  initial,
  initialPurchase,
}: {
  initial: ReportingSnapshot;
  initialPurchase: PurchaseReportSnapshot;
}) {
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [snapshot, setSnapshot] = useState(initial);
  const [purchase, setPurchase] = useState(initialPurchase);
  const [purchaseBrandId, setPurchaseBrandId] = useState("");
  const [purchaseSkuId, setPurchaseSkuId] = useState("");
  const [purchaseActor, setPurchaseActor] = useState("");
  const [purchaseMspQuery, setPurchaseMspQuery] = useState("");
  const [mspQuery, setMspQuery] = useState("");
  const [staffRows, setStaffRows] = useState<StaffSalesRow[]>([]);
  const [transactions, setTransactions] = useState<TransactionExportRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [exporting, setExporting] = useState(false);
  const [exportLimit, setExportLimit] = useState<number>(0);

  const topProductsPage = usePagedRows(snapshot.topProducts);
  const staffPage = usePagedRows(staffRows);
  const purchaseTopProductsPage = usePagedRows(purchase.topProducts);
  const purchaseTopBrandsPage = usePagedRows(purchase.topBrands);
  const purchaseHistoryPage = usePagedRows(purchase.history);

  const maxRevenue = Math.max(...snapshot.daily.map((row) => row.revenueDong), 1);
  const maxPurchaseDaily = Math.max(
    ...purchase.daily.map((row) => Math.max(row.purchaseDong, row.sellDong)),
    1,
  );

  function refresh(nextFrom = from, nextTo = to) {
    startTransition(async () => {
      try {
        const [nextSnapshot, nextStaff, nextPurchase, nextTransactions] = await Promise.all([
          fetchReportingSnapshot(nextFrom, nextTo),
          fetchStaffSalesReport(nextFrom, nextTo),
          fetchPurchaseReport({
            from: nextFrom,
            to: nextTo,
            brandId: purchaseBrandId || null,
            skuId: purchaseSkuId || null,
            actorEmail: purchaseActor || null,
            mspQuery: purchaseMspQuery || null,
          }),
          fetchTransactionExport(nextFrom, nextTo, mspQuery || null),
        ]);
        setSnapshot(nextSnapshot);
        setStaffRows(nextStaff);
        setPurchase(nextPurchase);
        setTransactions(nextTransactions);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Không tải báo cáo");
      }
    });
  }

  function refreshPurchase(
    nextFrom = from,
    nextTo = to,
    brandId = purchaseBrandId,
    skuId = purchaseSkuId,
    actorEmail = purchaseActor,
    nextMsp = purchaseMspQuery,
  ) {
    startTransition(async () => {
      try {
        const nextPurchase = await fetchPurchaseReport({
          from: nextFrom,
          to: nextTo,
          brandId: brandId || null,
          skuId: skuId || null,
          actorEmail: actorEmail || null,
          mspQuery: nextMsp || null,
        });
        setPurchase(nextPurchase);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Không tải báo cáo mua hàng");
      }
    });
  }

  useEffect(() => {
    const { signal, isStale, cleanup } = createEffectAbort();
    startTransition(async () => {
      try {
        const [rows, exported] = await withAbortSignal(signal, () =>
          Promise.all([
            fetchStaffSalesReport(initial.from, initial.to),
            fetchTransactionExport(initial.from, initial.to),
          ]),
        );
        if (isStale()) return;
        setStaffRows(rows);
        setTransactions(exported);
        setError(null);
      } catch (err) {
        if (isAbortError(err) || isStale()) return;
        setError(err instanceof Error ? err.message : "Không tải doanh số nhân viên");
      }
    });
    return cleanup;
  }, [initial.from, initial.to, startTransition]);

  async function exportTransactions() {
    setExporting(true);
    try {
      const rows = await fetchTransactionExport(from, to, mspQuery || null);
      // PERF-014: always cap (exportLimit 0 = Tất cả ≤ EXPORT_MAX_ROWS)
      const selected = limitExportRows(
        [...rows].sort((a, b) => b.completedAt.localeCompare(a.completedAt)),
        exportLimit,
      );
      downloadTransactionsCsv(selected, from, to);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không xuất được Excel giao dịch");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-4 print:space-y-2">
      <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)] print:shadow-none">
        <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
          <div>
            <h1 className="text-[18px] font-semibold">Báo cáo doanh thu</h1>
            <p className="mt-1 text-[13px] text-[var(--tlkv-muted)]">
              Chỉ tính các đơn bán đã hoàn tất. Trừ các phiếu trả hàng đã xử lý xong. Số liệu lấy
              trực tiếp từ hệ thống, không nhập tay.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
              className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            />
            <input
              type="date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
              className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            />
            <input
              type="search"
              value={mspQuery}
              onChange={(event) => setMspQuery(event.target.value)}
              placeholder="MSP / mã SP"
              aria-label="Tìm theo MSP"
              className="h-10 w-[140px] rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            />
            <button
              type="button"
              disabled={pending}
              onClick={() => refresh()}
              className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white"
            >
              Lọc
            </button>
            <select
              value={exportLimit}
              onChange={(event) => setExportLimit(Number(event.target.value))}
              aria-label="Số dòng giao dịch xuất Excel"
              className="h-10 rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
            >
              {EXPORT_LIMIT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  Xuất {opt.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={exporting || pending}
              onClick={() => void exportTransactions()}
              className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] font-medium"
            >
              {exporting ? "Đang xuất..." : "Xuất Excel giao dịch"}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            >
              <Printer size={16} />
              In / PDF
            </button>
          </div>
        </div>

        {error ? <p className="mt-3 text-[13px] text-[var(--tlkv-red)]">{error}</p> : null}

        <div className={`mt-4 grid grid-cols-1 gap-3 md:grid-cols-4 ${pending ? "opacity-60" : ""}`}>
          <Kpi label="Doanh thu trước hoàn" value={formatDong(snapshot.totalRevenueDong)} />
          <Kpi label="Số hóa đơn" value={String(snapshot.invoiceCount)} />
          <Kpi label="TB / hóa đơn" value={formatDong(snapshot.avgInvoiceDong)} />
          <Kpi
            label="Doanh thu sau hoàn"
            value={formatDong(snapshot.netRevenueDong)}
            hint={`Đã trừ hoàn: ${formatDong(snapshot.returnsTotalDong)}`}
          />
        </div>
      </section>

      <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)] print:shadow-none">
        <h2 className="text-[15px] font-semibold">Doanh thu theo ngày</h2>
        <div className="mt-4 flex h-[192px] items-end gap-2">
          {snapshot.daily.length === 0 ? (
            <p className="text-[13px] text-[var(--tlkv-muted)]">Không có dữ liệu trong khoảng thời gian.</p>
          ) : (
            snapshot.daily.map((row) => {
              const height = Math.max(8, Math.round((row.revenueDong / maxRevenue) * 160));
              return (
                <div key={row.date} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                  <div
                    className="w-full max-w-10 rounded-t-md bg-[var(--tlkv-red)]"
                    style={{ height }}
                    title={formatDong(row.revenueDong)}
                  />
                  <span className="text-[10px] text-[var(--tlkv-muted)]">
                    {row.date.slice(8, 10)}/{row.date.slice(5, 7)}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </section>

      <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)] print:shadow-none">
        <h2 className="text-[15px] font-semibold">Top sản phẩm bán chạy</h2>
        <table className="mt-3 w-full text-left text-[13px]">
          <thead className="text-[12px] text-[var(--tlkv-muted)]">
            <tr className="border-b border-[var(--tlkv-line)]">
              <th className="py-2 font-medium">Mã hàng</th>
              <th className="py-2 font-medium">Sản phẩm</th>
              <th className="py-2 font-medium">SL bán</th>
              <th className="py-2 font-medium">Số chỉ</th>
              <th className="py-2 text-right font-medium">Doanh thu</th>
            </tr>
          </thead>
          <tbody>
            {snapshot.topProducts.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-6 text-[var(--tlkv-muted)]">
                  Chưa có dữ liệu bán.
                </td>
              </tr>
            ) : (
              topProductsPage.pageRows.map((row) => (
                <tr key={row.sku} className="border-b border-[var(--tlkv-line)]">
                  <td className="py-2.5">{row.sku}</td>
                  <td className="py-2.5 font-medium">{row.name}</td>
                  <td className="py-2.5 tabular-nums">{row.quantitySold}</td>
                  <td className="py-2.5 tabular-nums">
                    {row.weightChiSold.toLocaleString("vi-VN", { maximumFractionDigits: 2 })} chỉ
                  </td>
                  <td className="py-2.5 text-right tabular-nums">{formatDong(row.revenueDong)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        <ReportTablePager
          total={topProductsPage.total}
          pageIndex={topProductsPage.pageIndex}
          pageCount={topProductsPage.pageCount}
          pageSize={topProductsPage.pageSize}
          onPrev={() => topProductsPage.setPageIndex((p) => Math.max(0, p - 1))}
          onNext={() =>
            topProductsPage.setPageIndex((p) => Math.min(topProductsPage.pageCount - 1, p + 1))
          }
        />
      </section>

      <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)] print:shadow-none">
        <h2 className="text-[15px] font-semibold">Doanh số nhân viên</h2>
        <p className="mt-1 text-[13px] text-[var(--tlkv-muted)]">
          Theo khoảng ngày đang lọc. Chỉ Admin mới xem được số liệu này.
        </p>
        <table className={`mt-3 w-full text-left text-[13px] ${pending ? "opacity-60" : ""}`}>
          <thead className="text-[12px] text-[var(--tlkv-muted)]">
            <tr className="border-b border-[var(--tlkv-line)]">
              <th className="py-2 font-medium">Nhân viên</th>
              <th className="py-2 font-medium">Số hóa đơn</th>
              <th className="py-2 text-right font-medium">Doanh thu</th>
              <th className="py-2 text-right font-medium">Đã thu</th>
              <th className="py-2 text-right font-medium">Còn lại</th>
            </tr>
          </thead>
          <tbody>
            {staffRows.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-6 text-[var(--tlkv-muted)]">
                  Chưa có doanh số trong khoảng này.
                </td>
              </tr>
            ) : (
              staffPage.pageRows.map((row) => (
                <tr key={row.actorEmail} className="border-b border-[var(--tlkv-line)]">
                  <td className="py-2.5 font-medium">
                    {row.actorEmail.split("@")[0] ?? row.actorEmail}
                  </td>
                  <td className="py-2.5 tabular-nums">{row.invoiceCount}</td>
                  <td className="py-2.5 text-right tabular-nums">{formatDong(row.grossDong)}</td>
                  <td className="py-2.5 text-right tabular-nums">
                    {formatDong(row.collectedDong)}
                  </td>
                  <td className="py-2.5 text-right tabular-nums">
                    {formatDong(row.remainingDong)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        <ReportTablePager
          total={staffPage.total}
          pageIndex={staffPage.pageIndex}
          pageCount={staffPage.pageCount}
          pageSize={staffPage.pageSize}
          onPrev={() => staffPage.setPageIndex((p) => Math.max(0, p - 1))}
          onNext={() => staffPage.setPageIndex((p) => Math.min(staffPage.pageCount - 1, p + 1))}
        />
      </section>

      <TransactionTable rows={transactions} pending={pending} />

      <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)] print:shadow-none">
        <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
          <div>
            <h2 className="text-[18px] font-semibold">Báo cáo Mua hàng / Nhập hàng</h2>
            <p className="mt-1 text-[13px] text-[var(--tlkv-muted)]">
              Theo dõi giá trị nhập, số lượng nhập và đối chiếu với bán hàng trong cùng khoảng ngày.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={purchaseBrandId}
              onChange={(e) => setPurchaseBrandId(e.target.value)}
              className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            >
              <option value="">Tất cả thương hiệu</option>
              {purchase.filterOptions.brands.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              value={purchaseSkuId}
              onChange={(e) => setPurchaseSkuId(e.target.value)}
              className="h-10 max-w-[220px] rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            >
              <option value="">Tất cả sản phẩm</option>
              {purchase.filterOptions.products.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              value={purchaseActor}
              onChange={(e) => setPurchaseActor(e.target.value)}
              className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            >
              <option value="">Tất cả nhân viên</option>
              {purchase.filterOptions.staff.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
            <input
              type="search"
              value={purchaseMspQuery}
              onChange={(e) => setPurchaseMspQuery(e.target.value)}
              placeholder="MSP / mã SP"
              aria-label="Tìm mua hàng theo MSP"
              className="h-10 w-[140px] rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            />
            <button
              type="button"
              disabled={pending}
              onClick={() => refreshPurchase()}
              className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white"
            >
              Lọc mua hàng
            </button>
          </div>
        </div>

        <div className={`mt-4 grid grid-cols-1 gap-3 md:grid-cols-3 ${pending ? "opacity-60" : ""}`}>
          <Kpi label="Tổng giá trị nhập" value={formatDong(purchase.totalPurchaseDong)} />
          <Kpi label="Tổng sản phẩm nhập" value={String(purchase.quantityPurchased)} />
          <Kpi label="Số phiếu mua hàng" value={String(purchase.voucherCount)} />
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-lg border border-[var(--tlkv-line)] px-4 py-3">
            <p className="text-[12px] font-semibold text-[var(--tlkv-muted)]">MUA HÀNG</p>
            <p className="mt-2 text-[15px] font-semibold">
              Tổng giá trị nhập: {formatDong(purchase.totalPurchaseDong)}
            </p>
            <p className="mt-1 text-[13px] text-[var(--tlkv-muted)]">
              Số lượng nhập: {purchase.quantityPurchased} sản phẩm
            </p>
          </div>
          <div className="rounded-lg border border-[var(--tlkv-line)] px-4 py-3">
            <p className="text-[12px] font-semibold text-[var(--tlkv-muted)]">BÁN HÀNG</p>
            <p className="mt-2 text-[15px] font-semibold">
              Tổng giá trị bán: {formatDong(purchase.totalSellDong)}
            </p>
            <p className="mt-1 text-[13px] text-[var(--tlkv-muted)]">
              Số lượng bán: {purchase.quantitySold} sản phẩm
            </p>
          </div>
        </div>

        <h3 className="mt-5 text-[14px] font-semibold">Giá trị mua / bán theo ngày</h3>
        <div className="mt-3 flex h-[160px] items-end gap-2">
          {purchase.daily.map((row) => {
            const buyH = Math.max(4, Math.round((row.purchaseDong / maxPurchaseDaily) * 130));
            const sellH = Math.max(4, Math.round((row.sellDong / maxPurchaseDaily) * 130));
            return (
              <div key={row.date} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                <div className="flex w-full max-w-10 items-end justify-center gap-0.5">
                  <div
                    className="w-[45%] rounded-t-md bg-[var(--tlkv-amber)]"
                    style={{ height: buyH }}
                    title={`Mua: ${formatDong(row.purchaseDong)}`}
                  />
                  <div
                    className="w-[45%] rounded-t-md bg-[var(--tlkv-red)]"
                    style={{ height: sellH }}
                    title={`Bán: ${formatDong(row.sellDong)}`}
                  />
                </div>
                <span className="text-[10px] text-[var(--tlkv-muted)]">
                  {row.date.slice(8, 10)}/{row.date.slice(5, 7)}
                </span>
              </div>
            );
          })}
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 xl:grid-cols-2">
          <div>
            <h3 className="text-[14px] font-semibold">Sản phẩm nhập nhiều</h3>
            <table className="mt-2 w-full text-left text-[13px]">
              <thead className="text-[12px] text-[var(--tlkv-muted)]">
                <tr className="border-b border-[var(--tlkv-line)]">
                  <th className="py-2 font-medium">Mã</th>
                  <th className="py-2 font-medium">Sản phẩm</th>
                  <th className="py-2 text-right font-medium">SL</th>
                  <th className="py-2 text-right font-medium">Giá trị</th>
                </tr>
              </thead>
              <tbody>
                {purchase.topProducts.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-4 text-[var(--tlkv-muted)]">
                      Chưa có dữ liệu mua.
                    </td>
                  </tr>
                ) : (
                  purchaseTopProductsPage.pageRows.map((row) => (
                    <tr key={row.skuId} className="border-b border-[var(--tlkv-line)]">
                      <td className="py-2 font-mono text-[12px]">{row.sku}</td>
                      <td className="py-2">{row.name}</td>
                      <td className="py-2 text-right tabular-nums">{row.quantity}</td>
                      <td className="py-2 text-right tabular-nums">
                        {formatDong(row.totalDong)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            <ReportTablePager
              total={purchaseTopProductsPage.total}
              pageIndex={purchaseTopProductsPage.pageIndex}
              pageCount={purchaseTopProductsPage.pageCount}
              pageSize={purchaseTopProductsPage.pageSize}
              onPrev={() => purchaseTopProductsPage.setPageIndex((p) => Math.max(0, p - 1))}
              onNext={() =>
                purchaseTopProductsPage.setPageIndex((p) =>
                  Math.min(purchaseTopProductsPage.pageCount - 1, p + 1),
                )
              }
            />
          </div>
          <div>
            <h3 className="text-[14px] font-semibold">Thương hiệu nhập nhiều</h3>
            <table className="mt-2 w-full text-left text-[13px]">
              <thead className="text-[12px] text-[var(--tlkv-muted)]">
                <tr className="border-b border-[var(--tlkv-line)]">
                  <th className="py-2 font-medium">Thương hiệu</th>
                  <th className="py-2 text-right font-medium">SL</th>
                  <th className="py-2 text-right font-medium">Giá trị</th>
                </tr>
              </thead>
              <tbody>
                {purchase.topBrands.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-4 text-[var(--tlkv-muted)]">
                      Chưa có dữ liệu mua.
                    </td>
                  </tr>
                ) : (
                  purchaseTopBrandsPage.pageRows.map((row) => (
                    <tr
                      key={row.brandId ?? row.brandName}
                      className="border-b border-[var(--tlkv-line)]"
                    >
                      <td className="py-2">{row.brandName}</td>
                      <td className="py-2 text-right tabular-nums">{row.quantity}</td>
                      <td className="py-2 text-right tabular-nums">
                        {formatDong(row.totalDong)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            <ReportTablePager
              total={purchaseTopBrandsPage.total}
              pageIndex={purchaseTopBrandsPage.pageIndex}
              pageCount={purchaseTopBrandsPage.pageCount}
              pageSize={purchaseTopBrandsPage.pageSize}
              onPrev={() => purchaseTopBrandsPage.setPageIndex((p) => Math.max(0, p - 1))}
              onNext={() =>
                purchaseTopBrandsPage.setPageIndex((p) =>
                  Math.min(purchaseTopBrandsPage.pageCount - 1, p + 1),
                )
              }
            />
          </div>
        </div>

        <h3 className="mt-5 text-[14px] font-semibold">Lịch sử giao dịch mua hàng</h3>
        <table className="mt-2 w-full text-left text-[13px]">
          <thead className="text-[12px] text-[var(--tlkv-muted)]">
            <tr className="border-b border-[var(--tlkv-line)]">
              <th className="py-2 font-medium">Mã phiếu</th>
              <th className="py-2 font-medium">Khách</th>
              <th className="py-2 font-medium">Nhân viên</th>
              <th className="py-2 text-right font-medium">SL</th>
              <th className="py-2 text-right font-medium">Giá trị</th>
            </tr>
          </thead>
          <tbody>
            {purchase.history.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-4 text-[var(--tlkv-muted)]">
                  Chưa có phiếu mua trong khoảng lọc.
                </td>
              </tr>
            ) : (
              purchaseHistoryPage.pageRows.map((row) => (
                <tr key={row.buyNo} className="border-b border-[var(--tlkv-line)]">
                  <td className="py-2 font-mono text-[12px]">{row.buyNo}</td>
                  <td className="py-2">{row.customerName}</td>
                  <td className="py-2">{row.actorEmail.split("@")[0] ?? row.actorEmail}</td>
                  <td className="py-2 text-right tabular-nums">{row.quantity}</td>
                  <td className="py-2 text-right tabular-nums">{formatDong(row.totalDong)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        <ReportTablePager
          total={purchaseHistoryPage.total}
          pageIndex={purchaseHistoryPage.pageIndex}
          pageCount={purchaseHistoryPage.pageCount}
          pageSize={purchaseHistoryPage.pageSize}
          onPrev={() => purchaseHistoryPage.setPageIndex((p) => Math.max(0, p - 1))}
          onNext={() =>
            purchaseHistoryPage.setPageIndex((p) =>
              Math.min(purchaseHistoryPage.pageCount - 1, p + 1),
            )
          }
        />
      </section>
    </div>
  );
}

function paymentBalanceLabel(remainingDong: number): string {
  if (remainingDong > 0) return formatDong(remainingDong);
  if (remainingDong < 0) return `Thừa ${formatDong(Math.abs(remainingDong))}`;
  return formatDong(0);
}

function TransactionTable({
  rows,
  pending,
}: {
  rows: TransactionExportRow[];
  pending: boolean;
}) {
  const page = usePagedRows(rows, REPORT_PAGE_SIZE);
  return (
    <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)] print:shadow-none">
      <h2 className="text-[15px] font-semibold">Giao dịch trong khoảng lọc</h2>
      <p className="mt-1 text-[13px] text-[var(--tlkv-muted)]">
        {rows.length} dòng sản phẩm. Tổng tiền = tổng chứng từ đã lưu (gồm công/phụ thu). File Excel xuất toàn bộ.
      </p>
      <div className={`mt-3 overflow-x-auto ${pending ? "opacity-60" : ""}`}>
        <table className="w-full min-w-[1280px] text-left text-[13px]">
          <thead className="text-[12px] text-[var(--tlkv-muted)]">
            <tr className="border-b border-[var(--tlkv-line)]">
              <th className="py-2 pr-3 font-medium">Mã phiếu</th>
              <th className="py-2 pr-3 font-medium">Khách hàng</th>
              <th className="py-2 pr-3 font-medium">Sản phẩm</th>
              <th className="py-2 pr-3 text-right font-medium">Đơn giá</th>
              <th className="py-2 pr-3 text-right font-medium">Số cái</th>
              <th className="py-2 pr-3 text-right font-medium">Số chỉ</th>
              <th className="py-2 pr-3 text-right font-medium">Công</th>
              <th className="py-2 pr-3 text-right font-medium">Phụ thu thêm</th>
              <th className="py-2 pr-3 text-right font-medium">Tổng tiền</th>
              <th className="py-2 pr-3 text-right font-medium">Đã thanh toán</th>
              <th className="py-2 pr-3 text-right font-medium">Còn phải thanh toán</th>
              <th className="py-2 pr-3 font-medium">Trạng thái thanh toán</th>
              <th className="py-2 pr-3 font-medium">Hình thức thanh toán</th>
              <th className="py-2 font-medium">Trạng thái trả vàng</th>
            </tr>
          </thead>
          <tbody>
            {page.pageRows.length === 0 ? (
              <tr>
                <td colSpan={14} className="py-6 text-[var(--tlkv-muted)]">
                  Chưa có giao dịch trong khoảng này.
                </td>
              </tr>
            ) : (
              page.pageRows.map((row, index) => (
                <tr
                  key={`${row.code}-${row.sku}-${page.pageIndex}-${index}`}
                  className="border-b border-[var(--tlkv-line)]"
                >
                  <td className="py-2.5 pr-3 whitespace-nowrap">
                    <p className="font-medium">{row.code}</p>
                    <p className="text-[11px] text-[var(--tlkv-muted)]">{TYPE_LABEL[row.type]}</p>
                  </td>
                  <td className="py-2.5 pr-3 max-w-[160px] truncate">{row.customerName}</td>
                  <td className="py-2.5 pr-3 max-w-[200px] truncate">{row.productName}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{formatDong(row.unitPriceDong)}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{row.quantitySold}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">
                    {Number(row.weightChiSold.toFixed(4)).toLocaleString("vi-VN")}
                  </td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{formatDong(row.laborFinalDong)}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{formatDong(row.extraChargesDong)}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums font-medium">{formatDong(row.totalDong)}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{formatDong(row.paidDong)}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">
                    {paymentBalanceLabel(row.remainingDong)}
                  </td>
                  <td className="py-2.5 pr-3 whitespace-nowrap">
                    {reportPaymentStatusLabel(row)} {/* Cursor - report-excel-void-metal - 22/12/2026 */}
                  </td>
                  <td className="py-2.5 pr-3 whitespace-nowrap">
                    {row.paymentMethod ? (PAYMENT_LABEL[row.paymentMethod] ?? row.paymentMethod) : "-"}
                  </td>
                  <td className="py-2.5 whitespace-nowrap">{row.goldReturnStatus || "-"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <ReportTablePager
        total={page.total}
        pageIndex={page.pageIndex}
        pageCount={page.pageCount}
        pageSize={page.pageSize}
        onPrev={() => page.setPageIndex((p) => Math.max(0, p - 1))}
        onNext={() => page.setPageIndex((p) => Math.min(page.pageCount - 1, p + 1))}
      />
    </section>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg bg-[var(--tlkv-bg)] px-4 py-3">
      <p className="text-[12px] text-[var(--tlkv-muted)]">{label}</p>
      <p className="mt-1 text-[20px] font-bold">{value}</p>
      {hint ? <p className="mt-1 text-[11px] text-[var(--tlkv-muted)]">{hint}</p> : null}
    </div>
  );
}

const TYPE_LABEL: Record<TransactionExportRow["type"], string> = {
  SELL: "Bán",
  BUY: "Mua vào",
};

// START - Cursor - report-excel-void-metal - 22/12/2026
/** Trạng thái TT: hủy → Đã hủy hóa đơn; PAID → Bán "Đã thu tiền" / Mua "Đã thanh toán". */
function reportPaymentStatusLabel(row: TransactionExportRow): string {
  if (row.isVoided) return paymentStatusLabel("VOIDED");
  return paymentStatusLabel(row.paymentStatus, row.type === "BUY" ? "BUY" : null);
}

function reportMetalClassLabel(row: TransactionExportRow): string {
  const parsed = parseMetalClass(row.metalClass);
  return parsed ? METAL_CLASS_LABELS[parsed] : "";
}
// END - Cursor - report-excel-void-metal - 22/12/2026

function totalBeforeAdjustmentDong(row: TransactionExportRow): number | "" {
  if (row.referenceUnitPriceDong == null || !Number.isFinite(row.quantitySold)) return "";
  return Math.round(row.referenceUnitPriceDong * row.quantitySold);
}

function downloadTransactionsCsv(rows: TransactionExportRow[], from: string, to: string) {
  const header = [
    "Loại",
    "Mã phiếu",
    "Số hóa đơn",
    "Khách hàng",
    "SĐT",
    "CCCD khách hàng",
    "Mã hàng",
    "Thương hiệu",
    "Tên sản phẩm",
    "Loại vàng/bạc", // Cursor - report-excel-void-metal - 22/12/2026
    "Hàm lượng",
    "Hàm lượng thật",
    "Giá Vốn",
    "Đơn giá",
    "Số cái",
    "Số chỉ",
    "Công",
    "Phụ thu thêm",
    "Tổng tiền trước điều chỉnh",
    "Tổng tiền",
    "Đã thanh toán",
    "Còn phải thanh toán",
    "Ghi chú còn phải",
    "Trạng thái thanh toán",
    "Hình thức thanh toán",
    "Ngày hẹn trả tiền",
    "Ngày trả tiền",
    "Người bán",
    "Hoàn tất lúc",
    "Ghi chú",
    "Trạng thái trả vàng",
    "Ngày hẹn trả vàng",
    "Thời gian trả vàng",
  ];
  const lines = rows.map((row) =>
    [
      TYPE_LABEL[row.type],
      row.code,
      row.invoiceNo ?? "",
      row.customerName,
      row.customerPhone,
      row.customerCccd,
      row.sku,
      row.brandName,
      row.productName,
      reportMetalClassLabel(row), // Cursor - report-excel-void-metal - 22/12/2026
      row.purity,
      row.realPurity,
      row.costUnitPriceDong ?? "",
      row.unitPriceDong,
      row.quantitySold,
      Number(row.weightChiSold.toFixed(4)),
      row.laborFinalDong,
      row.extraChargesDong,
      totalBeforeAdjustmentDong(row),
      row.totalDong,
      row.paidDong,
      row.remainingDong,
      row.remainingDong < 0
        ? `Thừa ${Math.abs(row.remainingDong)}`
        : row.remainingDong > 0
          ? "Còn thiếu"
          : "Đủ",
      reportPaymentStatusLabel(row), // Cursor - report-excel-void-metal - 22/12/2026
      row.paymentMethod ? (PAYMENT_LABEL[row.paymentMethod] ?? row.paymentMethod) : "",
      row.dueDate ? formatViDate(String(row.dueDate).slice(0, 10)) : "",
      row.lastPaidAt ? formatViDateTime(row.lastPaidAt) : "",
      row.actorEmail,
      formatViDateTime(row.completedAt),
      row.note,
      row.goldReturnStatus,
      row.goldReturnDueAt ? formatViDate(formatVnIsoDate(row.goldReturnDueAt)) : "",
      row.goldReturnedAt ? formatViDateTime(row.goldReturnedAt) : "",
    ]
      .map((cell) => `"${String(cell).replaceAll('"', '""')}"`)
      .join(","),
  );
  const csv = `\uFEFF${[header.join(","), ...lines].join("\n")}`;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = withExportTime("tlkv-giao-dich.csv");
  anchor.click();
  URL.revokeObjectURL(url);
}
