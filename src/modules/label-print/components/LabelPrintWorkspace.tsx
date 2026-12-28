"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Printer, Plus, ArrowClockwise } from "@phosphor-icons/react";
import { formatViDateTime } from "@/shared/lib/datetime";
import { METAL_CLASS_OPTIONS } from "@/shared/lib/metal-class";
import { formatDongCompact } from "@/shared/lib/money";
import { DongNumberInput } from "@/shared/ui/DongInput";
import {
  mintLabelPiece,
  ensurePreassignedLabelPiece,
  recordLabelPrint,
  listPiecesForSkuAction,
  setLabelPieceTypeCode,
  fetchPrintHistoryPage,
  pieceHasLabelPrintAction,
  loadLabelReprintByMspAction,
} from "../actions";
import { prefillFormDefaults, skuFormDefaults } from "../prefill";
import {
  ACTION_LABEL,
  STOCK_SIZE_LABEL,
  formatChi,
  formatDong,
  formatGoldAge,
} from "../labels";
import { printLabelNodes } from "../print";
import { CombinedReceivePrintPanel } from "./CombinedReceivePrintPanel";
import { DraftLabelPanel } from "./DraftLabelPanel";
import { FontSizeEditor, OffsetZoneEditor } from "./LabelLayoutEditors";
import { LabelPreview, LabelTag } from "./LabelPreview";
import { LabelSkuPickTable } from "./LabelSkuPickTable";
import { BASE_LABEL_FONTS } from "../layoutDefaults";
import {
  DEFAULT_LABEL_OFFSETS,
  clampOffsetMm,
  loadLabelOffsets,
  saveLabelOffsets,
  type LabelPrintOffsets,
  type LabelZoneOffset,
} from "../offsets";
import {
  DEFAULT_LABEL_FONTS,
  FONT_FACE_RANGE,
  FONT_TAIL_RANGE,
  clampFaceFontPt,
  clampTailFontPt,
  loadLabelFonts,
  saveLabelFonts,
  type LabelPrintFonts,
} from "../fonts";
import { composeLabelMsp, composePreassignedLabelCode, normalizeLabelCodePart } from "../msp";
import type {
  LabelCodeMode,
  LabelHistoryFilter,
  LabelPiece,
  LabelPrintAction,
  LabelPrintLogRow,
  LabelPrintPayload,
  LabelPrefill,
  LabelProductType,
  LabelReceiveOptions,
  LabelReceiveResult,
  LabelSkuOption,
  LabelStockSize,
} from "../types";
import {
  DEFAULT_ADDRESS_LINE,
  DEFAULT_COMPANY_SHORT,
  DEFAULT_LABEL_HISTORY_PAGE_SIZE,
  DEFAULT_ORIGIN,
  LABEL_HISTORY_PAGE_SIZES,
} from "../types";

type Tab = "print" | "draft" | "combined" | "history";

const EMPTY_HISTORY_FILTER: LabelHistoryFilter = {
  dateFrom: "",
  dateTo: "",
  productType: "",
  productQuery: "",
  brand: "",
  actorQuery: "",
  codeQuery: "",
};

const HISTORY_FILTER_DEBOUNCE_MS = 300;

function historyCacheKey(filter: LabelHistoryFilter, pageSize: number): string {
  return [
    filter.dateFrom,
    filter.dateTo,
    filter.productType,
    filter.productQuery.trim().toLowerCase(),
    filter.brand,
    filter.actorQuery.trim().toLowerCase(),
    filter.codeQuery.trim().toLowerCase(),
    String(pageSize),
  ].join("|");
}

