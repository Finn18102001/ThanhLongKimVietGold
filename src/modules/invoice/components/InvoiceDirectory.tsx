"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { DownloadSimple, Eye, MagnifyingGlass } from "@phosphor-icons/react";
import { formatDong } from "@/shared/lib/money";
import { formatViDateTime } from "@/shared/lib/datetime";
import { EXPORT_LIMIT_OPTIONS, withExportTime } from "@/shared/lib/csv";
import { getBuy } from "@/modules/purchase/actions";
import { BuyDetailDrawer } from "@/modules/purchase/components/BuyDetailDrawer";
import type { BuyDetail } from "@/modules/purchase/types";
import {
  benchmarkInvoiceExport,
  exportInvoiceCsv,
  fetchInvoiceDetail,
  fetchStockReceiptDetail,
  searchInvoices,
} from "../actions";
import { formatActionError } from "@/shared/lib/action-result";
import { createEffectAbort, isAbortError, withAbortSignal } from "@/shared/lib/cancellable";
import {
  documentTypeLabel,
  effectivePaymentStatus,
  formatInvoicePhone,
  invoiceLifecycleBadgeClass,
  invoiceLifecycleLabel,
  invoiceLifecycleStatus,
  invoiceNeedsFollowUp,
  paymentBadgeClass,
  paymentLabel,
  paymentStatusLabel,
  truncateInvoiceNote,
} from "../labels";
import type {
  DocumentType,
  GoldDeliveryFilter,
  InvoiceDetail,
  InvoiceListPage,
  InvoiceListRow,
  PaymentStatusFilter,
  ReceiveAccountKind,
} from "../types";
import type { StockReceiptDetail } from "../types-receipt";
import { InvoiceDrawer, InvoiceDrawerSkeleton } from "./InvoiceDrawer";
import { PaymentStatusMultiSelect } from "./PaymentStatusMultiSelect";
import { StockReceiptDrawer } from "./StockReceiptDrawer";
import { BranchScopeSelect } from "@/modules/branch/components/BranchScopeSelect";

const SEARCH_DEBOUNCE_MS = 350;

const PAGE_SIZES = [5, 10, 20] as const;
const DOCUMENT_TYPE_OPTIONS: { value: "" | DocumentType; label: string }[] = [
  { value: "", label: "Loại: Tất cả" },
  { value: "SALE_TO_CUSTOMER", label: "Bán cho khách" },
  { value: "PURCHASE_FROM_CUSTOMER", label: "Mua từ khách" },
  { value: "STOCK_RECEIPT", label: "Nhập hàng" },
];
const GOLD_DELIVERY_OPTIONS: { value: "" | GoldDeliveryFilter; label: string }[] = [
  { value: "", label: "Trả vàng: Tất cả" },
  { value: "UNFULFILLED", label: "Chưa trả vàng" },
  { value: "DELIVERED", label: "Đã trả vàng" },
];
const PAYMENT_METHOD_OPTIONS: { value: "" | "CASH" | "TRANSFER"; label: string }[] = [
  { value: "", label: "Phương thức TT: Tất cả" },
  { value: "CASH", label: "Tiền mặt" },
  { value: "TRANSFER", label: "Chuyển khoản" },
];
const ACCOUNT_KIND_OPTIONS: { value: "" | ReceiveAccountKind; label: string }[] = [
  { value: "", label: "Loại tài khoản: Tất cả" },
  { value: "COMPANY", label: "Tài khoản công ty" },
  { value: "PERSONAL", label: "Tài khoản cá nhân" },
];

