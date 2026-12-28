"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Check, FileXls, MagnifyingGlass, Plus, Scan, XCircle } from "@phosphor-icons/react";
import { resolveUniqueSkuIdByLabelCode } from "@/modules/label-print/msp-search";
import { useMspSkuIdSearch } from "@/modules/label-print/use-msp-sku-search";
import { formatActionError } from "@/shared/lib/action-result";
import { formatViDate, formatViDateTime, formatVnIsoDate } from "@/shared/lib/datetime";
import { downloadCsv } from "@/shared/lib/csv";
import { ResultAlert, type ResultAlertModel } from "@/shared/ui/ResultAlert";
import { downloadStockCountLabelAuditXlsx } from "../label-audit-export";
import {
  approveStockCount,
  createStockCount,
  getStockCount,
  listStockCounts,
  rejectStockCount,
  submitStockCount,
  updateStockCountItem,
} from "../count-actions";
// START - ECO0692_ANHNT - P20 label audit persist - 24/12/2026
import {
  endLabelAudit,
  getLabelAudit,
  setLabelAuditMark,
  startLabelAudit,
} from "../label-audit-actions";
// END - ECO0692_ANHNT - P20 label audit persist - 24/12/2026
import {
  COUNT_STATUS_LABEL,
  LINE_STATUS_LABEL,
  formatSystemTotalChi,
  formatWeightChi,
  systemTotalChi,
  type StockCountLabelAudit, // ECO0692_ANHNT - P20 label audit persist - 24/12/2026
  type StockCountLineStatus,
  type StockCountListRow,
  type StockCountSession,
  type StockCountStatus,
} from "../count-types";
import type { CategoryOption, ProductTypeOption } from "../types";
import { LabelAuditSplitTables, LineBadge } from "./LabelAuditSplitTables"; // Cursor - label-audit-split - 20/12/2026

const LIST_PAGE_SIZES = [10, 20, 50] as const;
// START - Cursor - label-audit-stock - 10/12/2026
const ITEM_PAGE_SIZES = [20, 50, 100] as const;
// END - Cursor - label-audit-stock - 10/12/2026