export function LabelPrintWorkspace({
  skus: initialSkus,
  productTypes = [],
  receiveOptions = null,
  prefill = null,
  defaultAddressLine = DEFAULT_ADDRESS_LINE,
}: {
  skus: LabelSkuOption[];
  productTypes?: LabelProductType[];
  /** Dropdown sources for tab In tem kiêm nhập kho (always shown). */
  receiveOptions?: LabelReceiveOptions | null;
  /** Opened from a buy invoice: preselect the SKU and fill purity / weights / stone. */
  prefill?: LabelPrefill | null;
  defaultAddressLine?: string;
}) {
  const [initial] = useState(() => {
    const sku = prefill ? initialSkus.find((s) => s.skuId === prefill.skuId) : undefined;
    return prefill && sku ? { skuId: sku.skuId, ...prefillFormDefaults(sku, prefill) } : null;
  });
  const [skus, setSkus] = useState(initialSkus);
  // START - ECO0692_ANHNT - label-sku-pagination - 18/12/2026
  const [skusSource, setSkusSource] = useState(initialSkus);
  if (skusSource !== initialSkus) {
    setSkusSource(initialSkus);
    setSkus(initialSkus);
  }
  // END - ECO0692_ANHNT - label-sku-pagination - 18/12/2026
  const [skuTypeFilter, setSkuTypeFilter] = useState("");
  const [skuMetalFilter, setSkuMetalFilter] = useState("");
  const [tab, setTab] = useState<Tab>("print");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(() =>
    prefill && !initial
      ? `Không tìm thấy SKU của phiếu ${prefill.sourceNo ?? "mua"} trong danh sách in (SKU đã hết tồn hoặc ngừng).`
      : null,
  );
  const [message, setMessage] = useState<string | null>(null);

  const [skuId, setSkuId] = useState(initial?.skuId ?? "");
  const [pieces, setPieces] = useState<LabelPiece[]>([]);
  const [pieceId, setPieceId] = useState("");
  /** AUTO_MSP = luồng cũ. PRE_ASSIGNED = nhập mã loại + số SP (được có chữ). */
  const [codeMode, setCodeMode] = useState<LabelCodeMode>("AUTO_MSP");
  /** Editable product-type prefix; composed MSP = typeCodeDraft + serialNo. */
  const [typeCodeDraft, setTypeCodeDraft] = useState("");
  /** Chỉ dùng mode PRE_ASSIGNED — số SP được có chữ (vd 766HHH). */
  const [productNumberDraft, setProductNumberDraft] = useState("");
  const [stockSize, setStockSize] = useState<LabelStockSize>("90x14");
  const [printQty, setPrintQty] = useState(1);
  const [companyName, setCompanyName] = useState(DEFAULT_COMPANY_SHORT);
  const [addressLine, setAddressLine] = useState(defaultAddressLine);
  const [laborFeeDong, setLaborFeeDong] = useState(initial?.laborFeeDong ?? 0);
  const [showLaborOnTag, setShowLaborOnTag] = useState(true); // Cursor - label-print-no-db-mutate - 23/12/2026
  const [priceDong, setPriceDong] = useState(initial?.priceDong ?? 0);
  const [kltChi, setKltChi] = useState(initial?.kltChi ?? 0);
  const [klvChi, setKlvChi] = useState(initial?.klvChi ?? 0);
  const [kldChi, setKldChi] = useState(initial?.kldChi ?? 0);
  const [stoneQuantity, setStoneQuantity] = useState(initial?.stoneQuantity ?? 0);
  const [stoneUnitPriceDong, setStoneUnitPriceDong] = useState(initial?.stoneUnitPriceDong ?? 0);
  const [tagName, setTagName] = useState(initial?.tagName ?? "");
  const [goldAgeText, setGoldAgeText] = useState(initial?.goldAgeText ?? "");
  const [originText, setOriginText] = useState(DEFAULT_ORIGIN);
  const [historyFilter, setHistoryFilter] = useState(EMPTY_HISTORY_FILTER);
  const [historyPageSize, setHistoryPageSize] = useState(DEFAULT_LABEL_HISTORY_PAGE_SIZE);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyRows, setHistoryRows] = useState<LabelPrintLogRow[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const historyCacheRef = useRef<Map<string, Map<number, LabelPrintLogRow[]>>>(new Map());
  const historyTotalRef = useRef<Map<string, number>>(new Map());
  const historyReqSeq = useRef(0);
  const filterDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [printedPieceIds, setPrintedPieceIds] = useState<Set<string>>(() => new Set());
  const [offsets, setOffsets] = useState<LabelPrintOffsets>(DEFAULT_LABEL_OFFSETS);
  const [fonts, setFonts] = useState<LabelPrintFonts>(DEFAULT_LABEL_FONTS);

  useEffect(() => {
    setOffsets(loadLabelOffsets());
    setFonts(loadLabelFonts());
  }, []);

  useEffect(() => {
    saveLabelOffsets(offsets);
  }, [offsets]);

  useEffect(() => {
    saveLabelFonts(fonts);
  }, [fonts]);

  useEffect(() => {
    return () => {
      if (filterDebounceRef.current) clearTimeout(filterDebounceRef.current);
    };
  }, []);

  function invalidateHistoryCache() {
    historyCacheRef.current = new Map();
    historyTotalRef.current = new Map();
    setHistoryLoaded(false);
  }

  function ensureHistoryPage(
    page: number,
    filter: LabelHistoryFilter,
    pageSize: number,
    opts?: { force?: boolean },
  ) {
    const safePage = Math.max(1, page);
    const key = historyCacheKey(filter, pageSize);
    const cachedPages = historyCacheRef.current.get(key);
    const cached = cachedPages?.get(safePage);
    if (!opts?.force && cached) {
      setHistoryRows(cached);
      setHistoryTotal(historyTotalRef.current.get(key) ?? cached.length);
      setHistoryPage(safePage);
      setHistoryLoaded(true);
      return;
    }

    const seq = ++historyReqSeq.current;
    const offset = (safePage - 1) * pageSize;
    startTransition(async () => {
      try {
        const result = await fetchPrintHistoryPage({
          ...filter,
          limit: pageSize,
          offset,
        });
        if (seq !== historyReqSeq.current) return;
        const pageMap = historyCacheRef.current.get(key) ?? new Map<number, LabelPrintLogRow[]>();
        pageMap.set(safePage, result.items);
        historyCacheRef.current.set(key, pageMap);
        historyTotalRef.current.set(key, result.total);
        setHistoryRows(result.items);
        setHistoryTotal(result.total);
        setHistoryPage(safePage);
        setHistoryLoaded(true);
        setError(null);
      } catch (err) {
        if (seq !== historyReqSeq.current) return;
        setError(err instanceof Error ? err.message : "Không tải được lịch sử in");
      }
    });
  }

  function openHistoryTab() {
    setTab("history");
    if (!historyLoaded) {
      ensureHistoryPage(1, historyFilter, historyPageSize);
    }
  }

  function patchHistoryFilter(patch: Partial<LabelHistoryFilter>) {
    const next = { ...historyFilter, ...patch };
    setHistoryFilter(next);
    const isText =
      "productQuery" in patch || "actorQuery" in patch || "codeQuery" in patch;
    if (filterDebounceRef.current) clearTimeout(filterDebounceRef.current);
    if (isText) {
      filterDebounceRef.current = setTimeout(() => {
        ensureHistoryPage(1, next, historyPageSize, { force: true });
      }, HISTORY_FILTER_DEBOUNCE_MS);
      return;
    }
    ensureHistoryPage(1, next, historyPageSize, { force: true });
  }

  function clearHistoryFilter() {
    if (filterDebounceRef.current) clearTimeout(filterDebounceRef.current);
    setHistoryFilter(EMPTY_HISTORY_FILTER);
    ensureHistoryPage(1, EMPTY_HISTORY_FILTER, historyPageSize, { force: true });
  }

  function changeHistoryPageSize(nextSize: number) {
    setHistoryPageSize(nextSize);
    ensureHistoryPage(1, historyFilter, nextSize, { force: true });
  }

  function goHistoryPage(nextPage: number) {
    ensureHistoryPage(nextPage, historyFilter, historyPageSize);
  }

  function patchZone(
    zone: keyof LabelPrintOffsets,
    axis: keyof LabelZoneOffset,
    value: number,
  ) {
    setOffsets((prev) => ({
      ...prev,
      [zone]: { ...prev[zone], [axis]: clampOffsetMm(value) },
    }));
  }

  function resetOffsets() {
    setOffsets({
      face1: { x: 0, y: 0 },
      face2: { x: 0, y: 0 },
      tail: { x: 0, y: 0 },
    });
  }

  function resetFonts() {
    setFonts({ face1Pt: 0, face2Pt: 0, tailPt: 0 });
  }

  function nudgeFont(key: keyof LabelPrintFonts, delta: number) {
    setFonts((prev) => {
      if (key === "tailPt") {
        return { ...prev, tailPt: clampTailFontPt(prev.tailPt + delta) };
      }
      return { ...prev, [key]: clampFaceFontPt(prev[key] + delta) };
    });
  }

  const selectedSku = useMemo(
    () => skus.find((s) => s.skuId === skuId) ?? null,
    [skus, skuId],
  );
  const accessorySku = Boolean(selectedSku?.isAccessory);

  /** Lọc loại vàng/bạc + loại SP trước khi đưa vào bảng chọn SKU. */
  const skusForPickTable = useMemo(
    () =>
      skus.filter((s) => {
        if (s.skuId === skuId) return true;
        const matchesType =
          !skuTypeFilter ||
          (skuTypeFilter === "__none__" ? !s.productTypeId : s.productTypeId === skuTypeFilter);
        const matchesMetal =
          !skuMetalFilter ||
          (skuMetalFilter === "__none__" ? !s.metalClass : s.metalClass === skuMetalFilter);
        return matchesType && matchesMetal;
      }),
    [skus, skuId, skuTypeFilter, skuMetalFilter],
  );
  const selectedPiece = useMemo(
    () => pieces.find((p) => p.id === pieceId) ?? null,
    [pieces, pieceId],
  );

  const isPreassigned = codeMode === "PRE_ASSIGNED";
  const composedMsp = isPreassigned
    ? composePreassignedLabelCode(typeCodeDraft, productNumberDraft)
    : selectedPiece
      ? composeLabelMsp(typeCodeDraft, selectedPiece.serialNo)
      : "";

  useEffect(() => {
    if (isPreassigned) {
      if (!selectedPiece) return;
      const type = selectedPiece.typeCode ?? "";
      setTypeCodeDraft(type);
      const msp = selectedPiece.msp ?? "";
      const product =
        type && msp.toUpperCase().startsWith(type.toUpperCase())
          ? msp.slice(type.length)
          : selectedPiece.serialNo;
      setProductNumberDraft(normalizeLabelCodePart(product));
      return;
    }
    setTypeCodeDraft(selectedPiece?.typeCode ?? "");
  }, [selectedPiece?.id, selectedPiece?.typeCode, selectedPiece?.msp, selectedPiece?.serialNo, isPreassigned]);

  useEffect(() => {
    if (!pieceId) return;
    let cancelled = false;
    void pieceHasLabelPrintAction(pieceId)
      .then((has) => {
        if (cancelled || !has) return;
        setPrintedPieceIds((prev) => {
          if (prev.has(pieceId)) return prev;
          const next = new Set(prev);
          next.add(pieceId);
          return next;
        });
      })
      .catch(() => {
        /* print-tab only; ignore lookup errors */
      });
    return () => {
      cancelled = true;
    };
  }, [pieceId]);

  useEffect(() => {
    if (!selectedSku) {
      setLaborFeeDong(0);
      setPriceDong(0);
      setKltChi(0);
      setKlvChi(0);
      setKldChi(0);
      setStoneQuantity(0);
      setStoneUnitPriceDong(0);
    }
  }, [selectedSku]);

  useEffect(() => {
    if (!skuId) {
      setPieces([]);
      setPieceId("");
      return;
    }
    let cancelled = false;
    void listPiecesForSkuAction(skuId)
      .then((rows) => {
        if (cancelled) return;
        setPieces(rows);
        setPieceId((prev) => (rows.some((r) => r.id === prev) ? prev : rows[0]?.id ?? ""));
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Không tải được MSP");
      });
    return () => {
      cancelled = true;
    };
  }, [skuId]);

  const preassignedReady =
    isPreassigned && Boolean(selectedSku && typeCodeDraft.trim() && productNumberDraft.trim());
  const autoReady = !isPreassigned && Boolean(selectedSku && selectedPiece);

  const payload: LabelPrintPayload | null =
    selectedSku && (autoReady || preassignedReady)
      ? {
          pieceId: selectedPiece?.id ?? "",
          msp: composedMsp || selectedPiece?.msp || "",
          barcode: isPreassigned
            ? composedMsp || selectedPiece?.barcode || ""
            : selectedPiece?.barcode || "",
          productName: selectedSku.name,
          productType: selectedSku.category,
          brandName: selectedSku.brandName ?? "",
          companyName,
          addressLine,
          tagName,
          goldAgeText,
          originText,
          kltChi,
          klvChi,
          kldChi,
          laborFeeDong: accessorySku ? 0 : laborFeeDong,
          showLaborOnTag, // Cursor - label-print-no-db-mutate - 23/12/2026
          priceDong,
          hideWeightSpecs: accessorySku,
          stockSize,
          printQty,
          actionType: "FIRST_PRINT",
        }
      : null;

  const hasPrintedBefore = Boolean(selectedPiece && printedPieceIds.has(selectedPiece.id));

  /** SKU saved before stone quantity / unit price existed: its hand-typed stone amount is kept until both are entered. */
  const legacyStoneDong =
    selectedSku && selectedSku.stoneQuantity === 0 && selectedSku.stoneUnitPriceDong === 0
      ? selectedSku.stonePriceDong
      : 0;
  const stoneAmountDong =
    stoneQuantity === 0 && stoneUnitPriceDong === 0 ? legacyStoneDong : stoneUnitPriceDong * stoneQuantity;

  function selectSku(nextId: string, list: LabelSkuOption[] = skus) {
    setSkuId(nextId);
    const sku = list.find((s) => s.skuId === nextId);
    if (!sku) {
      setLaborFeeDong(0);
      setPriceDong(0);
      setKltChi(0);
      setKlvChi(0);
      setKldChi(0);
      setStoneQuantity(0);
      setStoneUnitPriceDong(0);
      setTagName("");
      setGoldAgeText("");
      return;
    }
    const d = skuFormDefaults(sku);
    setLaborFeeDong(d.laborFeeDong);
    setPriceDong(d.priceDong);
    setKltChi(d.kltChi);
    setKlvChi(d.klvChi);
    setKldChi(d.kldChi);
    setStoneQuantity(d.stoneQuantity);
    setStoneUnitPriceDong(d.stoneUnitPriceDong);
    setTagName(d.tagName);
    setGoldAgeText(d.goldAgeText);
  }

  function onMint() {
    if (!skuId) return;
    setError(null);
    setMessage(null);
    startTransition(async () => {
      try {
        const minted = await mintLabelPiece(skuId, typeCodeDraft);
        const rows = await listPiecesForSkuAction(skuId);
        setPieces(rows);
        setPieceId(minted.id);
        setTypeCodeDraft(minted.typeCode);
        setMessage(`Đã tạo MSP ${minted.msp} / ${minted.barcode}`);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Không tạo được MSP");
      }
    });
  }

  /** Sau in lần đầu: tạo / chọn MSP kế tiếp cùng SKU để in tem tiếp (không in lại cùng piece). */
  function onPrintNext() {
    if (!skuId || !selectedSku) return;
    setError(null);
    setMessage(null);
    if (isPreassigned) {
      setPieceId("");
      setProductNumberDraft("");
      setPrintQty(1);
      setMessage('Nhập số sản phẩm tiếp theo rồi bấm "In tem" (mã có sẵn, không mint MSP).');
      return;
    }
    startTransition(async () => {
      try {
        const nextUnprinted = pieces.find((p) => p.id !== pieceId && !printedPieceIds.has(p.id));
        if (nextUnprinted) {
          setPieceId(nextUnprinted.id);
          setTypeCodeDraft(nextUnprinted.typeCode);
          setPrintQty(1);
          setMessage(
            `Đã chuyển sang MSP ${nextUnprinted.msp} — bấm "In tem" để in tiếp.`,
          );
          return;
        }
        const minted = await mintLabelPiece(skuId, typeCodeDraft || selectedPiece?.typeCode || "");
        const rows = await listPiecesForSkuAction(skuId);
        setPieces(rows);
        setPieceId(minted.id);
        setTypeCodeDraft(minted.typeCode);
        setPrintQty(1);
        setMessage(`Đã tạo MSP tiếp ${minted.msp} — bấm "In tem" để in tiếp.`);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Không tạo được MSP tiếp theo");
      }
    });
  }

  async function flushTypeCodeIfNeeded(): Promise<LabelPiece | null> {
    if (!selectedPiece) return null;
    const next = typeCodeDraft.trim().toUpperCase();
    if (next === selectedPiece.typeCode) return selectedPiece;
    const updated = await setLabelPieceTypeCode(selectedPiece.id, next);
    const patched: LabelPiece = {
      ...selectedPiece,
      msp: updated.msp,
      typeCode: updated.typeCode,
      serialNo: updated.serialNo,
      barcode: updated.barcode,
    };
    setPieces((prev) => prev.map((p) => (p.id === patched.id ? patched : p)));
    setTypeCodeDraft(updated.typeCode);
    return patched;
  }

  function onTypeCodeBlur() {
    if (!selectedPiece) return;
    const next = typeCodeDraft.trim().toUpperCase();
    if (next === selectedPiece.typeCode) return;
    setError(null);
    setMessage(null);
    startTransition(async () => {
      try {
        const patched = await flushTypeCodeIfNeeded();
        if (patched) {
          setMessage(`Đã cập nhật MSP ${patched.msp}`);
        }
      } catch (err) {
        setTypeCodeDraft(selectedPiece.typeCode);
        setError(err instanceof Error ? err.message : "Không cập nhật được mã loại");
      }
    });
  }

  function onPrint() {
    if (!payload || !selectedSku) return;
    if (!isPreassigned && !selectedPiece) return;
    if (isPreassigned && (!typeCodeDraft.trim() || !productNumberDraft.trim())) return;
    setError(null);
    setMessage(null);
    startTransition(async () => {
      try {
        let piece: LabelPiece;
        if (isPreassigned) {
          const ensured = await ensurePreassignedLabelPiece(
            selectedSku.skuId,
            typeCodeDraft,
            productNumberDraft,
          );
          piece = {
            id: ensured.id,
            msp: ensured.msp,
            barcode: ensured.barcode,
            typeCode: ensured.typeCode,
            serialNo: ensured.serialNo,
            skuId: ensured.skuId,
            createdAt: new Date().toISOString(),
            createdBy: "",
          };
          setPieces((prev) => {
            const without = prev.filter((p) => p.id !== piece.id);
            return [piece, ...without];
          });
          setPieceId(piece.id);
          setTypeCodeDraft(ensured.typeCode);
          setProductNumberDraft(ensured.serialNo);
        } else {
          piece = (await flushTypeCodeIfNeeded()) ?? selectedPiece!;
        }

        const actionType: LabelPrintAction =
          printedPieceIds.has(piece.id) || (!isPreassigned && hasPrintedBefore)
            ? "REPRINT"
            : "FIRST_PRINT";

        // Print first — only write history after dialog closes + user confirms success (D3).
        const dialogClosed = await printLabelNodes(stockSize);
        if (!dialogClosed) {
          setError("Không mở được hộp thoại in hoặc không có nội dung tem. Chưa lưu lịch sử.");
          return;
        }
        const printOk = window.confirm(
          "Tem đã in thành công trên máy in?\n\nChỉ bấm OK nếu in thành công — hệ thống mới lưu lịch sử để in lại.\nBấm Cancel nếu hủy/lỗi in — không lưu lịch sử.",
        );
        if (!printOk) {
          setMessage(
            "Không lưu lịch sử in (hủy hoặc in chưa thành công). Có thể bấm In tem lại khi sẵn sàng.",
          );
          return;
        }

        const recorded = await recordLabelPrint({
          pieceId: piece.id,
          printQty,
          stockSize,
          actionType,
          companyName,
          addressLine,
          kltChi,
          klvChi,
          kldChi,
          laborFeeDong: showLaborOnTag ? laborFeeDong : 0, // Cursor - label-print-no-db-mutate - 23/12/2026
          priceDong,
        });
        setPrintedPieceIds((prev) => {
          const next = new Set(prev);
          next.add(piece.id);
          return next;
        });
        invalidateHistoryCache();
        // START - Cursor - label-print-no-db-mutate - 23/12/2026
        // Không gọi API cập nhật ngược dữ liệu sản phẩm/SKU vào DB khi in tem.
        const codeLabel = isPreassigned ? "mã" : "MSP";
        setMessage(
          `${ACTION_LABEL[actionType]} ${printQty} tem · ${codeLabel} ${recorded.msp || piece.msp} (không đổi tồn kho, không đổi dữ liệu sản phẩm).`,
        );
        // END - Cursor - label-print-no-db-mutate - 23/12/2026
      } catch (err) {
        setError(err instanceof Error ? err.message : "Không ghi lịch sử in");
      }
    });
  }

  function loadReprint(row: LabelPrintLogRow) {
    setTab("print");
    setMessage(`Đang tải dữ liệu sản phẩm theo MSP ${row.msp}…`);
    startTransition(async () => {
      try {
        const resolved = await loadLabelReprintByMspAction(row.msp);
        const liveSku = resolved?.sku ?? skus.find((s) => s.skuId === row.skuId) ?? null;
        const livePiece =
          resolved?.piece ?? pieces.find((p) => p.id === row.pieceId) ?? null;
        const nextSkuId = liveSku?.skuId ?? row.skuId;
        const nextPieceId = livePiece?.id ?? row.pieceId;

        setSkuId(nextSkuId);
        setPieceId(nextPieceId);
        setPrintedPieceIds((prev) => {
          const next = new Set(prev);
          next.add(nextPieceId);
          return next;
        });
        setStockSize("90x14");
        setPrintQty(Math.max(1, row.printQty || 1));
        setCompanyName(row.companyName || DEFAULT_COMPANY_SHORT);
        setAddressLine(row.addressLine || defaultAddressLine);
        setOriginText(DEFAULT_ORIGIN);

        if (liveSku) {
          const defaults = skuFormDefaults(liveSku);
          setLaborFeeDong(defaults.laborFeeDong);
          setPriceDong(defaults.priceDong);
          setKltChi(defaults.kltChi);
          setKlvChi(defaults.klvChi);
          setKldChi(defaults.kldChi);
          setStoneQuantity(defaults.stoneQuantity);
          setStoneUnitPriceDong(defaults.stoneUnitPriceDong);
          setTagName(defaults.tagName);
          setGoldAgeText(defaults.goldAgeText);
        } else {
          setLaborFeeDong(row.laborFeeDong);
          setPriceDong(row.priceDong);
          setKltChi(row.kltChi);
          setKlvChi(row.klvChi);
          setKldChi(row.kldChi ?? 0);
          setStoneQuantity(0);
          setStoneUnitPriceDong(0);
          setTagName(row.productName);
          setGoldAgeText("");
        }

        const looksAuto = /-[0-9]{6}$/.test(row.msp);
        if (looksAuto) {
          setCodeMode("AUTO_MSP");
          setProductNumberDraft("");
          setMessage(
            liveSku
              ? `Đã nạp MSP ${row.msp} từ sản phẩm hiện tại để in lại.`
              : `Đã nạp MSP ${row.msp} từ lịch sử (không tìm thấy SKU hiện tại).`,
          );
        } else {
          setCodeMode("PRE_ASSIGNED");
          const type = livePiece?.typeCode || "";
          setTypeCodeDraft(type);
          const product =
            type && row.msp.toUpperCase().startsWith(type.toUpperCase())
              ? row.msp.slice(type.length)
              : row.msp;
          setProductNumberDraft(normalizeLabelCodePart(product));
          setMessage(
            liveSku
              ? `Đã nạp mã có sẵn ${row.msp} từ sản phẩm hiện tại để in lại.`
              : `Đã nạp mã có sẵn ${row.msp} từ lịch sử (không tìm thấy SKU hiện tại).`,
          );
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Không tải được dữ liệu in lại theo MSP.");
      }
    });
  }

  const historyTypes = useMemo(
    () =>
      Array.from(new Set(skus.map((s) => s.category).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, "vi"),
      ),
    [skus],
  );
  const historyBrands = useMemo(
    () =>
      Array.from(
        new Set(skus.map((s) => s.brandName).filter((b): b is string => Boolean(b))),
      ).sort((a, b) => a.localeCompare(b, "vi")),
    [skus],
  );

  const historyPageCount = Math.max(1, Math.ceil(historyTotal / historyPageSize));
  const historyFromRow = historyTotal === 0 ? 0 : (historyPage - 1) * historyPageSize + 1;
  const historyToRow = Math.min(historyPage * historyPageSize, historyTotal);

  type WorkMode = Exclude<Tab, "history">;
  const onWorkTab = tab !== "history";
  const workModes: { id: WorkMode; label: string }[] = [
    { id: "print", label: "In tem từ kho" }, // Cursor - label-print-ui-cleanup - 19/12/2026
    { id: "combined", label: "In tem kiêm nhập kho" },
    { id: "draft", label: "In tem trước nhập kho" },
  ];

  const combinedOptions: LabelReceiveOptions = receiveOptions ?? {
    brands: [],
    categories: [],
    priceRows: [],
    productTypes: [],
    brandCategories: [],
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-[18px] font-semibold">In tem</h1>
        <p className="text-[12px] text-[var(--tlkv-muted)]">
          In/in lại chỉ ghi lịch sử tem, không đổi tồn kho hay hóa đơn (trừ khi chọn In tem kiêm
          nhập kho).
        </p>
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="In tem">
        <button
          type="button"
          role="tab"
          aria-selected={onWorkTab}
          onClick={() => setTab(tab === "history" ? "print" : tab)}
          className={`h-9 rounded-full px-3 text-[13px] font-medium ${
            onWorkTab
              ? "bg-[var(--tlkv-red)] text-white"
              : "bg-white shadow-[var(--tlkv-shadow)] hover:bg-[var(--tlkv-red-soft)]"
          }`}
        >
          In tem
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "history"}
          onClick={openHistoryTab}
          className={`h-9 rounded-full px-3 text-[13px] font-medium ${
            tab === "history"
              ? "bg-[var(--tlkv-red)] text-white"
              : "bg-white shadow-[var(--tlkv-shadow)] hover:bg-[var(--tlkv-red-soft)]"
          }`}
        >
          Lịch sử in
        </button>
      </div>

      {onWorkTab ? (
        <div
          role="tablist"
          aria-label="Nghiệp vụ in tem"
          className="inline-flex w-fit max-w-full flex-wrap gap-0.5 rounded-[10px] border border-[var(--tlkv-line)] bg-[var(--tlkv-bg)] p-0.5"
        >
          {workModes.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={`h-9 rounded-[8px] px-3 text-[13px] font-medium transition-colors ${
                  active
                    ? "bg-white text-[var(--tlkv-text)] shadow-sm"
                    : "text-[var(--tlkv-muted)] hover:bg-white/70 hover:text-[var(--tlkv-text)]"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      ) : null}

      {error ? (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[13px] text-emerald-800">
          {message}
        </p>
      ) : null}

      {tab === "draft" ? <DraftLabelPanel defaultAddressLine={defaultAddressLine} /> : null}

      {tab === "combined" ? (
        <CombinedReceivePrintPanel
          options={combinedOptions}
          onReceived={(result: LabelReceiveResult) => {
            if (result.sku) {
              // START - Cursor - label-combined-price-labor - 19/12/2026
              // SKU đã có trong list → thay bản cũ bằng snapshot mới (G / công sau ghi).
              const nextList = (() => {
                if (skus.some((s) => s.skuId === result.skuId)) {
                  return skus.map((s) => (s.skuId === result.skuId ? result.sku! : s));
                }
                return [result.sku!, ...skus];
              })();
              // END - Cursor - label-combined-price-labor - 19/12/2026
              setSkus(nextList);
              selectSku(result.skuId, nextList);
              setMessage(
                `Đã nhập ${result.skuCode} (phiếu ${result.receiptNo}). SKU đã chọn sẵn ở khung In tem bên dưới - tạo/chọn MSP rồi In tem. In lỗi: giữ phiếu, chỉ in lại.`,
              );
            } else {
              setMessage(
                `Đã nhập phiếu ${result.receiptNo} · mã ${result.skuCode}. Chọn SKU ở khung In tem bên dưới (không nhập lại).`,
              );
            }
            requestAnimationFrame(() => {
              document.getElementById("label-print-workbench")?.scrollIntoView({
                behavior: "smooth",
                block: "start",
              });
            });
          }}
        />
      ) : null}

      {tab === "print" || tab === "combined" ? (
        <div
          id="label-print-workbench"
          className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]"
        >
          <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
            <h2 className="text-[15px] font-semibold">
              {tab === "combined" ? "2. In tem" : "Thông tin in"}
            </h2>
            {tab === "combined" ? (
              <p className="mt-1 text-[12px] text-[var(--tlkv-muted)]">
                Cùng layout và tính năng tab In tem. Sau nhập kho, SKU vừa tạo được chọn sẵn -
                điền MSP / số lượng / layout rồi in ngay.
              </p>
            ) : null}
            {initial && prefill ? (
              <div className="mt-3 rounded-lg border border-[var(--tlkv-line)] bg-[var(--tlkv-bg)] px-3 py-2 text-[12px]">
                <p className="font-medium">
                  Nạp từ phiếu mua {prefill.sourceNo ?? ""}. Chỉ in tem, không tạo phiếu mua / không cộng tồn.
                </p>
                {prefill.note ? (
                  <p className="mt-0.5 text-[var(--tlkv-muted)]">Ghi chú: {prefill.note}</p>
                ) : null}
              </div>
            ) : null}

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-[12px] text-[var(--tlkv-muted)]">
                Loại vàng/bạc (lọc)
                <select
                  value={skuMetalFilter}
                  onChange={(e) => setSkuMetalFilter(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] text-[var(--tlkv-text)]"
                >
                  <option value="">Tất cả loại vàng/bạc</option>
                  {METAL_CLASS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                  <option value="__none__">Chưa phân loại</option>
                </select>
              </label>
              <label className="text-[12px] text-[var(--tlkv-muted)]">
                Loại sản phẩm (lọc danh sách SKU)
                <select
                  value={skuTypeFilter}
                  onChange={(e) => setSkuTypeFilter(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] text-[var(--tlkv-text)]"
                >
                  <option value="">Tất cả loại sản phẩm</option>
                  {productTypes.map((type) => (
                    <option key={type.id} value={type.id}>
                      {type.name}
                    </option>
                  ))}
                  <option value="__none__">Chưa phân loại</option>
                </select>
              </label>
              <LabelSkuPickTable
                rows={skusForPickTable}
                selectedSkuId={skuId}
                onSelect={(nextId) => selectSku(nextId)}
              />

              <fieldset className="sm:col-span-2">
                <legend className="text-[12px] text-[var(--tlkv-muted)]">Phương thức mã trên tem</legend>
                <div className="mt-1 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {(
                    [
                      {
                        value: "AUTO_MSP" as const,
                        label: "Tạo mã sản phẩm tự động",
                        hint: "MSP PREFIX-###### (sequence)",
                      },
                      {
                        value: "PRE_ASSIGNED" as const,
                        label: "Sử dụng mã có sẵn",
                        hint: "Nhập mã loại + số SP (được có chữ)",
                      },
                    ] as const
                  ).map((opt) => {
                    const active = codeMode === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          setCodeMode(opt.value);
                          setError(null);
                          setMessage(null);
                          if (opt.value === "PRE_ASSIGNED") {
                            setPieceId("");
                            setProductNumberDraft("");
                          }
                        }}
                        className={`rounded-lg px-3 py-2 text-left text-[12px] ${
                          active
                            ? "bg-[var(--tlkv-red)] font-semibold text-white"
                            : "border border-[var(--tlkv-line)] text-[var(--tlkv-text)] hover:bg-[var(--tlkv-bg)]"
                        }`}
                      >
                        <span className="block font-semibold">{opt.label}</span>
                        <span className={active ? "opacity-90" : "text-[var(--tlkv-muted)]"}>
                          {opt.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              {!isPreassigned ? (
                <div className="sm:col-span-2 flex flex-wrap items-end gap-2">
                  <label className="min-w-[200px] flex-1 text-[12px] text-[var(--tlkv-muted)]">
                    MSP đã tạo cho SKU này
                    <select
                      value={pieceId}
                      onChange={(e) => setPieceId(e.target.value)}
                      disabled={!skuId || pieces.length === 0}
                      className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] text-[var(--tlkv-text)] disabled:bg-[var(--tlkv-bg)]"
                    >
                      {pieces.length === 0 ? (
                        <option value="">Chưa có MSP - bấm Tạo MSP</option>
                      ) : (
                        pieces.map((p) => (
                          <option key={p.id} value={p.id}>
                            MSP {p.msp} · {p.barcode}
                          </option>
                        ))
                      )}
                    </select>
                  </label>
                  <button
                    type="button"
                    disabled={!skuId || pending}
                    onClick={onMint}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] font-medium hover:bg-[var(--tlkv-bg)] disabled:opacity-40"
                  >
                    <Plus size={15} weight="bold" />
                    Tạo MSP mới
                  </button>
                </div>
              ) : null}

              <label className="text-[12px] text-[var(--tlkv-muted)]">
                Mã loại sản phẩm
                <input
                  value={typeCodeDraft}
                  disabled={!skuId}
                  onChange={(e) => {
                    const next = isPreassigned
                      ? normalizeLabelCodePart(e.target.value)
                      : e.target.value.toUpperCase().replace(/-/g, "");
                    setTypeCodeDraft(next);
                  }}
                  onBlur={() => {
                    if (!isPreassigned) onTypeCodeBlur();
                  }}
                  placeholder={isPreassigned ? "VD: CHARM" : "VD: TLKV"}
                  maxLength={24}
                  className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] text-[var(--tlkv-text)] outline-none focus:border-[var(--tlkv-red)] disabled:bg-[var(--tlkv-bg)]"
                />
              </label>
              <label className="text-[12px] text-[var(--tlkv-muted)]">
                Số sản phẩm{isPreassigned ? " (được có chữ)" : ""}
                <input
                  value={isPreassigned ? productNumberDraft : (selectedPiece?.serialNo ?? "")}
                  disabled={!isPreassigned || !skuId}
                  onChange={(e) => setProductNumberDraft(normalizeLabelCodePart(e.target.value))}
                  placeholder={isPreassigned ? "VD: 766HHH" : undefined}
                  maxLength={32}
                  className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] text-[var(--tlkv-text)] outline-none focus:border-[var(--tlkv-red)] disabled:bg-[var(--tlkv-bg)]"
                />
              </label>
              <label className="text-[12px] text-[var(--tlkv-muted)]">
                {isPreassigned ? "Mã hoàn chỉnh (loại + số SP)" : "MSP hoàn chỉnh (PREFIX-######)"}
                <input
                  value={composedMsp || selectedPiece?.msp || ""}
                  disabled
                  className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] bg-[var(--tlkv-bg)] px-3 text-[13px] font-medium text-[var(--tlkv-text)]"
                />
              </label>
              <label className="text-[12px] text-[var(--tlkv-muted)]">
                Mã vạch
                <input
                  value={
                    isPreassigned
                      ? composedMsp || selectedPiece?.barcode || ""
                      : (selectedPiece?.barcode ?? "")
                  }
                  disabled
                  className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] bg-[var(--tlkv-bg)] px-3 text-[13px] text-[var(--tlkv-text)]"
                />
              </label>

              <label className="text-[12px] text-[var(--tlkv-muted)] sm:col-span-2">
                Tên sản phẩm (dòng đầu Mặt 2)
                <input
                  value={selectedSku ? tagName : ""}
                  disabled={!selectedSku}
                  onChange={(e) => setTagName(e.target.value)}
                  placeholder="Tự điền theo SKU đã chọn"
                  maxLength={120}
                  className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] text-[var(--tlkv-text)] outline-none focus:border-[var(--tlkv-red)] disabled:bg-[var(--tlkv-bg)]"
                />
              </label>

              {!accessorySku ? (
              <>
              <label className="text-[12px] text-[var(--tlkv-muted)]">
                KLT (Khối lượng tổng, chỉ) {/* Cursor - label-print-ui-cleanup - 19/12/2026 */}
                <input
                  type="number"
                  min={0}
                  step={0.0001}
                  value={selectedSku ? kltChi : ""}
                  disabled={!selectedSku}
                  onChange={(e) => setKltChi(Math.max(0, Number(e.target.value) || 0))}
                  className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] text-[var(--tlkv-text)] outline-none focus:border-[var(--tlkv-red)] disabled:bg-[var(--tlkv-bg)]"
                />
              </label>
              <label className="text-[12px] text-[var(--tlkv-muted)]">
                KLV (Khối lượng vàng, chỉ) {/* Cursor - label-print-ui-cleanup - 19/12/2026 */}
                <input
                  type="number"
                  min={0}
                  step={0.0001}
                  value={selectedSku ? klvChi : ""}
                  disabled={!selectedSku}
                  onChange={(e) => setKlvChi(Math.max(0, Number(e.target.value) || 0))}
                  className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] text-[var(--tlkv-text)] outline-none focus:border-[var(--tlkv-red)] disabled:bg-[var(--tlkv-bg)]"
                />
              </label>
              <label className="text-[12px] text-[var(--tlkv-muted)]">
                KL Đá (chỉ, để trống / 0 nếu không có) {/* Cursor - label-print-ui-cleanup - 19/12/2026 */}
                <input
                  type="number"
                  min={0}
                  step={0.0001}
                  value={selectedSku ? kldChi : ""}
                  disabled={!selectedSku}
                  onChange={(e) => setKldChi(Math.max(0, Number(e.target.value) || 0))}
                  className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] text-[var(--tlkv-text)] outline-none focus:border-[var(--tlkv-red)] disabled:bg-[var(--tlkv-bg)]"
                />
              </label>
              <label className="text-[12px] text-[var(--tlkv-muted)]">
                Số lượng đá (viên), lưu vào SKU, không in
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={selectedSku ? stoneQuantity : ""}
                  disabled={!selectedSku}
                  onChange={(e) => setStoneQuantity(Math.max(0, Math.trunc(Number(e.target.value) || 0)))}
                  className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] text-[var(--tlkv-text)] outline-none focus:border-[var(--tlkv-red)] disabled:bg-[var(--tlkv-bg)]"
                />
              </label>
              <label className="text-[12px] text-[var(--tlkv-muted)]">
                Đơn giá đá (đ / viên), lưu vào SKU, không in
                <DongNumberInput
                  emptyAsNull={false}
                  value={selectedSku ? stoneUnitPriceDong : null}
                  disabled={!selectedSku}
                  onValueChange={(raw) => setStoneUnitPriceDong(Math.max(0, raw ?? 0))}
                  className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] text-[var(--tlkv-text)] outline-none focus:border-[var(--tlkv-red)] disabled:bg-[var(--tlkv-bg)]"
                />
              </label>
              <label className="text-[12px] text-[var(--tlkv-muted)]">
                Thành tiền đá (tự tính = đơn giá × số lượng)
                <input
                  readOnly
                  tabIndex={-1}
                  value={selectedSku ? formatDongCompact(stoneAmountDong) : ""}
                  disabled={!selectedSku}
                  className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] bg-[var(--tlkv-bg)] px-3 text-[13px] tabular-nums text-[var(--tlkv-text)] outline-none"
                />
                {legacyStoneDong > 0 && stoneQuantity === 0 && stoneUnitPriceDong === 0 ? (
                  <span className="mt-1 block text-[11px]">
                    Tiền đá nhập tay trước đây. Nhập số lượng và đơn giá đá để thay thế.
                  </span>
                ) : null}
              </label>
              <label className="text-[12px] text-[var(--tlkv-muted)]">
                HL (Hàm lượng / tuổi vàng)
                <input
                  value={selectedSku ? goldAgeText : ""}
                  disabled={!selectedSku}
                  onChange={(e) => setGoldAgeText(e.target.value)}
                  placeholder="VD: 999.9 · để trống nếu không in"
                  maxLength={16}
                  className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] text-[var(--tlkv-text)] outline-none focus:border-[var(--tlkv-red)] disabled:bg-[var(--tlkv-bg)]"
                />
              </label>

              <div className="text-[12px] text-[var(--tlkv-muted)]">
                <div className="flex items-center justify-between gap-2">
                  <span>C (Công, đ)</span> {/* Cursor - label-print-ui-cleanup - 19/12/2026 */}
                  {/* START - Cursor - label-print-no-db-mutate - 23/12/2026 */}
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-[var(--tlkv-text)]">
                    <input
                      type="checkbox"
                      checked={showLaborOnTag}
                      onChange={(e) => setShowLaborOnTag(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[var(--tlkv-red)]"
                    />
                    Hiện công bán
                  </label>
                  {/* END - Cursor - label-print-no-db-mutate - 23/12/2026 */}
                </div>
                <DongNumberInput
                  emptyAsNull={false}
                  value={laborFeeDong}
                  onValueChange={(raw) => setLaborFeeDong(Math.max(0, raw ?? 0))}
                  className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] text-[var(--tlkv-text)] outline-none focus:border-[var(--tlkv-red)]"
                />
              </div>
              </>
              ) : null}
              <label className="text-[12px] text-[var(--tlkv-muted)]">
                G (Giá, đ) {/* Cursor - label-print-ui-cleanup - 19/12/2026 */}
                <DongNumberInput
                  emptyAsNull={false}
                  value={priceDong}
                  onValueChange={(raw) => setPriceDong(Math.max(0, raw ?? 0))}
                  className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] text-[var(--tlkv-text)] outline-none focus:border-[var(--tlkv-red)]"
                />
              </label>
              <label className="text-[12px] text-[var(--tlkv-muted)] sm:col-span-2">
                Tên công ty (in trên tem)
                <div className="mt-1 flex flex-wrap gap-2">
                  <input
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className="h-10 min-w-[220px] flex-1 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] text-[var(--tlkv-text)] outline-none focus:border-[var(--tlkv-red)]"
                  />
                  <button
                    type="button"
                    onClick={() => setCompanyName(DEFAULT_COMPANY_SHORT)}
                    className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[12px] hover:bg-[var(--tlkv-bg)]"
                  >
                    Dùng tên rút gọn
                  </button>
                </div>
              </label>

              <label className="text-[12px] text-[var(--tlkv-muted)] sm:col-span-2">
                Xuất xứ (dòng cuối Mặt 1, để trống nếu không in)
                <input
                  value={originText}
                  onChange={(e) => setOriginText(e.target.value)}
                  maxLength={40}
                  className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] text-[var(--tlkv-text)] outline-none focus:border-[var(--tlkv-red)]"
                />
              </label>

              <label className="text-[12px] text-[var(--tlkv-muted)] sm:col-span-2">
                Địa chỉ (in trên dây nối / đuôi tem)
                <input
                  value={addressLine}
                  onChange={(e) => setAddressLine(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] text-[var(--tlkv-text)] outline-none focus:border-[var(--tlkv-red)]"
                />
              </label>

              <label className="text-[12px] text-[var(--tlkv-muted)]">
                Khổ tem
                <select
                  value={stockSize}
                  onChange={(e) => setStockSize(e.target.value as LabelStockSize)}
                  className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] text-[var(--tlkv-text)]"
                >
                  <option value="90x14">{STOCK_SIZE_LABEL["90x14"]}</option>
                </select>
              </label>
              <label className="text-[12px] text-[var(--tlkv-muted)]">
                Số lượng tem
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={printQty}
                  onChange={(e) =>
                    setPrintQty(Math.min(500, Math.max(1, Math.round(Number(e.target.value) || 1))))
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] text-[var(--tlkv-text)] outline-none focus:border-[var(--tlkv-red)]"
                />
              </label>

              <div className="sm:col-span-2 rounded-[12px] border border-[var(--tlkv-line)] bg-[var(--tlkv-bg)] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[13px] font-semibold text-[var(--tlkv-text)]">
                    Offset in (mm)
                  </p>
                  <button
                    type="button"
                    onClick={resetOffsets}
                    className="h-8 rounded-lg border border-[var(--tlkv-line)] px-2.5 text-[12px] hover:bg-white"
                  >
                    Reset mặc định
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-[var(--tlkv-muted)]">
                  Layout chuẩn đã bake offset. Ô trống = 0 · chỉ nhập khi cần chỉnh thêm (X: +
                  phải / − trái · Y: + xuống / − lên).
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <OffsetZoneEditor
                    title="Mặt 1 (công ty/MSP)"
                    zone={offsets.face1}
                    onChange={(axis, value) => patchZone("face1", axis, value)}
                  />
                  <OffsetZoneEditor
                    title="Mặt 2 (tên SP, KLT…)"
                    zone={offsets.face2}
                    onChange={(axis, value) => patchZone("face2", axis, value)}
                  />
                  <OffsetZoneEditor
                    title="Dây / đuôi (Đc)"
                    zone={offsets.tail}
                    onChange={(axis, value) => patchZone("tail", axis, value)}
                  />
                </div>
              </div>

              <div className="sm:col-span-2 rounded-[12px] border border-[var(--tlkv-line)] bg-[var(--tlkv-bg)] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[13px] font-semibold text-[var(--tlkv-text)]">
                    Cỡ chữ (pt)
                  </p>
                  <button
                    type="button"
                    onClick={resetFonts}
                    className="h-8 rounded-lg border border-[var(--tlkv-line)] px-2.5 text-[12px] hover:bg-white"
                  >
                    Reset mặc định
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-[var(--tlkv-muted)]">
                  Layout chuẩn: Mặt1 {BASE_LABEL_FONTS.face1Pt} pt · Mặt2 {BASE_LABEL_FONTS.face2Pt} pt ·
                  Đuôi {BASE_LABEL_FONTS.tailPt} pt. Ô trống = 0 (không đổi) ·
                  ± chỉ khi cần chỉnh thêm.
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <FontSizeEditor
                    title="Mặt 1 (công ty/MSP)"
                    value={fonts.face1Pt}
                    min={FONT_FACE_RANGE.min}
                    max={FONT_FACE_RANGE.max}
                    step={FONT_FACE_RANGE.step}
                    onChange={(v) => setFonts((p) => ({ ...p, face1Pt: clampFaceFontPt(v) }))}
                    onNudge={(d) => nudgeFont("face1Pt", d)}
                  />
                  <FontSizeEditor
                    title="Mặt 2 (tên SP, KLT…)"
                    value={fonts.face2Pt}
                    min={FONT_FACE_RANGE.min}
                    max={FONT_FACE_RANGE.max}
                    step={FONT_FACE_RANGE.step}
                    onChange={(v) => setFonts((p) => ({ ...p, face2Pt: clampFaceFontPt(v) }))}
                    onNudge={(d) => nudgeFont("face2Pt", d)}
                  />
                  <FontSizeEditor
                    title="Dây / đuôi (Đc)"
                    value={fonts.tailPt}
                    min={FONT_TAIL_RANGE.min}
                    max={FONT_TAIL_RANGE.max}
                    step={FONT_TAIL_RANGE.step}
                    onChange={(v) => setFonts((p) => ({ ...p, tailPt: clampTailFontPt(v) }))}
                    onNudge={(d) => nudgeFont("tailPt", d)}
                  />
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!payload || pending}
                onClick={onPrint}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white hover:opacity-95 disabled:opacity-40 active:scale-[0.98]"
              >
                <Printer size={16} weight="bold" />
                {hasPrintedBefore ? "In lại" : "In tem"}
              </button>
              {(hasPrintedBefore || (isPreassigned && Boolean(pieceId))) &&
              selectedSku &&
              selectedSku.stockQty >= 2 ? (
                <button
                  type="button"
                  disabled={pending || !skuId}
                  onClick={onPrintNext}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--tlkv-red)] bg-white px-4 text-[13px] font-semibold text-[var(--tlkv-red)] hover:bg-[var(--tlkv-red-soft)] disabled:opacity-40 active:scale-[0.98]"
                >
                  <Plus size={16} weight="bold" />
                  In tiếp
                </button>
              ) : null}
            </div>
            {(hasPrintedBefore || (isPreassigned && Boolean(pieceId))) &&
            selectedSku &&
            selectedSku.stockQty >= 2 ? (
              <p className="mt-2 text-[12px] text-[var(--tlkv-muted)]">
                {isPreassigned ? (
                  <>
                    <span className="font-medium text-[var(--tlkv-text)]">In lại</span> = in lại mã
                    hiện tại · <span className="font-medium text-[var(--tlkv-text)]">In tiếp</span> =
                    nhập số SP khác (được có chữ), không mint sequence (tồn {selectedSku.stockQty}).
                  </>
                ) : (
                  <>
                    <span className="font-medium text-[var(--tlkv-text)]">In lại</span> = in lại MSP
                    hiện tại · <span className="font-medium text-[var(--tlkv-text)]">In tiếp</span> =
                    chuyển / tạo MSP kế tiếp cho sản phẩm cùng mã (tồn {selectedSku.stockQty}).
                  </>
                )}
              </p>
            ) : null}
          </section>

          <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)] xl:sticky xl:top-4 xl:self-start">
            <h2 className="text-[15px] font-semibold">Layout tem</h2>
            <div className="mt-4">
              <LabelPreview
                payload={payload}
                copies={printQty}
                offsets={offsets}
                fonts={fonts}
              />
            </div>
            {/* Hidden print batch: exact copies for iframe print */}
            {payload ? (
              <div className="label-print-batch pointer-events-none fixed -left-[9999px] top-0 opacity-0" aria-hidden>
                {Array.from({ length: printQty }).map((_, i) => (
                  <LabelTag
                    key={`print-${payload.msp}-${i}`}
                    payload={payload}
                    forPrint
                    offsets={offsets}
                    fonts={fonts}
                  />
                ))}
              </div>
            ) : null}
          </section>
        </div>
      ) : null}

      {tab === "history" ? (
        <HistoryPanel
          rows={historyRows}
          filter={historyFilter}
          onFilter={patchHistoryFilter}
          types={historyTypes}
          brands={historyBrands}
          onReprint={loadReprint}
          onClear={clearHistoryFilter}
          page={historyPage}
          pageSize={historyPageSize}
          total={historyTotal}
          fromRow={historyFromRow}
          toRow={historyToRow}
          pageCount={historyPageCount}
          pending={pending}
          onPageChange={goHistoryPage}
          onPageSizeChange={changeHistoryPageSize}
        />
      ) : null}
    </div>
  );
}

function HistoryPanel({
  rows,
  filter,
  onFilter,
  types,
  brands,
  onReprint,
  onClear,
  page,
  pageSize,
  total,
  fromRow,
  toRow,
  pageCount,
  pending,
  onPageChange,
  onPageSizeChange,
}: {
  rows: LabelPrintLogRow[];
  filter: LabelHistoryFilter;
  onFilter: (patch: Partial<LabelHistoryFilter>) => void;
  types: string[];
  brands: string[];
  onReprint: (row: LabelPrintLogRow) => void;
  onClear: () => void;
  page: number;
  pageSize: number;
  total: number;
  fromRow: number;
  toRow: number;
  pageCount: number;
  pending: boolean;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}) {
  return (
    <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
      <h2 className="text-[15px] font-semibold">Lịch sử in tem</h2>
      <div className="mt-4 grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-4">
        <label className="text-[12px] text-[var(--tlkv-muted)]">
          Từ ngày
          <input
            type="date"
            value={filter.dateFrom}
            onChange={(e) => onFilter({ dateFrom: e.target.value })}
            className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
          />
        </label>
        <label className="text-[12px] text-[var(--tlkv-muted)]">
          Đến ngày
          <input
            type="date"
            value={filter.dateTo}
            onChange={(e) => onFilter({ dateTo: e.target.value })}
            className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
          />
        </label>
        <label className="text-[12px] text-[var(--tlkv-muted)]">
          Danh mục
          <select
            value={filter.productType}
            onChange={(e) => onFilter({ productType: e.target.value })}
            className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
          >
            <option value="">Tất cả</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[12px] text-[var(--tlkv-muted)]">
          Thương hiệu
          <select
            value={filter.brand}
            onChange={(e) => onFilter({ brand: e.target.value })}
            className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
          >
            <option value="">Tất cả</option>
            {brands.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[12px] text-[var(--tlkv-muted)]">
          Tên sản phẩm
          <input
            value={filter.productQuery}
            onChange={(e) => onFilter({ productQuery: e.target.value })}
            className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            placeholder="Tìm tên..."
          />
        </label>
        <label className="text-[12px] text-[var(--tlkv-muted)]">
          Nhân viên
          <input
            value={filter.actorQuery}
            onChange={(e) => onFilter({ actorQuery: e.target.value })}
            className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            placeholder="Email..."
          />
        </label>
        <label className="text-[12px] text-[var(--tlkv-muted)] md:col-span-2">
          MSP / mã vạch
          <input
            value={filter.codeQuery}
            onChange={(e) => onFilter({ codeQuery: e.target.value })}
            className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
            placeholder="000001 hoặc BC000001..."
          />
        </label>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--tlkv-muted)]">
        <span>
          {total === 0 ? "0 bản ghi" : `${fromRow}–${toRow} / ${total} bản ghi`}
          {pending ? " · đang tải…" : ""}
        </span>
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-1.5">
            Mỗi trang
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="h-8 rounded-md border border-[var(--tlkv-line)] px-2 text-[12px] text-[var(--tlkv-text)]"
            >
              {LABEL_HISTORY_PAGE_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
          <button type="button" onClick={onClear} className="hover:underline">
            Xóa bộ lọc
          </button>
        </div>
      </div>

      <div className="mt-3 overflow-x-auto">
        <table className="min-w-full text-left text-[12px]">
          <thead className="border-b border-[var(--tlkv-line)] text-[var(--tlkv-muted)]">
            <tr>
              <th className="px-2 py-2 font-medium">Thời gian</th>
              <th className="px-2 py-2 font-medium">MSP</th>
              <th className="px-2 py-2 font-medium">Mã vạch</th>
              <th className="px-2 py-2 font-medium">Danh mục</th>
              <th className="px-2 py-2 font-medium">Sản phẩm</th>
              <th className="px-2 py-2 font-medium">Thương hiệu</th>
              <th className="px-2 py-2 text-right font-medium">KLT</th>
              <th className="px-2 py-2 text-right font-medium">KLV</th>
              <th className="px-2 py-2 text-right font-medium">KLĐ</th>
              <th className="px-2 py-2 text-right font-medium">C</th>
              <th className="px-2 py-2 text-right font-medium">G</th>
              <th className="px-2 py-2 text-right font-medium">SL in</th>
              <th className="px-2 py-2 font-medium">Khổ tem</th>
              <th className="px-2 py-2 font-medium">Nhân viên</th>
              <th className="px-2 py-2 font-medium">Loại</th>
              <th className="px-2 py-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={16} className="px-2 py-10 text-center text-[var(--tlkv-muted)]">
                  {pending ? "Đang tải lịch sử in tem…" : "Chưa có lịch sử in tem phù hợp bộ lọc."}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id} className="border-b border-[var(--tlkv-line)]/50 last:border-0">
                  <td className="px-2 py-2 whitespace-nowrap">{formatViDateTime(row.printedAt)}</td>
                  <td className="px-2 py-2 font-medium">{row.msp}</td>
                  <td className="px-2 py-2">{row.barcode}</td>
                  <td className="px-2 py-2">{row.productType}</td>
                  <td className="px-2 py-2 max-w-[160px] truncate" title={row.productName}>
                    {row.productName}
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap">{row.brandName}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{formatChi(row.kltChi)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{formatChi(row.klvChi)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">
                    {row.kldChi > 0 ? formatChi(row.kldChi) : "—"}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">{formatDong(row.laborFeeDong)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{formatDong(row.priceDong)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{row.printQty}</td>
                  <td className="px-2 py-2 whitespace-nowrap">{STOCK_SIZE_LABEL[row.stockSize]}</td>
                  <td className="px-2 py-2 max-w-[120px] truncate" title={row.actorEmail}>
                    {row.actorEmail}
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap">{ACTION_LABEL[row.actionType]}</td>
                  <td className="px-2 py-2">
                    <button
                      type="button"
                      onClick={() => onReprint(row)}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--tlkv-red)] hover:bg-[var(--tlkv-red-soft)]"
                    >
                      <ArrowClockwise size={12} />
                      In lại
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] text-[var(--tlkv-muted)]">
          Trang {page} / {pageCount}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={pending || page <= 1}
            onClick={() => onPageChange(page - 1)}
            className="h-8 rounded-md border border-[var(--tlkv-line)] px-3 text-[12px] font-medium disabled:opacity-40 hover:bg-[var(--tlkv-bg)]"
          >
            Trước
          </button>
          <button
            type="button"
            disabled={pending || page >= pageCount}
            onClick={() => onPageChange(page + 1)}
            className="h-8 rounded-md border border-[var(--tlkv-line)] px-3 text-[12px] font-medium disabled:opacity-40 hover:bg-[var(--tlkv-bg)]"
          >
            Sau
          </button>
        </div>
      </div>
    </section>
  );
}