export function InvoiceDirectory({
  initial,
  canVoidInvoice = false,
  canSeeStockReceipt = false,
  canSeeAllBranches = false,
  initialAllBranches = false,
  initialFrom = "",
  initialTo = "",
}: {
  initial: InvoiceListPage;
  canVoidInvoice?: boolean;
  canSeeStockReceipt?: boolean;
  canSeeAllBranches?: boolean;
  initialAllBranches?: boolean;
  /** Prefill date filter to match SSR list window (perf default). */
  initialFrom?: string;
  initialTo?: string;
}) {
  const documentTypeOptions = canSeeStockReceipt
    ? DOCUMENT_TYPE_OPTIONS
    : DOCUMENT_TYPE_OPTIONS.filter((opt) => opt.value !== "STOCK_RECEIPT");
  const canReversePurchase = canVoidInvoice;
  const [page, setPage] = useState(initial);
  const [query, setQuery] = useState("");
  // START - ECO0692_ANHNT - perf-cashflow-invoice - 16/12/2026
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  // END - ECO0692_ANHNT - perf-cashflow-invoice - 16/12/2026
  const [paymentStatuses, setPaymentStatuses] = useState<PaymentStatusFilter[]>([]);
  const [documentType, setDocumentType] = useState<"" | DocumentType>("");
  const [goldDelivery, setGoldDelivery] = useState<"" | GoldDeliveryFilter>("");
  const [paymentMethod, setPaymentMethod] = useState<"" | "CASH" | "TRANSFER">("");
  const [receiveAccountKind, setReceiveAccountKind] = useState<"" | ReceiveAccountKind>("");
  const [allBranches, setAllBranches] = useState(initialAllBranches);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<InvoiceDetail | null>(null);
  const [detailLoadingNo, setDetailLoadingNo] = useState<string | null>(null);
  const [receiptDetail, setReceiptDetail] = useState<StockReceiptDetail | null>(null);
  const [buyDetail, setBuyDetail] = useState<BuyDetail | null>(null);
  const [exporting, setExporting] = useState(false);
  const [benchmarking, setBenchmarking] = useState(false);
  const [exportLimit, setExportLimit] = useState<number>(50);
  const [exportStats, setExportStats] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const searchParams = useSearchParams();
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestSeqRef = useRef(0);

  function paymentStatusParam(statuses: PaymentStatusFilter[] = paymentStatuses): string | null {
    if (statuses.length === 0) return null;
    return statuses.join(",");
  }

  const currentPage = Math.floor(page.offset / page.limit) + 1;
  const pageCount = Math.max(1, Math.ceil(page.total / page.limit));
  const fromRow = page.total === 0 ? 0 : page.offset + 1;
  const toRow = Math.min(page.offset + page.items.length, page.total);

  const pages = useMemo(() => pageNumbers(currentPage, pageCount), [currentPage, pageCount]);

  const searchCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
      searchCleanupRef.current?.();
      searchCleanupRef.current = null;
    };
  }, []);

  function refresh(next: {
    query?: string;
    from?: string;
    to?: string;
    paymentStatuses?: PaymentStatusFilter[];
    documentType?: "" | DocumentType;
    goldDelivery?: "" | GoldDeliveryFilter;
    paymentMethod?: "" | "CASH" | "TRANSFER";
    receiveAccountKind?: "" | ReceiveAccountKind;
    allBranches?: boolean;
    limit?: number;
    offset?: number;
  }) {
    const nextQuery = next.query ?? query;
    const nextFrom = next.from ?? from;
    const nextTo = next.to ?? to;
    const nextPayStatuses = next.paymentStatuses ?? paymentStatuses;
    const nextDocumentType = next.documentType ?? documentType;
    const nextGoldDelivery = next.goldDelivery ?? goldDelivery;
    const nextPaymentMethod = next.paymentMethod ?? paymentMethod;
    const nextAccountKind = next.receiveAccountKind ?? receiveAccountKind;
    const nextAllBranches = next.allBranches ?? allBranches;
    const nextLimit = next.limit ?? page.limit;
    const nextOffset = next.offset ?? 0;
    const seq = ++requestSeqRef.current;
    searchCleanupRef.current?.();
    const { signal, isStale, cleanup } = createEffectAbort();
    searchCleanupRef.current = cleanup;
    startTransition(async () => {
      try {
        const result = await withAbortSignal(signal, () =>
          searchInvoices({
            query: nextQuery,
            from: nextFrom || null,
            to: nextTo || null,
            paymentStatus: paymentStatusParam(nextPayStatuses),
            documentType: nextDocumentType || null,
            goldDelivery: nextGoldDelivery || null,
            paymentMethod: nextPaymentMethod || null,
            receiveAccountKind: nextAccountKind || null,
            allBranches: nextAllBranches,
            limit: nextLimit,
            offset: nextOffset,
          }),
        );
        if (seq !== requestSeqRef.current || isStale()) return;
        setPage(result);
        setError(null);
      } catch (err) {
        if (isAbortError(err) || seq !== requestSeqRef.current || isStale()) return;
        setError(err instanceof Error ? err.message : "Không tải được hóa đơn.");
      }
    });
  }

  function scheduleSearch(nextQuery: string) {
    setQuery(nextQuery);
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => {
      refresh({ query: nextQuery, offset: 0 });
    }, SEARCH_DEBOUNCE_MS);
  }

  useEffect(() => {
    const q = searchParams.get("q")?.trim();
    const payRaw = searchParams.get("paymentStatus")?.trim();
    const allowed: PaymentStatusFilter[] = [
      "PARTIALLY_PAID",
      "PAID",
      "UNPAID",
      "OVERDUE",
      "VOIDED",
    ];
    const fromUrl = (payRaw ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter((s): s is PaymentStatusFilter =>
        (allowed as string[]).includes(s),
      );
    if (fromUrl.length > 0) setPaymentStatuses(fromUrl);
    if (!q && fromUrl.length === 0) return;
    if (q) setQuery(q);
    refresh({
      query: q || query,
      paymentStatuses: fromUrl.length > 0 ? fromUrl : paymentStatuses,
      offset: 0,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- áp dụng theo query trên URL
  }, [searchParams]);

  async function openDetail(invoiceNo: string) {
    setReceiptDetail(null);
    setBuyDetail(null);
    setDetail(null);
    setDetailLoadingNo(invoiceNo);
    setError(null);
    const result = await fetchInvoiceDetail(invoiceNo);
    setDetailLoadingNo(null);
    if (!result.ok) {
      setError(formatActionError(result.message, "Không tải được chi tiết hóa đơn."));
      return;
    }
    setDetail(result.data);
  }

  async function openReceiptDetail(receiptId: string) {
    setDetail(null);
    const result = await fetchStockReceiptDetail(receiptId);
    if (!result.ok) {
      setError(formatActionError(result.message, "Không tải được chi tiết phiếu nhập."));
      return;
    }
    setReceiptDetail(result.data);
    setError(null);
  }

  async function openBuyDetail(buyId: string) {
    try {
      setDetail(null);
      setReceiptDetail(null);
      setBuyDetail(await getBuy(buyId));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tải được phiếu mua từ khách.");
    }
  }

  function openRow(row: InvoiceListRow) {
    if (row.documentType === "PURCHASE_FROM_CUSTOMER") {
      void openBuyDetail(row.id);
      return;
    }
    if (row.documentType === "STOCK_RECEIPT") {
      void openReceiptDetail(row.id);
      return;
    }
    void openDetail(row.invoiceNo);
  }

  function exportFilter() {
    return {
      query,
      from: from || null,
      to: to || null,
      paymentStatus: paymentStatusParam(),
      documentType: documentType || null,
      goldDelivery: goldDelivery || null,
      paymentMethod: paymentMethod || null,
      receiveAccountKind: receiveAccountKind || null,
      allBranches,
      limit: exportLimit,
    };
  }

  // START - ECO0692_ANHNT - invoice-export-xlsx-p1 - 14/12/2026
  // START - ECO0692_ANHNT - invoice-export-silent-ok - 14/12/2026
  async function onExport() {
    if (exporting || benchmarking) return;
    setExporting(true);
    setError(null);
    setExportStats(null);
    try {
      const result = await exportInvoiceCsv(exportFilter());
      if (!result.ok) {
        const msg = formatActionError(
          result.message,
          "Không xuất được Excel. Thu hẹp bộ lọc hoặc thử giới hạn nhỏ hơn.",
        );
        setError(msg);
        window.alert(msg);
        return;
      }
      const binary = atob(result.data.xlsxBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      const blob = new Blob([bytes], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = withExportTime("chung-tu.xlsx");
      link.click();
      URL.revokeObjectURL(url);
      // Thành công: chỉ tải file, không thông báo / hard-cap.
    } catch (err) {
      const msg = formatActionError(
        err,
        "Không xuất được Excel. Thu hẹp bộ lọc hoặc thử giới hạn nhỏ hơn.",
      );
      setError(msg);
      window.alert(msg);
    } finally {
      setExporting(false);
    }
  }
  // END - ECO0692_ANHNT - invoice-export-silent-ok - 14/12/2026
  // END - ECO0692_ANHNT - invoice-export-xlsx-p1 - 14/12/2026

  /** Chạy trước (chunk 100) và sau (1 RPC) trên cùng filter — không tải file. */
  async function onBenchmark() {
    if (exporting || benchmarking) return;
    setBenchmarking(true);
    setError(null);
    setExportStats(null);
    try {
      const result = await benchmarkInvoiceExport(exportFilter());
      if (!result.ok) {
        setError(formatActionError(result.message, "Không đo được tốc độ xuất."));
        return;
      }
      const { before, after, targetDocs } = result.data;
      const fmt = (label: string, row: typeof before) => {
        const mb = (row.fileBytes / (1024 * 1024)).toFixed(2);
        return (
          `${label}: Query ${row.timing.queryMs}ms · XLSX ${row.timing.csvMs}ms · ` +
          `Σ ${row.timing.serverTotalMs}ms · ${row.timing.rpcCalls} RPC · ` +
          `${row.exportedDocuments} CT / ${row.lineCount} dòng / ${mb} MB`
        );
      };
      const speedup =
        before.timing.serverTotalMs > 0
          ? (before.timing.serverTotalMs / Math.max(after.timing.serverTotalMs, 1)).toFixed(2)
          : "—";
      setExportStats(
        `Đo target ${targetDocs} CT (cùng bộ lọc).\n` +
          `${fmt("TRƯỚC (chunk 100)", before)}\n` +
          `${fmt("SAU (1 RPC)", after)}\n` +
          `Speedup server ~${speedup}× (query+build CSV; chưa gồm Blob trình duyệt).`,
      );
    } catch (err) {
      setError(formatActionError(err, "Không đo được tốc độ xuất."));
    } finally {
      setBenchmarking(false);
    }
  }

  return (
    <>
      <div className="mt-4 flex flex-col gap-2">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label className="relative w-full max-w-md">
            <MagnifyingGlass
              size={16}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--tlkv-faint)]"
            />
            <input
              value={query}
              onChange={(event) => scheduleSearch(event.target.value)}
              placeholder="Tìm số chứng từ, tên khách, SĐT"
              className="h-10 w-full rounded-lg border border-[var(--tlkv-line)] bg-white pr-3 pl-9 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
            />
          </label>
          {canSeeAllBranches ? (
            <BranchScopeSelect
              allBranches={allBranches}
              onChange={(next) => {
                setAllBranches(next);
                refresh({ allBranches: next, offset: 0 });
              }}
            />
          ) : null}
          <select
            value={exportLimit}
            onChange={(event) => setExportLimit(Number(event.target.value))}
            aria-label="Số chứng từ xuất Excel"
            className="h-10 shrink-0 rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
          >
            {EXPORT_LIMIT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                Xuất {opt.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void onExport()}
            disabled={exporting || benchmarking || page.total === 0}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--tlkv-red)] px-3 text-[13px] font-semibold text-white transition active:scale-[0.98] disabled:opacity-40"
          >
            <DownloadSimple size={16} />
            {exporting ? "Đang xuất..." : "Xuất Excel"}
          </button>
          <button
            type="button"
            onClick={() => void onBenchmark()}
            disabled={exporting || benchmarking || page.total === 0}
            className="inline-flex h-10 shrink-0 items-center rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[13px] font-medium transition active:scale-[0.98] disabled:opacity-40"
          >
            {benchmarking ? "Đang đo..." : "Đo trước/sau"}
          </button>
        </div>
        {exportStats ? (
          <p className="whitespace-pre-line text-[12px] text-[var(--tlkv-muted)]">{exportStats}</p>
        ) : null}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-7">
          <select
            value={documentType}
            onChange={(event) => {
              const value = event.target.value as "" | DocumentType;
              setDocumentType(value);
              refresh({ documentType: value, offset: 0 });
            }}
            aria-label="Loại chứng từ"
            className="h-10 min-w-0 rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
          >
            {documentTypeOptions.map((opt) => (
              <option key={opt.value || "all"} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={from}
            onChange={(event) => {
              const value = event.target.value;
              setFrom(value);
              refresh({ from: value, offset: 0 });
            }}
            aria-label="Từ ngày"
            className="h-10 min-w-0 rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
          />
          <input
            type="date"
            value={to}
            onChange={(event) => {
              const value = event.target.value;
              setTo(value);
              refresh({ to: value, offset: 0 });
            }}
            aria-label="Đến ngày"
            className="h-10 min-w-0 rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
          />
          <PaymentStatusMultiSelect
            value={paymentStatuses}
            onChange={(next) => {
              setPaymentStatuses(next);
              refresh({ paymentStatuses: next, offset: 0 });
            }}
          />
          <select
            value={goldDelivery}
            onChange={(event) => {
              const value = event.target.value as "" | GoldDeliveryFilter;
              setGoldDelivery(value);
              refresh({ goldDelivery: value, offset: 0 });
            }}
            aria-label="Trạng thái trả vàng"
            className="h-10 min-w-0 rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
          >
            {GOLD_DELIVERY_OPTIONS.map((opt) => (
              <option key={opt.value || "all-gold"} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <select
            value={paymentMethod}
            onChange={(event) => {
              const value = event.target.value as "" | "CASH" | "TRANSFER";
              setPaymentMethod(value);
              refresh({ paymentMethod: value, offset: 0 });
            }}
            aria-label="Phương thức thanh toán"
            className="h-10 min-w-0 rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
          >
            {PAYMENT_METHOD_OPTIONS.map((opt) => (
              <option key={opt.value || "all-method"} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <select
            value={receiveAccountKind}
            onChange={(event) => {
              const value = event.target.value as "" | ReceiveAccountKind;
              setReceiveAccountKind(value);
              refresh({ receiveAccountKind: value, offset: 0 });
            }}
            aria-label="Loại tài khoản"
            className="h-10 min-w-0 rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
          >
            {ACCOUNT_KIND_OPTIONS.map((opt) => (
              <option key={opt.value || "all-kind"} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error ? <p className="mt-3 text-[13px] text-[var(--tlkv-red)]">{error}</p> : null}

      <div className={`mt-4 overflow-x-auto ${pending ? "opacity-60" : ""}`}>
        <table className="w-full min-w-[1180px] text-left text-[13px]">
          <thead className="text-[12px] text-[var(--tlkv-muted)]">
            <tr className="border-b border-[var(--tlkv-line)]">
              <th className="py-2 pr-3 font-medium">Số chứng từ</th>
              <th className="py-2 pr-3 font-medium">Loại</th>
              <th className="py-2 pr-3 font-medium">Đối tác</th>
              <th className="py-2 pr-3 font-medium">Ghi chú</th>
              <th className="py-2 pr-3 font-medium">Tổng / Còn lại</th>
              <th className="py-2 pr-3 font-medium">Hình thức</th>
              <th className="py-2 pr-3 font-medium">Trạng thái TT</th>
              <th className="py-2 pr-3 font-medium">Thời gian</th>
              <th className="py-2 font-medium">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {page.items.length === 0 ? (
              <tr>
                <td className="py-8 text-center text-[var(--tlkv-muted)]" colSpan={9}>
                  Không có chứng từ khớp bộ lọc.
                </td>
              </tr>
            ) : (
              page.items.map((row) => {
                const phone = formatInvoicePhone(row.customerPhone);
                const isVoided =
                  row.isVoided === true ||
                  row.status === "VOIDED" ||
                  row.saleStatus === "VOIDED";
                const payStatus = effectivePaymentStatus(
                  row.paymentStatus,
                  row.remainingDong,
                  row.dueDate,
                  undefined,
                  row.paidDong,
                );
                const lifecycle = invoiceLifecycleStatus(
                  row.remainingDong,
                  row.transactionType,
                  row.fulfillmentStatus,
                  payStatus,
                );
                const needsFollowUp = invoiceNeedsFollowUp(row.note);
                return (
                  <tr key={`${row.documentType}-${row.id}`} className="border-b border-[var(--tlkv-line)] last:border-b-0">
                    <td className="py-3 pr-3">
                      <button
                        type="button"
                        onClick={() => openRow(row)}
                        className="font-semibold text-[var(--tlkv-red)] hover:underline"
                      >
                        {row.invoiceNo}
                      </button>
                      {row.saleNo && row.saleNo !== row.invoiceNo ? (
                        <p className="text-[11px] text-[var(--tlkv-muted)]">{row.saleNo}</p>
                      ) : null}
                    </td>
                    <td className="py-3 pr-3 text-[12px]">{documentTypeLabel(row.documentType)}</td>
                    <td className="py-3 pr-3">
                      <p className="font-medium">{row.customerName}</p>
                      <p className="text-[12px] text-[var(--tlkv-muted)]">
                        {row.isWalkIn ? "Khách vãng lai" : phone || row.customerNo || "-"}
                      </p>
                    </td>
                    <td className="py-3 pr-3 max-w-[220px]">
                      {needsFollowUp ? (
                        <>
                          <span className="inline-flex rounded-full bg-[var(--tlkv-amber-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--tlkv-amber)]">
                            Cần theo dõi
                          </span>
                          <p
                            className="mt-1 text-[12px] text-[var(--tlkv-text)]"
                            title={row.note ?? undefined}
                          >
                            {truncateInvoiceNote(row.note ?? "")}
                          </p>
                        </>
                      ) : (
                        <span className="text-[var(--tlkv-muted)]">—</span>
                      )}
                    </td>
                    <td className="py-3 pr-3">
                      <p className="font-semibold">{formatDong(row.totalDong)}</p>
                      <p className="text-[11px] text-[var(--tlkv-muted)]">
                        {row.remainingDong > 0
                          ? `Còn ${formatDong(row.remainingDong)}`
                          : "Đã đủ"}
                      </p>
                    </td>
                    <td className="py-3 pr-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${paymentBadgeClass(row.paymentMethod)}`}
                      >
                        {paymentLabel(row.paymentMethod)}
                      </span>
                    </td>
                    <td className="py-3 pr-3">
                      {isVoided ? (
                        <span className="inline-flex rounded-full bg-[var(--tlkv-red-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--tlkv-red)]">
                          Đã hủy hóa đơn
                        </span>
                      ) : (
                        <>
                          <span
                            className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${invoiceLifecycleBadgeClass(lifecycle)}`}
                          >
                            {invoiceLifecycleLabel(lifecycle)}
                          </span>
                          <p className="mt-1 text-[10px] text-[var(--tlkv-muted)]">
                            {paymentStatusLabel(payStatus, row.documentType)} {/* Cursor - tt-label-thu-chi - 22/12/2026 */}
                          </p>
                        </>
                      )}
                    </td>
                    <td className="py-3 pr-3 text-[var(--tlkv-muted)]">
                      {formatViDateTime(row.issuedAt)}
                    </td>
                    <td className="py-3">
                      <button
                        type="button"
                        onClick={() => openRow(row)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--tlkv-line)] px-2.5 text-[12px] font-medium transition active:scale-[0.98] hover:bg-[var(--tlkv-bg)]"
                      >
                        <Eye size={14} />
                        Xem
                      </button>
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
          Hiển thị {fromRow} - {toRow} trong {page.total} chứng từ
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => refresh({ offset: Math.max(0, page.offset - page.limit) })}
            className="h-8 rounded-lg border border-[var(--tlkv-line)] px-2 disabled:opacity-40"
          >
            Trước
          </button>
          {pages.map((item, index) =>
            item === "…" ? (
              <span key={`e-${index}`} className="px-1">
                …
              </span>
            ) : (
              <button
                key={item}
                type="button"
                onClick={() => refresh({ offset: (item - 1) * page.limit })}
                className={`h-8 min-w-8 rounded-lg px-2 ${
                  item === currentPage
                    ? "bg-[var(--tlkv-red)] font-semibold text-white"
                    : "border border-[var(--tlkv-line)]"
                }`}
              >
                {item}
              </button>
            ),
          )}
          <button
            type="button"
            disabled={currentPage >= pageCount}
            onClick={() => refresh({ offset: page.offset + page.limit })}
            className="h-8 rounded-lg border border-[var(--tlkv-line)] px-2 disabled:opacity-40"
          >
            Sau
          </button>
          <select
            value={page.limit}
            onChange={(event) => {
              const limit = Number(event.target.value);
              refresh({ limit, offset: 0 });
            }}
            className="h-8 rounded-lg border border-[var(--tlkv-line)] px-2"
          >
            {PAGE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size} / trang
              </option>
            ))}
          </select>
        </div>
      </div>

      {detailLoadingNo ? (
        <InvoiceDrawerSkeleton
          invoiceNo={detailLoadingNo}
          onClose={() => setDetailLoadingNo(null)}
        />
      ) : null}

      {detail && !detailLoadingNo ? (
        <InvoiceDrawer
          invoice={detail}
          canVoidInvoice={canVoidInvoice}
          onClose={() => setDetail(null)}
          onUpdated={(next) => {
            setDetail(next);
            refresh({ offset: page.offset });
          }}
        />
      ) : null}

      {receiptDetail ? (
        <StockReceiptDrawer
          receipt={receiptDetail}
          canReversePurchase={canReversePurchase}
          onClose={() => setReceiptDetail(null)}
          onUpdated={(next) => {
            setReceiptDetail(next);
            refresh({ offset: page.offset });
          }}
        />
      ) : null}

      {buyDetail ? (
        <BuyDetailDrawer
          buy={buyDetail}
          canVoidBuy={canVoidInvoice}
          onClose={() => setBuyDetail(null)}
          onUpdated={(next) => {
            setBuyDetail(next);
            refresh({ offset: page.offset });
          }}
        />
      ) : null}
    </>
  );
}

function pageNumbers(current: number, total: number): Array<number | "…"> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, index) => index + 1);
  }
  const items: Array<number | "…"> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) items.push("…");
  for (let page = start; page <= end; page += 1) items.push(page);
  if (end < total - 1) items.push("…");
  items.push(total);
  return items;
}