export function StockCountWorkspace({
  initialList,
  categories,
  productTypes = [],
  canMutate = true,
}: {
  initialList: { items: StockCountListRow[]; total: number };
  categories: CategoryOption[];
  productTypes?: ProductTypeOption[];
  canMutate?: boolean;
}) {
  const [list, setList] = useState(initialList);
  const [session, setSession] = useState<StockCountSession | null>(null);
  const [creating, setCreating] = useState(false);
  const [scopeType, setScopeType] = useState<"ALL" | "CATEGORY">("ALL");
  const [scopeValue, setScopeValue] = useState("");
  const [rejectReason, setRejectReason] = useState("");
  const [alert, setAlert] = useState<ResultAlertModel | null>(null);
  const [pending, startTransition] = useTransition();

  const [listQuery, setListQuery] = useState("");
  const [listStatus, setListStatus] = useState<"" | StockCountStatus>("");
  const [listScope, setListScope] = useState<"ALL" | "CATEGORY" | "">("");
  const [listFrom, setListFrom] = useState("");
  const [listTo, setListTo] = useState("");
  const [listPage, setListPage] = useState(0);
  const [listPageSize, setListPageSize] = useState<(typeof LIST_PAGE_SIZES)[number]>(10);
  const [listSort, setListSort] = useState<"created_desc" | "created_asc" | "status">("created_desc");

  const [itemQuery, setItemQuery] = useState("");
  const itemMspSkuIds = useMspSkuIdSearch(itemQuery, 300);
  const [itemBrand, setItemBrand] = useState("");
  const [itemCategory, setItemCategory] = useState("");
  const [itemProductTypeId, setItemProductTypeId] = useState("");
  const [itemLineStatus, setItemLineStatus] = useState<"" | StockCountLineStatus>("");
  const [itemScopeView, setItemScopeView] = useState<"ALL" | "INCOMPLETE">("ALL");
  // START - Cursor - label-audit-stock - 10/12/2026
  const [itemPage, setItemPage] = useState(0);
  const [itemPageSize, setItemPageSize] = useState<(typeof ITEM_PAGE_SIZES)[number]>(20);
  const [auditMode, setAuditMode] = useState(false);
  const [markedSkuIds, setMarkedSkuIds] = useState<string[]>([]);
  const [mspInput, setMspInput] = useState("");
  const mspInputRef = useRef<HTMLInputElement>(null); // Cursor - label-audit-split - 20/12/2026
  const [auditHint, setAuditHint] = useState<string | null>(null);
  const [exportingAudit, setExportingAudit] = useState(false);
  const [pendingMark, startMarkTransition] = useTransition();
  // END - Cursor - label-audit-stock - 10/12/2026
  const markSeqRef = useRef(0); // ECO0692_ANHNT - P20 label audit persist - 24/12/2026
  const sessionSectionRef = useRef<HTMLElement>(null); // ECO0692_ANHNT - P20 resume button - 24/12/2026

  const canEdit =
    canMutate && (session?.status === "COUNTING" || session?.status === "DRAFT");
  const canSubmit = canEdit && (session?.summary.pendingCount ?? 0) === 0;
  const canApprove = canMutate && session?.status === "PENDING_APPROVAL";

  const categoryNameById = useMemo(
    () => Object.fromEntries(categories.map((category) => [category.id, category.name])),
    [categories],
  );

  const brandOptions = useMemo(() => {
    if (!session) return [] as string[];
    return Array.from(
      new Set(
        session.items
          .map((line) => line.brandName)
          .filter((name): name is string => Boolean(name && name.trim())),
      ),
    ).sort((a, b) => a.localeCompare(b, "vi"));
  }, [session]);

  const itemCategories = useMemo(() => {
    if (!session) return [] as string[];
    return Array.from(
      new Set(
        session.items
          .map((line) => line.category)
          .filter((name): name is string => Boolean(name && name.trim())),
      ),
    ).sort((a, b) => a.localeCompare(b, "vi"));
  }, [session]);

  const itemProductTypeOptions = useMemo(() => {
    if (!session) return { types: [] as ProductTypeOption[], hasNone: false };
    const ids = new Set(
      session.items.map((line) => line.productTypeId).filter((id): id is string => Boolean(id)),
    );
    return {
      types: productTypes.filter((type) => ids.has(type.id)),
      hasNone: session.items.some((line) => !line.productTypeId),
    };
  }, [session, productTypes]);

  const filteredList = useMemo(() => {
    const q = listQuery.trim().toLowerCase();
    let rows = list.items.filter((row) => {
      if (q && !row.countNo.toLowerCase().includes(q)) return false;
      if (listStatus && row.status !== listStatus) return false;
      if (listScope === "ALL" && row.scopeType !== "ALL") return false;
      if (listScope === "CATEGORY" && row.scopeType !== "CATEGORY") return false;
      if (listFrom) {
        const day = formatVnIsoDate(row.createdAt);
        if (day < listFrom) return false;
      }
      if (listTo) {
        const day = formatVnIsoDate(row.createdAt);
        if (day > listTo) return false;
      }
      return true;
    });
    rows = [...rows].sort((a, b) => {
      if (listSort === "status") {
        return COUNT_STATUS_LABEL[a.status].localeCompare(COUNT_STATUS_LABEL[b.status], "vi");
      }
      const ta = new Date(a.createdAt).getTime();
      const tb = new Date(b.createdAt).getTime();
      return listSort === "created_asc" ? ta - tb : tb - ta;
    });
    return rows;
  }, [list.items, listQuery, listStatus, listScope, listFrom, listTo, listSort]);

  const listPageCount = Math.max(1, Math.ceil(filteredList.length / listPageSize));
  const safeListPage = Math.min(listPage, listPageCount - 1);
  const pagedList = filteredList.slice(
    safeListPage * listPageSize,
    safeListPage * listPageSize + listPageSize,
  );

  const filteredItems = useMemo(() => {
    if (!session) return [];
    const q = itemQuery.trim().toLowerCase();
    return session.items.filter((line) => {
      if (itemScopeView === "INCOMPLETE" && line.lineStatus !== "PENDING") return false;
      if (itemLineStatus && line.lineStatus !== itemLineStatus) return false;
      const brandOk =
        !itemBrand ||
        (itemBrand === "__none__" ? !line.brandName : line.brandName === itemBrand);
      if (!brandOk) return false;
      if (itemCategory && (line.category ?? "") !== itemCategory) return false;
      const typeOk =
        !itemProductTypeId ||
        (itemProductTypeId === "__none__"
          ? !line.productTypeId
          : line.productTypeId === itemProductTypeId);
      if (!typeOk) return false;
      if (!q) return true;
      return (
        line.name.toLowerCase().includes(q) ||
        line.sku.toLowerCase().includes(q) ||
        (line.brandName ?? "").toLowerCase().includes(q) ||
        (q.length >= 2 && itemMspSkuIds.includes(line.skuId))
      );
    });
  }, [
    session,
    itemQuery,
    itemMspSkuIds,
    itemBrand,
    itemCategory,
    itemProductTypeId,
    itemLineStatus,
    itemScopeView,
  ]);

  // START - Cursor - label-audit-stock - 10/12/2026
  /** Marked lines float to top (newest mark first); unmarked keep filter order. */
  const displayItems = useMemo(() => {
    if (!auditMode || markedSkuIds.length === 0) return filteredItems;
    const rank = new Map(markedSkuIds.map((id, index) => [id, index]));
    const marked: typeof filteredItems = [];
    const rest: typeof filteredItems = [];
    for (const line of filteredItems) {
      if (rank.has(line.skuId)) marked.push(line);
      else rest.push(line);
    }
    marked.sort(
      (a, b) => (rank.get(a.skuId) ?? 0) - (rank.get(b.skuId) ?? 0),
    );
    return [...marked, ...rest];
  }, [auditMode, filteredItems, markedSkuIds]);

  // START - Cursor - label-audit-split - 20/12/2026
  const auditSplit = useMemo(() => {
    const markedSet = new Set(markedSkuIds);
    const scanned: typeof displayItems = [];
    const unscanned: typeof displayItems = [];
    for (const line of displayItems) {
      if (markedSet.has(line.skuId)) scanned.push(line);
      else unscanned.push(line);
    }
    return { scanned, unscanned };
  }, [displayItems, markedSkuIds]);
  // END - Cursor - label-audit-split - 20/12/2026

  const itemPageCount = Math.max(1, Math.ceil(displayItems.length / itemPageSize));
  const safeItemPage = Math.min(itemPage, itemPageCount - 1);
  const pagedItems = displayItems.slice(
    safeItemPage * itemPageSize,
    safeItemPage * itemPageSize + itemPageSize,
  );

  useEffect(() => {
    setItemPage(0);
  }, [
    itemQuery,
    itemBrand,
    itemCategory,
    itemProductTypeId,
    itemLineStatus,
    itemScopeView,
    itemPageSize,
    session?.id,
  ]);
  // END - Cursor - label-audit-stock - 10/12/2026

  const filteredSummary = useMemo(() => {
    const base = {
      totalLines: filteredItems.length,
      matchCount: 0,
      excessCount: 0,
      lackCount: 0,
      pendingCount: 0,
    };
    for (const line of filteredItems) {
      if (line.lineStatus === "MATCH") base.matchCount += 1;
      else if (line.lineStatus === "EXCESS") base.excessCount += 1;
      else if (line.lineStatus === "LACK") base.lackCount += 1;
      else base.pendingCount += 1;
    }
    return base;
  }, [filteredItems]);

  function formatScope(scopeTypeValue: string, scopeValueValue: string | null) {
    if (scopeTypeValue === "ALL") return "Toàn kho";
    return categoryNameById[scopeValueValue ?? ""] ?? scopeValueValue ?? "Danh mục";
  }

  async function refreshList() {
    setList(await listStockCounts(100, 0));
  }

  function resetListFilters() {
    setListQuery("");
    setListStatus("");
    setListScope("");
    setListFrom("");
    setListTo("");
    setListSort("created_desc");
    setListPage(0);
  }

  function resetItemFilters() {
    setItemQuery("");
    setItemBrand("");
    setItemCategory("");
    setItemProductTypeId("");
    setItemLineStatus("");
    setItemScopeView("ALL");
    setItemPage(0);
  }

  // START - Cursor - label-audit-stock - 10/12/2026
  function clearLabelAuditSession() {
    markSeqRef.current += 1; // ECO0692_ANHNT - P20 label audit persist - 24/12/2026
    setAuditMode(false);
    setMarkedSkuIds([]);
    setMspInput("");
    setAuditHint(null);
  }

  // START - ECO0692_ANHNT - P20 label audit persist - 24/12/2026
  function applyLabelAudit(audit: StockCountLabelAudit | null) {
    if (audit?.status === "OPEN") {
      setAuditMode(true);
      setMarkedSkuIds(audit.skuIds);
      return;
    }
    setAuditMode(false);
    setMarkedSkuIds([]);
  }

  async function reloadLabelAudit(countId: string) {
    const result = await getLabelAudit(countId);
    if (result.ok) applyLabelAudit(result.data);
  }

  function toggleAuditMode() {
    if (!session) return;
    const countId = session.id;
    if (auditMode) {
      if (!window.confirm(`Kết thúc kiểm kê tem phiên ${session.countNo}?`)) return;
      startMarkTransition(async () => {
        const result = await endLabelAudit(countId);
        if (!result.ok) {
          setAuditHint(result.message);
          return;
        }
        clearLabelAuditSession();
      });
      return;
    }
    startMarkTransition(async () => {
      const result = await startLabelAudit(countId);
      if (!result.ok) {
        setAlert({ tone: "error", title: "Không bắt đầu được kiểm kê tem", reason: result.message });
        return;
      }
      setAuditHint(null);
      applyLabelAudit(result.data);
    });
  }

  /** Optimistic toggle; the server list (newest first) is the source of truth. */
  function persistMark(skuId: string, marked: boolean) {
    if (!session) return;
    const countId = session.id;
    const seq = ++markSeqRef.current;
    setMarkedSkuIds((current) => {
      const without = current.filter((id) => id !== skuId);
      return marked ? [skuId, ...without] : without;
    });
    void setLabelAuditMark(countId, skuId, marked).then((result) => {
      if (seq !== markSeqRef.current) return;
      if (!result.ok) {
        setAuditHint(result.message);
        void reloadLabelAudit(countId);
        return;
      }
      applyLabelAudit(result.data);
    });
  }
  // END - ECO0692_ANHNT - P20 label audit persist - 24/12/2026

  function markSkuId(skuId: string) {
    persistMark(skuId, true); // ECO0692_ANHNT - P20 label audit persist - 24/12/2026
    setItemPage(0);
  }

  function unmarkSkuId(skuId: string) {
    persistMark(skuId, false); // ECO0692_ANHNT - P20 label audit persist - 24/12/2026
  }

  // START - Cursor - label-audit-split - 20/12/2026
  function saveActualQty(skuId: string, value: number) {
    if (!session) return;
    const sessionId = session.id;
    startTransition(async () => {
      try {
        setSession(await updateStockCountItem(sessionId, skuId, value));
      } catch (err) {
        setAlert({
          tone: "error",
          title: "Không lưu được số liệu",
          reason: err instanceof Error ? err.message : "Lỗi",
        });
      }
    });
  }
  // END - Cursor - label-audit-split - 20/12/2026

  function onMarkByMsp() {
    if (!session) return;
    const raw = mspInput.trim();
    if (raw.length < 2) {
      setAuditHint("Nhập MSP (tối thiểu 2 ký tự).");
      return;
    }
    // START - Cursor - label-audit-split - 20/12/2026
    setMspInput("");
    startMarkTransition(async () => {
      try {
        const result = await resolveUniqueSkuIdByLabelCode(raw);
        if (result.status === "empty") {
          setAuditHint("Nhập MSP (tối thiểu 2 ký tự).");
          return;
        }
        if (result.status === "not_found") {
          setAuditHint(`Không tìm thấy MSP «${raw}».`);
          return;
        }
        if (result.status === "ambiguous") {
          setAuditHint(`MSP «${raw}» khớp ${result.count} mã - nhập MSP đầy đủ hơn.`);
          return;
        }
        const inSession = session.items.some((line) => line.skuId === result.skuId);
        if (!inSession) {
          setAuditHint("MSP không thuộc phiên kiểm kê này.");
          return;
        }
        if (markedSkuIds.includes(result.skuId)) {
          unmarkSkuId(result.skuId);
          setAuditHint("Đã bỏ đánh dấu.");
          return;
        }
        markSkuId(result.skuId);
        setAuditHint("Đã đánh dấu đã in tem.");
      } catch (err) {
        setAuditHint(formatActionError(err, "Không tra được MSP."));
      } finally {
        requestAnimationFrame(() => mspInputRef.current?.focus());
      }
    });
    // END - Cursor - label-audit-split - 20/12/2026
  }

  async function onExportLabelAudit() {
    if (!session) return;
    setExportingAudit(true);
    setAuditHint(null);
    try {
      await downloadStockCountLabelAuditXlsx({
        countNo: session.countNo,
        rows: displayItems,
        markedSkuIds,
      });
    } catch (err) {
      setAuditHint(formatActionError(err, "Không xuất được Excel kiểm kê tem."));
    } finally {
      setExportingAudit(false);
    }
  }
  // END - Cursor - label-audit-stock - 10/12/2026

  function openSession(id: string) {
    startTransition(async () => {
      try {
        resetItemFilters();
        clearLabelAuditSession();
        // START - ECO0692_ANHNT - P20 label audit persist - 24/12/2026
        const [loaded, audit] = await Promise.all([getStockCount(id), getLabelAudit(id)]);
        setSession(loaded);
        if (audit.ok) applyLabelAudit(audit.data);
        else setAuditHint(audit.message);
        requestAnimationFrame(() =>
          sessionSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
        ); // ECO0692_ANHNT - P20 resume button - 24/12/2026
        // END - ECO0692_ANHNT - P20 label audit persist - 24/12/2026
      } catch (err) {
        setAlert({
          tone: "error",
          title: "Không tải được phiên kiểm kê",
          reason: err instanceof Error ? err.message : "Lỗi không xác định",
        });
      }
    });
  }

  async function exportFilteredExcel() {
    if (!session) return;
    let exportSession = session;
    try {
      exportSession = await getStockCount(session.id);
      setSession(exportSession);
    } catch {
      exportSession = session;
    }
    const exportItems = exportSession.items.filter((line) =>
      filteredItems.some((row) => row.id === line.id),
    );
    downloadCsv(
      `kiem-ke-${exportSession.countNo}.csv`,
      [
        "Mã phiên",
        "Mã hàng",
        "Tên sản phẩm",
        "Thương hiệu",
        "Danh mục",
        "Hàm lượng",
        "Định lượng",
        "Tồn đầu",
        "Nhập trong ngày",
        "Xuất trong ngày",
        "Ngày nhập",
        "Tồn hệ thống",
        "Tổng số chỉ",
        "Thực tế",
        "Lệch",
        "Trạng thái dòng",
        "Giá bán",
        "Tiền công bán",
      ],
      exportItems.map((line) => [
        exportSession.countNo,
        line.sku,
        line.name,
        line.brandName || "Không brand",
        line.category ?? "",
        line.purity ?? "",
        line.weightChi,
        line.openingQty,
        line.qtyIn,
        line.qtyOut,
        line.lastReceivedAt ? formatViDate(line.lastReceivedAt) : "",
        line.systemQty,
        systemTotalChi(line.systemQty, line.weightChi),
        line.actualQty ?? "",
        line.difference ?? "",
        LINE_STATUS_LABEL[line.lineStatus],
        line.sellPriceDong ?? "",
        line.sellLaborDong ?? "",
      ]),
    );
  }

  const selectedCategoryName =
    scopeType === "CATEGORY" ? categoryNameById[scopeValue] ?? scopeValue : null;

  return (
    <div className="space-y-4">
      <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-[18px] font-semibold">Kiểm kê kho</h1>
            <p className="mt-1 text-[13px] text-[var(--tlkv-muted)]">
              Lấy số tồn trên hệ thống → đếm thực tế → duyệt → hệ thống tự điều chỉnh kho nếu có
              chênh lệch.
            </p>
          </div>
          {canMutate ? (
            <button
              type="button"
              onClick={() => setCreating((value) => !value)}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[var(--tlkv-red)] px-3 text-[13px] font-semibold text-white"
            >
              <Plus size={14} weight="bold" />
              Tạo phiên kiểm kê
            </button>
          ) : (
            <p className="rounded-lg bg-[var(--tlkv-bg)] px-3 py-2 text-[12px] text-[var(--tlkv-muted)]">
              Chỉ xem — không tạo/duyệt kiểm kê.
            </p>
          )}
        </div>

        {canMutate && creating ? (
          <div className="mt-4 space-y-3 rounded-lg border border-[var(--tlkv-line)] p-3">
            <div className="grid grid-cols-1 gap-2 md:grid-cols-4">
              <select
                value={scopeType}
                onChange={(event) => setScopeType(event.target.value as "ALL" | "CATEGORY")}
                className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
              >
                <option value="ALL">Toàn kho</option>
                <option value="CATEGORY">Theo danh mục</option>
              </select>
              {scopeType === "CATEGORY" ? (
                <select
                  value={scopeValue}
                  onChange={(event) => setScopeValue(event.target.value)}
                  className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] md:col-span-2"
                >
                  <option value="">Chọn danh mục</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="h-10 rounded-lg bg-[var(--tlkv-bg)] px-3 py-2 text-[13px] text-[var(--tlkv-muted)] md:col-span-2">
                  Tất cả mã hàng đang kinh doanh
                </div>
              )}
              <button
                type="button"
                disabled={pending || (scopeType === "CATEGORY" && !scopeValue)}
                onClick={() =>
                  startTransition(async () => {
                    // START - TLKV - create count ActionResult - 01/12/2026
                    const result = await createStockCount({
                      scopeType,
                      scopeValue: scopeType === "CATEGORY" ? scopeValue : null,
                    });
                    if (!result.ok) {
                      setAlert({
                        tone: "error",
                        title: "Không tạo được phiên kiểm kê",
                        reason: formatActionError(result.message),
                      });
                      return;
                    }
                    const created = result.data;
                    resetItemFilters();
                    clearLabelAuditSession(); // ECO0692_ANHNT - P20 label audit persist - 24/12/2026
                    setSession(created);
                    setCreating(false);
                    await refreshList();
                    setAlert({
                      tone: "success",
                      title: "Đã tạo phiên kiểm kê",
                      reason: `${created.countNo} · ${created.summary.totalLines} mã hàng trong phạm vi.`,
                    });
                    // END - TLKV - create count ActionResult - 01/12/2026
                  })
                }
                className="h-10 rounded-lg bg-[var(--tlkv-red)] text-[13px] font-semibold text-white disabled:opacity-40"
              >
                {pending ? "Đang tạo..." : "Bắt đầu kiểm kê"}
              </button>
            </div>
            <p className="text-[12px] text-[var(--tlkv-muted)]">
              Phạm vi:{" "}
              <strong>
                {scopeType === "ALL"
                  ? "Toàn kho"
                  : selectedCategoryName
                    ? `Danh mục ${selectedCategoryName}`
                    : "Chưa chọn danh mục"}
              </strong>
              . Hệ thống sẽ chốt danh sách mã hàng theo phạm vi khi bắt đầu.
            </p>
          </div>
        ) : null}

        <div className="mt-4 flex flex-wrap gap-2">
          <label className="relative min-w-[200px] flex-1">
            <MagnifyingGlass
              size={16}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--tlkv-faint)]"
            />
            <input
              value={listQuery}
              onChange={(event) => {
                setListQuery(event.target.value);
                setListPage(0);
              }}
              placeholder="Tìm mã phiên kiểm kê..."
              className="h-10 w-full rounded-lg border border-[var(--tlkv-line)] pr-3 pl-9 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
            />
          </label>
          <select
            value={listScope}
            onChange={(event) => {
              setListScope(event.target.value as typeof listScope);
              setListPage(0);
            }}
            className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            aria-label="Phạm vi kiểm kê"
          >
            <option value="">Tất cả phạm vi</option>
            <option value="ALL">Toàn kho</option>
            <option value="CATEGORY">Theo danh mục</option>
          </select>
          <select
            value={listStatus}
            onChange={(event) => {
              setListStatus(event.target.value as typeof listStatus);
              setListPage(0);
            }}
            className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            aria-label="Trạng thái phiên"
          >
            <option value="">Tất cả trạng thái</option>
            {(Object.keys(COUNT_STATUS_LABEL) as StockCountStatus[]).map((status) => (
              <option key={status} value={status}>
                {COUNT_STATUS_LABEL[status]}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={listFrom}
            onChange={(event) => {
              setListFrom(event.target.value);
              setListPage(0);
            }}
            className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            aria-label="Từ ngày"
          />
          <input
            type="date"
            value={listTo}
            onChange={(event) => {
              setListTo(event.target.value);
              setListPage(0);
            }}
            className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            aria-label="Đến ngày"
          />
          <select
            value={listSort}
            onChange={(event) => setListSort(event.target.value as typeof listSort)}
            className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            aria-label="Sắp xếp"
          >
            <option value="created_desc">Mới nhất</option>
            <option value="created_asc">Cũ nhất</option>
            <option value="status">Theo trạng thái</option>
          </select>
          <button
            type="button"
            onClick={resetListFilters}
            className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] font-medium hover:bg-[var(--tlkv-bg)]"
          >
            Làm mới bộ lọc
          </button>
        </div>

        <table className="mt-4 w-full text-left text-[13px]">
          <thead className="text-[12px] text-[var(--tlkv-muted)]">
            <tr className="border-b border-[var(--tlkv-line)]">
              <th className="py-2 font-medium">Mã phiên</th>
              <th className="py-2 font-medium">Phạm vi</th>
              <th className="py-2 font-medium">Trạng thái</th>
              <th className="py-2 font-medium">Người tạo</th>
              <th className="py-2 font-medium">Thời gian tạo</th>
              <th className="py-2 text-right font-medium">Thao tác</th>{/* ECO0692_ANHNT - P20 resume button - 24/12/2026 */}
            </tr>
          </thead>
          <tbody>
            {pagedList.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-6 text-[var(--tlkv-muted)]">
                  {list.items.length === 0
                    ? "Chưa có phiên kiểm kê."
                    : "Không có phiên khớp bộ lọc."}
                </td>
              </tr>
            ) : (
              pagedList.map((row) => {
                const canContinue = row.status === "COUNTING" || row.status === "DRAFT"; // ECO0692_ANHNT - P20 resume button - 24/12/2026
                return (
                <tr
                  key={row.id}
                  className="cursor-pointer border-b border-[var(--tlkv-line)] last:border-b-0 hover:bg-[var(--tlkv-bg)]"
                  onClick={() => openSession(row.id)}
                >
                  <td className="py-3">
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        openSession(row.id);
                      }}
                      className="font-semibold text-[var(--tlkv-red)] hover:underline"
                    >
                      {row.countNo}
                    </button>
                  </td>
                  <td className="py-3">{formatScope(row.scopeType, row.scopeValue)}</td>
                  <td className="py-3">
                    <StatusBadge status={row.status} />
                  </td>
                  <td className="py-3 text-[var(--tlkv-muted)]">{row.actorEmail || "—"}</td>
                  <td className="py-3 text-[var(--tlkv-muted)]">
                    {formatViDateTime(row.createdAt)}
                  </td>
                  {/* START - ECO0692_ANHNT - P20 resume button - 24/12/2026 */}
                  <td className="py-3 text-right">
                    {canContinue ? (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={(event) => {
                          event.stopPropagation();
                          openSession(row.id);
                        }}
                        className="inline-flex h-8 items-center rounded-lg bg-[var(--tlkv-red)] px-3 text-[12px] font-semibold text-white hover:opacity-90 disabled:opacity-40"
                      >
                        Tiếp tục kiểm kê
                      </button>
                    ) : null}
                  </td>
                  {/* END - ECO0692_ANHNT - P20 resume button - 24/12/2026 */}
                </tr>
                );
              })
            )}
          </tbody>
        </table>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--tlkv-muted)]">
          <p>
            Hiển thị {filteredList.length === 0 ? 0 : safeListPage * listPageSize + 1}–
            {Math.min((safeListPage + 1) * listPageSize, filteredList.length)} / {filteredList.length}
            {list.total > list.items.length
              ? ` (đã tải ${list.items.length}/${list.total})`
              : ""}
          </p>
          <div className="flex items-center gap-2">
            <select
              value={listPageSize}
              onChange={(event) => {
                setListPageSize(Number(event.target.value) as (typeof LIST_PAGE_SIZES)[number]);
                setListPage(0);
              }}
              className="h-8 rounded-lg border border-[var(--tlkv-line)] px-2"
            >
              {LIST_PAGE_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size}/trang
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={safeListPage === 0}
              onClick={() => setListPage(safeListPage - 1)}
              className="h-8 rounded-lg border border-[var(--tlkv-line)] px-2 disabled:opacity-40"
            >
              Trước
            </button>
            <span>
              {safeListPage + 1}/{listPageCount}
            </span>
            <button
              type="button"
              disabled={safeListPage + 1 >= listPageCount}
              onClick={() => setListPage(safeListPage + 1)}
              className="h-8 rounded-lg border border-[var(--tlkv-line)] px-2 disabled:opacity-40"
            >
              Sau
            </button>
          </div>
        </div>
      </section>

      {session ? (
        <section
          ref={sessionSectionRef}
          className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-[16px] font-semibold">{session.countNo}</h2>
              <p className="mt-1 text-[13px] text-[var(--tlkv-muted)]">
                Kho {session.warehouse} · {formatScope(session.scopeType, session.scopeValue)} ·{" "}
                {COUNT_STATUS_LABEL[session.status]} · Ngày kiểm kê{" "}
                {formatViDate(formatVnIsoDate(session.createdAt))}
                {session.actorEmail ? ` · ${session.actorEmail}` : ""}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {/* START - Cursor - label-audit-stock - 10/12/2026 */}
              <button
                type="button"
                onClick={() => toggleAuditMode()}
                disabled={pendingMark} // ECO0692_ANHNT - P20 label audit persist - 24/12/2026
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[12px] font-medium disabled:opacity-40 ${
                  auditMode
                    ? "bg-[var(--tlkv-red)] text-white"
                    : "border border-[var(--tlkv-line)] hover:bg-[var(--tlkv-bg)]"
                }`}
              >
                <Scan size={14} />
                {auditMode ? "Kết thúc kiểm kê tem" : "Kiểm kê tem"}{/* ECO0692_ANHNT - P20 label audit persist - 24/12/2026 */}
              </button>
              {auditMode ? (
                <button
                  type="button"
                  disabled={exportingAudit || pending}
                  onClick={() => void onExportLabelAudit()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--tlkv-line)] px-3 text-[12px] font-medium disabled:opacity-40"
                >
                  <FileXls size={14} />
                  {exportingAudit ? "Đang xuất..." : "Xuất Excel kiểm kê tem"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void exportFilteredExcel()}
                  disabled={pending}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--tlkv-line)] px-3 text-[12px] font-medium disabled:opacity-40"
                >
                  <FileXls size={14} />
                  Xuất Excel
                </button>
              )}
              {/* END - Cursor - label-audit-stock - 10/12/2026 */}
              {canSubmit ? (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      try {
                        setSession(await submitStockCount(session.id));
                        await refreshList();
                        setAlert({
                          tone: "success",
                          title: "Đã gửi duyệt",
                          reason: `Khớp ${session.summary.matchCount} · Thừa ${session.summary.excessCount} · Thiếu ${session.summary.lackCount}.`,
                        });
                      } catch (err) {
                        setAlert({
                          tone: "error",
                          title: "Không gửi duyệt được",
                          reason: err instanceof Error ? err.message : "Lỗi",
                        });
                      }
                    })
                  }
                  className="h-9 rounded-lg bg-[var(--tlkv-amber)] px-3 text-[12px] font-semibold text-white disabled:opacity-40"
                >
                  {pending ? "Đang gửi..." : "Gửi duyệt"}
                </button>
              ) : null}
              {canEdit && (session.summary.pendingCount ?? 0) > 0 ? (
                <p className="flex h-9 items-center rounded-lg bg-[var(--tlkv-amber-soft)] px-3 text-[12px] text-[var(--tlkv-amber)]">
                  Còn {session.summary.pendingCount} mã chưa nhập — chưa gửi duyệt được.
                </p>
              ) : null}
              {canApprove ? (
                <>
                  <input
                    value={rejectReason}
                    onChange={(event) => setRejectReason(event.target.value)}
                    placeholder="Lý do từ chối..."
                    className="h-9 rounded-lg border border-[var(--tlkv-line)] px-3 text-[12px]"
                  />
                  <button
                    type="button"
                    disabled={pending || !rejectReason.trim()}
                    onClick={() =>
                      startTransition(async () => {
                        try {
                          setSession(await rejectStockCount(session.id, rejectReason));
                          await refreshList();
                        } catch (err) {
                          setAlert({
                            tone: "error",
                            title: "Không từ chối được",
                            reason: err instanceof Error ? err.message : "Lỗi",
                          });
                        }
                      })
                    }
                    className="inline-flex h-9 items-center gap-1 rounded-lg border border-[var(--tlkv-line)] px-3 text-[12px] disabled:opacity-40"
                  >
                    <XCircle size={14} />
                    Từ chối
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() =>
                      startTransition(async () => {
                        try {
                          setSession(await approveStockCount(session.id));
                          await refreshList();
                          setAlert({
                            tone: "success",
                            title: "Đã duyệt kiểm kê",
                            reason:
                              "Chênh lệch đã được cập nhật vào kho và ghi vào lịch sử biến động.",
                          });
                        } catch (err) {
                          setAlert({
                            tone: "error",
                            title: "Không duyệt được",
                            reason: err instanceof Error ? err.message : "Lỗi",
                          });
                        }
                      })
                    }
                    className="inline-flex h-9 items-center gap-1 rounded-lg bg-[var(--tlkv-green)] px-3 text-[12px] font-semibold text-white disabled:opacity-40"
                  >
                    <Check size={14} weight="bold" />
                    Duyệt & cập nhật kho
                  </button>
                </>
              ) : null}
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-5">
            <SummaryCard label="Tổng dòng (phiên)" value={session.summary.totalLines} />
            <SummaryCard label="Khớp" value={session.summary.matchCount} tone="green" />
            <SummaryCard label="Thừa" value={session.summary.excessCount} tone="amber" />
            <SummaryCard label="Thiếu" value={session.summary.lackCount} tone="red" />
            <SummaryCard label="Chưa nhập" value={session.summary.pendingCount} />
          </div>
          <p className="mt-2 text-[11px] text-[var(--tlkv-muted)]">
            Theo bộ lọc đang chọn: {filteredSummary.totalLines} dòng · Khớp{" "}
            {filteredSummary.matchCount} · Thừa {filteredSummary.excessCount} · Thiếu{" "}
            {filteredSummary.lackCount} · Chưa nhập {filteredSummary.pendingCount}
          </p>

          {/* START - Cursor - label-audit-stock - 10/12/2026 */}
          {auditMode ? (
            <div className="mt-4 flex flex-wrap items-center gap-2 rounded-lg border border-[var(--tlkv-line)] bg-[var(--tlkv-bg)] px-3 py-2">
              <label className="relative min-w-[240px] flex-1">
                <MagnifyingGlass
                  size={16}
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--tlkv-faint)]"
                />
                <input
                  ref={mspInputRef}
                  value={mspInput}
                  onChange={(event) => setMspInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      onMarkByMsp();
                    }
                  }}
                  placeholder="Nhập / quét MSP tem..."
                  disabled={pendingMark}
                  className="h-9 w-full rounded-lg border border-[var(--tlkv-line)] bg-white pr-3 pl-9 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
                />
              </label>
              <button
                type="button"
                disabled={pendingMark}
                onClick={() => onMarkByMsp()}
                className="inline-flex h-9 items-center rounded-lg bg-[var(--tlkv-red)] px-3 text-[13px] font-semibold text-white disabled:opacity-40"
              >
                {pendingMark ? "Đang tra..." : "Đánh dấu"}
              </button>
              <span className="text-[12px] text-[var(--tlkv-muted)]">
                Đã chọn {markedSkuIds.length} mã
              </span>
              {auditHint ? (
                <span className="w-full text-[12px] text-[var(--tlkv-muted)]">{auditHint}</span>
              ) : null}
            </div>
          ) : null}
          {/* END - Cursor - label-audit-stock - 10/12/2026 */}

          <div className="mt-4 flex flex-wrap gap-2">
            <input
              value={itemQuery}
              onChange={(event) => setItemQuery(event.target.value)}
              placeholder="Tìm mã hàng / tên sản phẩm / MSP..."
              className="h-9 min-w-[220px] flex-1 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            />
            <select
              value={itemBrand}
              onChange={(event) => setItemBrand(event.target.value)}
              className="h-9 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            >
              <option value="">Tất cả thương hiệu</option>
              <option value="__none__">Không brand</option>
              {brandOptions.map((brand) => (
                <option key={brand} value={brand}>
                  {brand}
                </option>
              ))}
            </select>
            <select
              value={itemCategory}
              onChange={(event) => setItemCategory(event.target.value)}
              className="h-9 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            >
              <option value="">Tất cả danh mục</option>
              {itemCategories.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            <select
              value={itemProductTypeId}
              onChange={(event) => setItemProductTypeId(event.target.value)}
              className="h-9 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            >
              <option value="">Tất cả loại sản phẩm</option>
              {itemProductTypeOptions.types.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name}
                </option>
              ))}
              {itemProductTypeOptions.hasNone ? (
                <option value="__none__">Chưa phân loại</option>
              ) : null}
            </select>
            <select
              value={itemLineStatus}
              onChange={(event) =>
                setItemLineStatus(event.target.value as typeof itemLineStatus)
              }
              className="h-9 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            >
              <option value="">Tất cả trạng thái dòng</option>
              {(Object.keys(LINE_STATUS_LABEL) as StockCountLineStatus[]).map((status) => (
                <option key={status} value={status}>
                  {LINE_STATUS_LABEL[status]}
                </option>
              ))}
            </select>
            <select
              value={itemScopeView}
              onChange={(event) =>
                setItemScopeView(event.target.value as typeof itemScopeView)
              }
              className="h-9 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            >
              <option value="ALL">Toàn bộ mã trong phiên</option>
              <option value="INCOMPLETE">Chỉ mã chưa nhập</option>
            </select>
            <button
              type="button"
              onClick={resetItemFilters}
              className="h-9 rounded-lg border border-[var(--tlkv-line)] px-3 text-[12px] font-medium hover:bg-[var(--tlkv-bg)]"
            >
              Xóa lọc dòng
            </button>
          </div>

          {/* START - Cursor - label-audit-split - 20/12/2026 */}
          {auditMode ? (
            <LabelAuditSplitTables
              unscanned={auditSplit.unscanned}
              scanned={auditSplit.scanned}
              canEdit={canEdit}
              onSaveActual={(line, value) => saveActualQty(line.skuId, value)}
              onUnmark={(skuId) => {
                unmarkSkuId(skuId);
                setAuditHint("Đã bỏ đánh dấu.");
              }}
            />
          ) : (
          <>
          {/* END - Cursor - label-audit-split - 20/12/2026 */}
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[1280px] text-left text-[13px]">
              <thead className="text-[12px] text-[var(--tlkv-muted)]">
                <tr className="border-b border-[var(--tlkv-line)]">
                  <th className="py-2 font-medium">Mã hàng</th>
                  <th className="py-2 font-medium">Tên sản phẩm</th>
                  <th className="py-2 font-medium">Thương hiệu</th>
                  <th className="py-2 font-medium">Định lượng</th>
                  <th className="py-2 font-medium">Tồn đầu</th>
                  <th className="py-2 font-medium">Nhập trong ngày</th>
                  <th className="py-2 font-medium">Xuất trong ngày</th>
                  <th className="py-2 font-medium">Ngày nhập</th>
                  <th className="py-2 font-medium">Tồn hệ thống</th>
                  <th className="py-2 font-medium">Tổng số chỉ</th>
                  <th className="py-2 font-medium">Thực tế</th>
                  <th className="py-2 font-medium">Lệch</th>
                  <th className="py-2 font-medium">Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {pagedItems.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="py-6 text-[var(--tlkv-muted)]">
                      Không có dòng khớp bộ lọc.
                    </td>
                  </tr>
                ) : (
                  pagedItems.map((line) => {
                    // START - Cursor - label-audit-stock - 10/12/2026
                    const marked = auditMode && markedSkuIds.includes(line.skuId);
                    const rowTone = marked
                      ? "bg-[var(--tlkv-red-soft)]"
                      : line.lineStatus === "PENDING"
                        ? "bg-[var(--tlkv-bg)]/40"
                        : line.lineStatus === "LACK"
                          ? "bg-[var(--tlkv-red-soft)]/30"
                          : line.lineStatus === "EXCESS"
                            ? "bg-[var(--tlkv-amber-soft)]/30"
                            : "";
                    // END - Cursor - label-audit-stock - 10/12/2026
                    return (
                    <tr
                      key={line.id}
                      className={`border-b border-[var(--tlkv-line)] ${rowTone}`}
                    >
                      <td className="py-2.5 font-semibold text-[var(--tlkv-red)]">{line.sku}</td>
                      <td className="py-2.5 font-medium">
                        <div className="flex flex-wrap items-center gap-2">
                          <span>{line.name}</span>
                          {marked ? (
                            <button
                              type="button"
                              onClick={() => {
                                unmarkSkuId(line.skuId);
                                setAuditHint("Đã bỏ đánh dấu.");
                              }}
                              className="rounded border border-[var(--tlkv-line)] bg-white px-2 py-0.5 text-[11px] font-semibold text-[var(--tlkv-red)] hover:bg-[var(--tlkv-bg)]"
                            >
                              Bỏ đánh dấu
                            </button>
                          ) : null}
                        </div>
                        {marked ? (
                          <span className="mt-0.5 block text-[11px] font-semibold text-[var(--tlkv-red)]">
                            Đã in tem
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2.5 text-[var(--tlkv-muted)]">
                        {line.brandName || "Không brand"}
                      </td>
                      <td className="py-2.5 tabular-nums text-[var(--tlkv-muted)]">
                        {formatWeightChi(line.weightChi)}
                      </td>
                      <td className="py-2.5 tabular-nums">{line.openingQty}</td>
                      <td className="py-2.5 tabular-nums">{line.qtyIn}</td>
                      <td className="py-2.5 tabular-nums">{line.qtyOut}</td>
                      <td className="py-2.5 whitespace-nowrap tabular-nums text-[var(--tlkv-muted)]">
                        {line.lastReceivedAt ? formatViDate(line.lastReceivedAt) : "—"}
                      </td>
                      <td className="py-2.5 tabular-nums">{line.systemQty}</td>
                      <td className="py-2.5 tabular-nums font-medium">
                        {formatSystemTotalChi(line.systemQty, line.weightChi)}
                      </td>
                      <td className="py-2.5">
                        {canEdit ? (
                          <input
                            type="number"
                            min={0}
                            key={`${line.id}-${line.actualQty ?? "empty"}`}
                            defaultValue={line.actualQty ?? ""}
                            onBlur={(event) => {
                              const value = Number(event.target.value);
                              if (Number.isNaN(value) || value < 0) return;
                              if (line.actualQty != null && value === line.actualQty) return;
                              startTransition(async () => {
                                try {
                                  setSession(
                                    await updateStockCountItem(session.id, line.skuId, value),
                                  );
                                } catch (err) {
                                  setAlert({
                                    tone: "error",
                                    title: "Không lưu được số liệu",
                                    reason: err instanceof Error ? err.message : "Lỗi",
                                  });
                                }
                              });
                            }}
                            className="h-8 w-20 rounded-md border border-[var(--tlkv-line)] px-2"
                          />
                        ) : (
                          (line.actualQty ?? "—")
                        )}
                      </td>
                      <td className="py-2.5">{line.difference ?? "—"}</td>
                      <td className="py-2.5">
                        <LineBadge status={line.lineStatus} />
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* START - Cursor - label-audit-stock - 10/12/2026 */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--tlkv-muted)]">
            <p>
              Hiển thị{" "}
              {displayItems.length === 0 ? 0 : safeItemPage * itemPageSize + 1}–
              {Math.min((safeItemPage + 1) * itemPageSize, displayItems.length)} /{" "}
              {displayItems.length}
              {auditMode && markedSkuIds.length > 0
                ? ` · Đã in tem: ${markedSkuIds.length}`
                : ""}
            </p>
            <div className="flex items-center gap-2">
              <select
                value={itemPageSize}
                onChange={(event) => {
                  setItemPageSize(Number(event.target.value) as (typeof ITEM_PAGE_SIZES)[number]);
                  setItemPage(0);
                }}
                className="h-8 rounded-lg border border-[var(--tlkv-line)] px-2"
                aria-label="Số dòng mỗi trang"
              >
                {ITEM_PAGE_SIZES.map((size) => (
                  <option key={size} value={size}>
                    {size}/trang
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={safeItemPage === 0}
                onClick={() => setItemPage(safeItemPage - 1)}
                className="h-8 rounded-lg border border-[var(--tlkv-line)] px-2 disabled:opacity-40"
              >
                Trước
              </button>
              <span>
                {safeItemPage + 1}/{itemPageCount}
              </span>
              <button
                type="button"
                disabled={safeItemPage + 1 >= itemPageCount}
                onClick={() => setItemPage(safeItemPage + 1)}
                className="h-8 rounded-lg border border-[var(--tlkv-line)] px-2 disabled:opacity-40"
              >
                Sau
              </button>
            </div>
          </div>
          {/* END - Cursor - label-audit-stock - 10/12/2026 */}
          {/* START - Cursor - label-audit-split - 20/12/2026 */}
          </>
          )}
          {/* END - Cursor - label-audit-split - 20/12/2026 */}
        </section>
      ) : null}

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
    </div>
  );
}

function StatusBadge({ status }: { status: StockCountSession["status"] }) {
  const tone =
    status === "COMPLETED"
      ? "bg-[var(--tlkv-green-soft)] text-[var(--tlkv-green)]"
      : status === "PENDING_APPROVAL"
        ? "bg-[var(--tlkv-amber-soft)] text-[var(--tlkv-amber)]"
        : status === "REJECTED"
          ? "bg-[var(--tlkv-red-soft)] text-[var(--tlkv-red)]"
          : "bg-[var(--tlkv-slate-soft)] text-[var(--tlkv-slate)]";
  return (
    <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${tone}`}>
      {COUNT_STATUS_LABEL[status]}
    </span>
  );
}

function SummaryCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: "green" | "amber" | "red";
}) {
  const bg =
    tone === "green"
      ? "bg-[var(--tlkv-green-soft)]"
      : tone === "amber"
        ? "bg-[var(--tlkv-amber-soft)]"
        : tone === "red"
          ? "bg-[var(--tlkv-red-soft)]"
          : "bg-[var(--tlkv-bg)]";
  return (
    <div className={`rounded-lg px-3 py-2 ${bg}`}>
      <p className="text-[11px] text-[var(--tlkv-muted)]">{label}</p>
      <p className="text-[18px] font-bold">{value}</p>
    </div>
  );
}
