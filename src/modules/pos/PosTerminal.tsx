"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowsClockwise, Barcode, MagnifyingGlass, Plus, X } from "@phosphor-icons/react";
import { CustomerSelectModal } from "@/modules/customer/components/CustomerSelectModal";
import type { CustomerRecord } from "@/modules/customer/types";
import {
  isGoldCatalogItem,
  prioritizeBestSellerGroupLabels,
  prioritizeBestSellerItems,
  prioritizeGoldFirst,
  prioritizeGoldGroupLabels,
} from "@/shared/lib/catalog-priority";
import {
  CATALOG_FILTER_BUTTON,
  CATALOG_FILTER_INPUT,
  CATALOG_FILTER_LABEL,
  CATALOG_FILTER_SELECT,
  CATALOG_FILTER_SHELL,
} from "@/shared/lib/catalog-card-tone";
import { listPosBestSellers } from "./best-sellers";
import { formatActionError, isStaleServerActionError } from "@/shared/lib/action-result"; // Cursor - stale-server-action - 23/12/2026
import { createEffectAbort, isAbortError, withAbortSignal } from "@/shared/lib/cancellable";
import { subscribeBarcodeWedge } from "@/shared/lib/barcode-wedge";
import { METAL_CLASS_OPTIONS } from "@/shared/lib/metal-class";
import { formatDong, formatDongDigits } from "@/shared/lib/money";
import { displayAsPiece, isSilverDisplayMetal } from "@/shared/lib/weight-display"; // Cursor - silver-no-hl - 18/12/2026 // Cursor - p18-voucher-type2-type4 - 24/12/2026
import { resolveUniqueSkuIdByLabelCode } from "@/modules/label-print/msp-search";
import { useMspSkuIdSearch } from "@/modules/label-print/use-msp-sku-search";
import { invoiceDetailPath, ROUTES } from "@/shared/navigation/routes";
import { ResultAlert, type ResultAlertModel } from "@/shared/ui/ResultAlert";
import { Modal } from "@/shared/ui/Modal";
import { ExchangeWorkspace } from "@/modules/purchase/components/ExchangeWorkspace";
import {
  confirmSaleGoldDelivery,
  findSaleAwaitingGoldByDocumentCode,
  refreshSalesAwaitingGold,
} from "@/modules/fund-gold/awaitingGoldActions";
import type { SaleAwaitingGoldRow } from "@/modules/fund-gold/types";
import { formatGoldShortageAlert } from "@/modules/fund-gold/shortage"; // ECO0692_ANHNT - P26 - 28/12/2026
import { YcPrintPreviewOverlay } from "@/modules/fund-cash/YcPrintPreviewOverlay";
import type { CashRequestRow } from "@/modules/fund-cash/types";
import {
  cancelHeldOrder,
  completeHeldSale,
  completeSale,
  fetchHeldOrders,
  getHeldOrder,
  loadSaleFundRequestForPrint,
  refreshPosStock,
  rejectAwaitingSaleYc,
  saveHeldOrder,
} from "./actions";
// START - ECO0692_ANHNT - P28 - 28/12/2026
import {
  fetchPosCatalog,
  fetchPosCatalogBySkuIds,
  fetchPosCatalogFirstPage,
  fetchPosCatalogWithTaxonomy,
} from "./catalog-fetch";
// END - ECO0692_ANHNT - P28 - 28/12/2026
import {
  invalidatePosCatalogCache,
  peekPosCatalogCache,
  setPosCatalogCache,
} from "./catalog-client-cache";
import { POS_CATALOG_PAGE1_SIZE, upsertCatalogBySkuId } from "./progressive-catalog";
import { useFundOpeningGate } from "@/app/(admin)/_fund-session/FundOpeningProvider";
import { isPosSavedOrderScanCode } from "./yc-scan-code";
import {
  PRICE_OUT_OF_RANGE_CONFIRM,
  chargesTotalDong,
  cartLineTotalDong,
  cartLineUnitDong,
  isPricePerChiOutOfAllowedRange,
  transactionPricePerChiDong,
  type PosChargeDraft,
} from "./money";
import {
  MARKET_GOLD_CLASSES,
  MARKET_GOLD_CLASS_LABEL,
  MARKET_GOLD_GROUP,
  type CartLine,
  type HeldOrderDetail,
  type HeldOrderListResult,
  type MarketGoldClass,
  type MarketGoldClassPrices,
  type PosBrandOption,
  type PosCatalogItem,
  type PosProductTypeOption,
  type PosSaleContext,
} from "./types";
import { CatalogCard, ProductThumb } from "./components/CatalogCard";
import { MarketGoldPickerModal } from "./components/MarketGoldPickerModal";
import { PosCartPanel, type PosPayMode } from "./components/PosCartPanel";
import { PosCheckoutDialog } from "./components/PosCheckoutDialog";
import { PosHeldOrdersTable } from "./components/PosHeldOrdersTable";
import { PosPaymentSuccess } from "./components/PosPaymentSuccess";
import { DepositPosPanel } from "@/modules/sale-deposit/components/DepositPosPanel";
import { loadActiveVouchersForPosAction } from "@/modules/voucher/actions";
import {
  reconcileVoucherSelections,
  type VoucherCartLine,
  type VoucherSelections,
} from "@/modules/voucher/calculator";
import type { VoucherRecord } from "@/modules/voucher/types";
import {
  PosVoucherPanel,
  toAppliedSaleVoucherInputs,
  voucherSlotsBlockingError,
} from "./components/PosVoucherPanel";

type CartEntry = {
  quantity: number;
  adj: number;
  /** Số lượng đá (viên) khi bán; undefined = mặc định SKU. */
  stoneQty?: number;
  /** Đơn giá đá / viên khi bán; undefined = mặc định SKU. */
  stoneUnit?: number;
  laborAdj?: number;
};
type CartQtyMap = Record<string, CartEntry>;

const PAGE_SIZE = 12;
const POS_CATALOG_REFRESH_AFTER_HIDDEN_MS = 120_000; // ECO0692_ANHNT - P28 - 28/12/2026
const FUND_SESSION_ERROR = /(GOLD|CASH)_FUND_(SESSION_REQUIRED|MAIN_NOT_LOGGED_IN)/; // ECO0692_ANHNT - P26 - 28/12/2026

/** P10-04: làm mới tồn CH không được xóa cap custody QV. */
function applyStoreStockMap(
  item: PosCatalogItem,
  storeMap: Record<string, number>,
): PosCatalogItem {
  const storeQty = storeMap[item.skuId] ?? item.storeQuantity ?? item.quantity;
  const custody = item.fundCustodyQty;
  if (custody != null && Number.isFinite(custody)) {
    return {
      ...item,
      storeQuantity: storeQty,
      fundCustodyQty: custody,
      quantity: Math.min(storeQty, Math.trunc(custody)),
    };
  }
  return { ...item, storeQuantity: storeQty, quantity: storeQty, fundCustodyQty: null };
}

function sellableQtyLabel(item: PosCatalogItem): string {
  if (item.fundCustodyQty != null) {
    return `Quỹ vàng cho phép bán: ${item.quantity} (Kho CH ${item.storeQuantity ?? item.quantity})`;
  }
  return `Tồn kho hiện tại: ${item.quantity}`;
}

function defaultDueDateIso(): string {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function resolvePaidDong(payMode: PosPayMode, paidDong: number, displayTotal: number): number {
  if (payMode === "FULL") return displayTotal;
  if (payMode === "UNPAID") return 0;
  return Math.max(0, paidDong);
}

function defaultPickupDueAt(): string {
  const d = new Date();
  d.setDate(d.getDate() + 3);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toCartLine(item: PosCatalogItem, entry: CartEntry): CartLine | null {
  if (item.unitPriceDong === null || entry.quantity <= 0) return null;
  const adjustment = Number.isFinite(entry.adj) ? Math.trunc(entry.adj) : 0;
  const laborFeeDong = item.laborFeeDong ?? 0;
  const stonePriceDefaultDong = item.stonePriceDong ?? 0;
  const goldUnitDong = item.goldUnitDong ?? item.unitPriceDong - laborFeeDong - stonePriceDefaultDong;
  const stoneQuantity = Math.max(0, Math.trunc(entry.stoneQty ?? item.stoneQuantity ?? 0));
  const stoneUnitPriceDong = Math.max(0, Math.trunc(entry.stoneUnit ?? item.stoneUnitPriceDong ?? 0));
  // SKU cũ: tiền đá nhập tay, chưa có số lượng + đơn giá. Giữ số đó cho tới khi quầy nhập số lượng / đơn giá.
  const stoneLegacyAmount =
    (item.stoneQuantity ?? 0) === 0 &&
    (item.stoneUnitPriceDong ?? 0) === 0 &&
    stonePriceDefaultDong > 0 &&
    stoneQuantity === 0 &&
    stoneUnitPriceDong === 0;
  const line: CartLine = {
    skuId: item.skuId,
    sku: item.sku,
    name: item.name,
    quantity: entry.quantity,
    weightChi: item.weightChi,
    stock: item.quantity,
    fundStockLabel:
      item.fundCustodyQty != null ? `Quỹ vàng ${item.quantity}` : null,
    referenceUnitPriceDong: goldUnitDong,
    priceAdjustmentPerChi: adjustment,
    unitPriceDong: 0,
    imageUrl: item.imageUrl,
    stoneWeightChi: item.stoneWeightChi ?? 0,
    stonePriceDefaultDong,
    stoneQuantity,
    stoneUnitPriceDong,
    stoneLegacyAmount,
    // BC-3: thành tiền đá = đơn giá đá × số lượng đá. Không nhập tay thành tiền.
    stonePriceDong: stoneLegacyAmount ? stonePriceDefaultDong : stoneUnitPriceDong * stoneQuantity,
    laborFeeDong,
    laborAdjustDong: Math.max(-laborFeeDong, Math.trunc(entry.laborAdj ?? 0)),
  };
  line.unitPriceDong = cartLineUnitDong(line);
  return line;
}

function customerFromHold(detail: HeldOrderDetail): CustomerRecord | null {
  if (detail.isWalkIn || !detail.customerId) {
    return null;
  }
  return {
    id: detail.customerId,
    customerNo: detail.customerNo ?? "",
    name: detail.customerName,
    phone: detail.customerPhone,
    email: null,
    address: null,
    taxCode: null,
    note: null,
    gender: null,
    customerGroup: "RETAIL",
    dateOfBirth: null,
    isWalkIn: false,
    customerType: "INDIVIDUAL",
    nationality: null,
    citizenId: null,
    citizenIdIssueDate: null,
    citizenIdExpiryDate: null,
    citizenIdIssuePlace: null,
    businessName: null,
    representativeName: null,
    documents: [],
    createdAt: "",
    updatedAt: "",
    totalDong: 0,
    saleCount: 0,
    debtDong: 0,
    lastActivityAt: "",
  };
}

export function PosTerminal({
  browseOnly = false,
  catalog: initialCatalog,
  catalogDeferred = false,
  marketPrices = {},
  brands: initialBrands,
  productTypes: initialProductTypes = [],
  initialHeldOrders,
  saleContext,
  employeeFundEnabled = false,
  initialAwaitingGold = [],
  ycScanOpensSavedOrder = false,
  canRejectAwaitingYc = false,
}: {
  catalog: PosCatalogItem[];
  /** When true, RSC skipped full catalog; client loads via loadPosCatalogAction (+ cache). */
  catalogDeferred?: boolean;
  marketPrices?: MarketGoldClassPrices;
  brands: PosBrandOption[];
  productTypes?: PosProductTypeOption[];
  initialHeldOrders: HeldOrderListResult;
  saleContext: PosSaleContext;
  employeeFundEnabled?: boolean;
  initialAwaitingGold?: SaleAwaitingGoldRow[];
  /** Gold fund / admin: scan HD/DH from YC slip opens the matching saved order. */
  ycScanOpensSavedOrder?: boolean;
  /** Quỹ vàng / Quỹ tiền (phiên đang mở) / Admin — hủy YC thu trên «Đơn đã lưu». */
  canRejectAwaitingYc?: boolean;
  /** Chăm sóc KH: catalog + quét, không giỏ / HĐ. */
  browseOnly?: boolean;
}) {
  const { ensureSessionOpen } = useFundOpeningGate();
  const searchRef = useRef<HTMLInputElement>(null);
  const idempotencyKey = useRef<string | null>(null);
  const bootCatalog = catalogDeferred
    ? (peekPosCatalogCache() ?? initialCatalog)
    : initialCatalog;
  const catalogRef = useRef(bootCatalog);
  const scanBusyRef = useRef(false);
  const lastScanRef = useRef({ code: "", at: 0 });
  const scanGateRef = useRef({
    paid: false,
    reviewing: false,
    pickingCustomer: false,
    hasPicker: false,
  });
  const tryAddFromLabelCodeRef = useRef<(raw: string) => Promise<void>>(async () => {});
  const progressiveBootRef = useRef(false);
  /** PERF-003: page-1 renders first; full catalog then loads in background. */
  const catalogFullRef = useRef(false);
  const catalogFullInflightRef = useRef<Promise<void> | null>(null);
  const [catalogPartial, setCatalogPartial] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();
  const [catalog, setCatalog] = useState(bootCatalog);
  const [brands, setBrands] = useState(initialBrands); // TLKV - live taxonomy - 01/12/2026
  const [productTypes, setProductTypes] = useState(initialProductTypes);
  const [catalogLoading, setCatalogLoading] = useState(
    () => catalogDeferred && bootCatalog.length === 0,
  );
  const [catalogLoadError, setCatalogLoadError] = useState<string | null>(null);
  const [stockRefreshing, setStockRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const mspSkuIds = useMspSkuIdSearch(query, 300);
  const [brandId, setBrandId] = useState("all");
  const [categoryName, setCategoryName] = useState("all");
  const [productTypeId, setProductTypeId] = useState("all");
  const [metalClass, setMetalClass] = useState("all");
  const [group, setGroup] = useState("Tất cả");
  const [bestSellerSkus, setBestSellerSkus] = useState<ReadonlySet<string>>(() => new Set());
  const [pageIndex, setPageIndex] = useState(0);
  const [cart, setCart] = useState<CartQtyMap>({});
  // START - Cursor - stale-server-action - 23/12/2026
  const hasCartItemsRef = useRef(false);
  useEffect(() => {
    hasCartItemsRef.current = Object.keys(cart).length > 0;
  }, [cart]);
  // END - Cursor - stale-server-action - 23/12/2026
  const [charges, setCharges] = useState<PosChargeDraft[]>([]);
  const [voucherSelections, setVoucherSelections] = useState<VoucherSelections>({});
  const [activeVouchers, setActiveVouchers] = useState<VoucherRecord[]>([]);
  const [vouchersLoading, setVouchersLoading] = useState(true);
  const [vouchersError, setVouchersError] = useState<string | null>(null);
  const [operatorStaffId, setOperatorStaffId] = useState("");
  const [pickupDueAt, setPickupDueAt] = useState(defaultPickupDueAt);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [pickerClass, setPickerClass] = useState<MarketGoldClass | null>(null);
  const [customer, setCustomer] = useState<CustomerRecord | null>(null);
  const [pickingCustomer, setPickingCustomer] = useState(false);
  const [mainTab, setMainTab] = useState<"sell" | "exchange">("sell");
  const [reviewing, setReviewing] = useState(false);
  const [confirmZeroPay, setConfirmZeroPay] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "TRANSFER" | "CARD" | "MIXED">("CASH");
  const [useCash, setUseCash] = useState(true);
  const [useTransfer, setUseTransfer] = useState(false);
  const [cashDong, setCashDong] = useState(0);
  const [transferDong, setTransferDong] = useState(0);
  const [transferAccountKind, setTransferAccountKind] = useState<"COMPANY" | "PERSONAL" | "">(
    "",
  );
  const [transferAccountNote, setTransferAccountNote] = useState("");
  const [payMode, setPayMode] = useState<PosPayMode>("FULL");
  const [paidDong, setPaidDong] = useState(0);
  const [dueDate, setDueDate] = useState(defaultDueDateIso);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [savingHold, setSavingHold] = useState(false);
  const [heldList, setHeldList] = useState(initialHeldOrders.items);
  const [heldVisibleToAll, setHeldVisibleToAll] = useState(initialHeldOrders.visibleToAll);
  const [heldSeesAll, setHeldSeesAll] = useState(initialHeldOrders.seesAll);
  const [awaitingGold, setAwaitingGold] = useState(initialAwaitingGold);
  const [goldConfirmRow, setGoldConfirmRow] = useState<SaleAwaitingGoldRow | null>(null);
  const [ycPrintRow, setYcPrintRow] = useState<CashRequestRow | null>(null);
  const [heldLoading, setHeldLoading] = useState(false);
  const [heldBusyId, setHeldBusyId] = useState<string | null>(null);
  const [activeHeldOrderId, setActiveHeldOrderId] = useState<string | null>(null);
  const [activeHoldNo, setActiveHoldNo] = useState<string | null>(null);
  const [replaceHoldId, setReplaceHoldId] = useState<string | null>(null);
  const [cancelHoldId, setCancelHoldId] = useState<string | null>(null);
  const [rejectAwaitingRow, setRejectAwaitingRow] = useState<SaleAwaitingGoldRow | null>(null);
  const [rejectAwaitingReason, setRejectAwaitingReason] = useState("");
  const [rejectAwaitingError, setRejectAwaitingError] = useState<string | null>(null);
  const [alert, setAlert] = useState<ResultAlertModel | null>(null);
  const [paid, setPaid] = useState<{
    invoiceNo: string;
    saleNo: string;
    saleId?: string;
    totalDong: number;
    paidDong: number;
    remainingDong: number;
    paymentMethod: "CASH" | "TRANSFER" | "CARD" | "MIXED";
    transactionType?: string;
    fulfillmentStatus?: string;
    depositWorkflowStatus?: string | null;
  } | null>(null);
  const [depositSaleId, setDepositSaleId] = useState<string | null>(null);
  const returnToReview = useRef(false);

  useEffect(() => {
    const q = searchParams.get("q")?.trim();
    if (!q) return;
    setQuery(q);
    setPageIndex(0);
    searchRef.current?.focus();
  }, [searchParams]);

  useEffect(() => {
    const resume = searchParams.get("depositSaleId")?.trim();
    if (resume) setDepositSaleId(resume);
  }, [searchParams]);

  useEffect(() => {
    if (!catalogDeferred) return;
    const { signal, isStale, cleanup } = createEffectAbort();
    const cached = peekPosCatalogCache();
    if (cached && cached.length > 0) {
      setCatalog(cached);
      setCatalogLoading(false);
      setCatalogLoadError(null);
      const looksFull = cached.length > POS_CATALOG_PAGE1_SIZE;
      catalogFullRef.current = looksFull;
      setCatalogPartial(!looksFull);
    } else {
      setCatalogLoading(true);
    }

    void (async () => {
      progressiveBootRef.current = true;
      try {
        const page1 = await fetchPosCatalogFirstPage(signal); // ECO0692_ANHNT - P28 - 28/12/2026
        if (isStale()) return;
        if (!page1.ok) {
          if (!peekPosCatalogCache()?.length) {
            setCatalogLoadError(
              formatActionError(page1.message, "Không tải được danh mục bán hàng."),
            );
          }
          setCatalogLoading(false);
          return;
        }

        setCatalog(page1.data.items);
        setCatalogLoadError(null);
        setCatalogLoading(false);
        setPosCatalogCache(page1.data.items);
        catalogFullRef.current = page1.data.complete;
        setCatalogPartial(!page1.data.complete);
      } catch (err) {
        if (isAbortError(err) || isStale()) return;
        setCatalogLoadError(formatActionError(err, "Không tải được danh mục bán hàng."));
        setCatalogLoading(false);
      } finally {
        if (!isStale()) progressiveBootRef.current = false;
      }
    })();

    return () => {
      cleanup();
      progressiveBootRef.current = false;
    };
  }, [catalogDeferred]); // ECO0692_ANHNT - P28 - 28/12/2026

  const ensureFullCatalog = useCallback(async () => {
    if (!catalogDeferred || catalogFullRef.current) return;
    if (catalogFullInflightRef.current) {
      await catalogFullInflightRef.current;
      return;
    }
    const run = (async () => {
      const full = await fetchPosCatalog(); // ECO0692_ANHNT - P28 - 28/12/2026
      if (!full.ok) {
        setAlert({
          tone: "error",
          title: "Chưa tải đủ danh mục bán",
          reason: formatActionError(
            full.message,
            "Đang dùng danh sách rút gọn. Thử Làm mới hoặc quét tem.",
          ),
        });
        return;
      }
      catalogFullRef.current = true;
      setCatalogPartial(false);
      setPosCatalogCache(full.data);
      setCatalog(full.data);
    })().finally(() => {
      catalogFullInflightRef.current = null;
    });
    catalogFullInflightRef.current = run;
    await run;
  }, [catalogDeferred]); // ECO0692_ANHNT - P28 - 28/12/2026

  // START - Cursor - pos-search-full-catalog - 18/12/2026
  // Tìm theo mã / tên phải quét đủ danh mục, không chỉ trang đầu.
  const hasQuery = query.trim() !== "";
  useEffect(() => {
    if (hasQuery) void ensureFullCatalog();
  }, [hasQuery, ensureFullCatalog]);
  // END - Cursor - pos-search-full-catalog - 18/12/2026

  // START - Cursor - pos-auto-full-catalog - 20/12/2026
  useEffect(() => {
    if (catalogPartial && !catalogLoading) void ensureFullCatalog();
  }, [catalogPartial, catalogLoading, ensureFullCatalog]);
  // END - Cursor - pos-auto-full-catalog - 20/12/2026

  // Re-fetch taxonomy when staff returns to the tab after editing /admin.
  useEffect(() => {
    if (!catalogDeferred) return;
    // START - ECO0692_ANHNT - P28 - 28/12/2026
    // Quick tab switches only pull stock (separate effect); full catalog + taxonomy after a real absence.
    let hiddenAt = 0;
    function onVisible() {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      if (document.visibilityState !== "visible") return;
      const hiddenFor = hiddenAt > 0 ? Date.now() - hiddenAt : 0;
      hiddenAt = 0;
      if (hiddenFor < POS_CATALOG_REFRESH_AFTER_HIDDEN_MS) return;
      // END - ECO0692_ANHNT - P28 - 28/12/2026
      if (progressiveBootRef.current) return;
      invalidatePosCatalogCache();
      void fetchPosCatalogWithTaxonomy().then((result) => { // ECO0692_ANHNT - P28 - 28/12/2026
        if (!result.ok) return;
        if (progressiveBootRef.current) return;
        catalogFullRef.current = true;
        setCatalogPartial(false);
        setPosCatalogCache(result.data.catalog);
        setCatalog(result.data.catalog);
        setBrands(result.data.brands);
        setProductTypes(result.data.productTypes);
      });
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [catalogDeferred]); // TLKV - taxonomy on focus - 01/12/2026

  useEffect(() => {
    const { signal, isStale, cleanup } = createEffectAbort();
    void withAbortSignal(signal, () => listPosBestSellers(10))
      .then((rows) => {
        if (isStale()) return;
        setBestSellerSkus(new Set(rows.map((row) => row.sku)));
      })
      .catch((err) => {
        if (isAbortError(err) || isStale()) return;
        setBestSellerSkus(new Set());
      });
    return cleanup;
  }, []);

  useEffect(() => {
    const { signal, isStale, cleanup } = createEffectAbort();
    let refreshInFlight = false;
    let lastRefreshAt = 0;

    async function pullStock() {
      const now = Date.now();
      if (refreshInFlight || now - lastRefreshAt < 2_000 || isStale()) return;
      refreshInFlight = true;
      lastRefreshAt = now;
      setStockRefreshing(true);
      try {
        const stockResult = await withAbortSignal(signal, () => refreshPosStock());
        if (isStale()) return;
        if (!stockResult.ok) {
          setAlert({
            tone: "error",
            title: "Không làm mới được tồn kho",
            reason: formatActionError(
              stockResult.message,
              "Không tải được số lượng tồn hiện tại.",
            ),
          });
          return;
        }
        const map = stockResult.data;
        setCatalog((current) => current.map((item) => applyStoreStockMap(item, map)));
      } catch (err) {
        if (isAbortError(err) || isStale()) return;
        // START - Cursor - stale-server-action - 23/12/2026
        if (isStaleServerActionError(err) && !hasCartItemsRef.current) {
          const reloadKey = "tlkv:stale-action-reload-at";
          const lastReload = Number(window.sessionStorage.getItem(reloadKey) || "0");
          if (Date.now() - lastReload > 30_000) {
            window.sessionStorage.setItem(reloadKey, String(Date.now()));
            window.location.reload();
            return;
          }
        }
        // END - Cursor - stale-server-action - 23/12/2026
        setAlert({
          tone: "error",
          title: "Không làm mới được tồn kho",
          reason: formatActionError(err, "Không tải được số lượng tồn hiện tại."),
        });
      } finally {
        refreshInFlight = false;
        if (!isStale()) setStockRefreshing(false);
      }
    }

    function onVisibility() {
      if (document.visibilityState === "visible") void pullStock();
    }
    function onFocus() {
      void pullStock();
    }

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    return () => {
      cleanup();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  // START - Cursor - mg-sell-as-normal - 16/12/2026
  // PO: giữ 4 card nhóm + picker; chỉ enable bán (giá last_cost khi board sell=0) — không tách MG ra lưới.
  const gridCatalog = useMemo<PosCatalogItem[]>(() => {
    const groupCards = MARKET_GOLD_CLASSES.flatMap((cls): PosCatalogItem[] => {
      const members = catalog.filter(
        (item) => item.isMarketGold && item.marketClass === cls && item.quantity > 0,
      );
      if (members.length === 0) return [];
      const sell = marketPrices[cls]?.sellDong ?? 0;
      const memberPriced = members.find((m) => m.unitPriceDong != null && m.unitPriceDong > 0);
      const displayUnit =
        sell > 0 ? sell : memberPriced?.unitPriceDong != null ? memberPriced.unitPriceDong : null;
      return [
        {
          skuId: `market-group:${cls}`,
          sku: MARKET_GOLD_GROUP,
          name: MARKET_GOLD_CLASS_LABEL[cls],
          quantity: members.reduce((sum, item) => sum + item.quantity, 0),
          weightChi: 1,
          unitPriceDong: displayUnit,
          goldUnitDong: sell > 0 ? sell : memberPriced?.goldUnitDong ?? null,
          imageUrl: null,
          category: MARKET_GOLD_GROUP,
          browseGroup: MARKET_GOLD_GROUP,
          brandId: members[0]?.brandId ?? null,
          brandName: members[0]?.brandName ?? MARKET_GOLD_GROUP,
          isMarketGold: true,
          marketGroupClass: cls,
        },
      ];
    });
    return [...groupCards, ...catalog.filter((item) => !item.isMarketGold)];
  }, [catalog, marketPrices]);

  const pickerItems = useMemo(
    () =>
      pickerClass
        ? catalog.filter(
            (item) => item.isMarketGold && item.marketClass === pickerClass && item.quantity > 0,
          )
        : [],
    [catalog, pickerClass],
  );

  function onGridAdd(item: PosCatalogItem) {
    if (item.marketGroupClass) {
      setPickerClass(item.marketGroupClass);
      return;
    }
    addItem(item);
  }
  // END - Cursor - mg-sell-as-normal - 16/12/2026

  const brandScopedCatalog = useMemo(() => {
    return gridCatalog.filter((item) => {
      if (brandId === "all") return true;
      if (brandId === "none") return !item.brandId;
      return item.brandId === brandId;
    });
  }, [brandId, gridCatalog]);

  const categoryOptions = useMemo(() => {
    return Array.from(
      new Set(
        brandScopedCatalog
          .map((item) => item.category?.trim())
          .filter((name): name is string => Boolean(name)),
      ),
    ).sort((a, b) => a.localeCompare(b, "vi"));
  }, [brandScopedCatalog]);

  const productTypeOptions = useMemo(() => {
    const ids = new Set(
      brandScopedCatalog
        .map((item) => item.productTypeId)
        .filter((id): id is string => Boolean(id)),
    );
    const hasNone = brandScopedCatalog.some((item) => !item.productTypeId);
    return {
      types: productTypes.filter((type) => ids.has(type.id)),
      hasNone,
    };
  }, [brandScopedCatalog, productTypes]);

  const bestSellerBrowseGroups = useMemo(() => {
    const groups = new Set<string>();
    if (bestSellerSkus.size === 0) return groups;
    for (const item of brandScopedCatalog) {
      if (bestSellerSkus.has(item.sku)) groups.add(item.browseGroup);
    }
    return groups;
  }, [bestSellerSkus, brandScopedCatalog]);

  const groups = useMemo(() => {
    const unique = Array.from(new Set(brandScopedCatalog.map((item) => item.browseGroup)));
    const base = prioritizeGoldGroupLabels(["Tất cả", ...unique]);
    if (bestSellerBrowseGroups.size === 0) return base;
    return prioritizeBestSellerGroupLabels(base, bestSellerBrowseGroups);
  }, [bestSellerBrowseGroups, brandScopedCatalog]);

  useEffect(() => {
    if (categoryName !== "all" && !categoryOptions.includes(categoryName)) {
      setCategoryName("all");
    }
  }, [categoryName, categoryOptions]);

  useEffect(() => {
    if (productTypeId === "all") return;
    if (productTypeId === "none") {
      if (!productTypeOptions.hasNone) setProductTypeId("all");
      return;
    }
    if (!productTypeOptions.types.some((type) => type.id === productTypeId)) {
      setProductTypeId("all");
    }
  }, [productTypeId, productTypeOptions]);

  useEffect(() => {
    if (group !== "Tất cả" && !groups.includes(group)) {
      setGroup("Tất cả");
    }
  }, [group, groups]);

  useEffect(() => {
    if (mspSkuIds.length === 0) return;
    const missing = mspSkuIds.filter(
      (id) => !catalogRef.current.some((row) => row.skuId === id),
    );
    if (missing.length === 0) return;
    const { signal, isStale, cleanup } = createEffectAbort();
    void fetchPosCatalogBySkuIds(missing, signal) // ECO0692_ANHNT - P28 - 28/12/2026
      .then((result) => {
        if (isStale() || !result.ok || result.data.length === 0) return;
        setCatalog((current) => upsertCatalogBySkuId(current, result.data));
      })
      .catch((err) => {
        if (isAbortError(err) || isStale()) return;
      });
    return cleanup;
  }, [mspSkuIds]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const mspSet = new Set(mspSkuIds);
    // MSP hit: show from full catalog, ignore brand/category/type/group filters.
    const mspHits = q.length >= 2 ? gridCatalog.filter((item) => mspSet.has(item.skuId)) : [];
    const rows = brandScopedCatalog.filter((item) => {
      // Only exclude when MSP search is active — avoid hiding SKUs while debounce clears.
      if (q.length >= 2 && mspSet.has(item.skuId)) return false;
      const matchesCategory =
        categoryName === "all" || (item.category || "").trim() === categoryName;
      const matchesType =
        productTypeId === "all" ||
        (productTypeId === "none" ? !item.productTypeId : item.productTypeId === productTypeId);
      const matchesMetal =
        metalClass === "all" ||
        (metalClass === "none" ? !item.metalClass : item.metalClass === metalClass);
      const matchesGroup = group === "Tất cả" || item.browseGroup === group;
      const matchesQuery =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.brandName || "").toLowerCase().includes(q);
      return matchesCategory && matchesType && matchesMetal && matchesGroup && matchesQuery;
    });
    const seen = new Set(mspHits.map((item) => item.skuId));
    const merged = [...mspHits, ...rows.filter((item) => !seen.has(item.skuId))];
    const goldFirst = prioritizeGoldFirst(merged, isGoldCatalogItem);
    if (group !== "Tất cả" || bestSellerSkus.size === 0) return goldFirst;
    return prioritizeBestSellerItems(goldFirst, (item) => bestSellerSkus.has(item.sku));
  }, [
    bestSellerSkus,
    brandScopedCatalog,
    categoryName,
    gridCatalog,
    group,
    metalClass,
    productTypeId,
    query,
    mspSkuIds,
  ]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageItems = filtered.slice(pageIndex * PAGE_SIZE, pageIndex * PAGE_SIZE + PAGE_SIZE);

  const lines: CartLine[] = Object.entries(cart)
    .map(([skuId, entry]) => {
      const item = catalog.find((row) => row.skuId === skuId);
      if (!item) return null;
      return toCartLine(item, entry);
    })
    .filter((line): line is CartLine => line !== null);

  const merchandiseTotal = lines.reduce((sum, line) => sum + cartLineTotalDong(line), 0);
  const extraDong = chargesTotalDong(charges);
  // P18: voucher chỉ cho Bán hàng thường (pos_complete_sale), không cho đơn đã lưu.
  const vouchersEnabled = !activeHeldOrderId;
  // START - Cursor - p18-voucher-type2-type4 - 24/12/2026
  const voucherCartLines: VoucherCartLine[] = lines.map((line) => {
    const item = catalog.find((row) => row.skuId === line.skuId);
    return {
      skuId: line.skuId,
      sku: line.sku,
      name: line.name,
      metalClass: item?.metalClass ?? null,
      quantity: line.quantity,
      unitPriceDong: line.unitPriceDong,
      lineTotalDong: cartLineTotalDong(line),
      laborFinalUnitDong: line.laborFeeDong + line.laborAdjustDong,
      buyPerPieceDong: item?.voucherBuyPerPieceDong ?? null,
      isPieceDisplay: item
        ? displayAsPiece(item.weightChi, item.goldAge ?? null, {
            metalClass: item.metalClass,
            marketClass: item.marketClass ?? item.marketGroupClass ?? null,
            measuredWeightChi: item.measuredWeightChi,
          })
        : false,
    };
  });
  // END - Cursor - p18-voucher-type2-type4 - 24/12/2026
  const voucherState = vouchersEnabled
    ? reconcileVoucherSelections(voucherSelections, voucherCartLines)
    : { slots: {}, totalDiscountDong: 0 };
  const voucherDiscountDong = voucherState.totalDiscountDong;
  const displayTotal = merchandiseTotal + extraDong - voucherDiscountDong;
  const isPreorder = lines.some((line) => line.stock <= 0);
  const operatorName =
    saleContext.operators.find((op) => op.id === operatorStaffId)?.fullName ?? null;

  const effectivePaidDong = resolvePaidDong(payMode, paidDong, displayTotal);
  const remainingDong = Math.max(0, displayTotal - effectivePaidDong);

  useEffect(() => {
    syncPaymentAllocations(effectivePaidDong);
    setPaymentMethod(resolvePaymentMethod());
    // Intentionally sync when paid target / method toggles change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectivePaidDong, useCash, useTransfer]);

  const recentItems = recentIds
    .map((id) => catalog.find((item) => item.skuId === id))
    .filter((item): item is PosCatalogItem => Boolean(item));

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "F2") {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key === "F3") {
        event.preventDefault();
        setPickingCustomer(true);
      }
      if (event.key === "F8") {
        event.preventDefault();
        clearOrder();
      }
      if (event.key === "F9") {
        event.preventDefault();
        if (paid) return;
        if (pickingCustomer) return;
        if (savingHold) return;
        if (reviewing) void onCheckout();
        else openReview();
      }
      if (event.key === "Delete" && lines.length > 0) {
        event.preventDefault();
        removeLine(lines[lines.length - 1].skuId);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function addItem(item: PosCatalogItem) {
    if (browseOnly) return;
    if (item.unitPriceDong === null) {
      setAlert({
        tone: "error",
        title: "Không thêm được sản phẩm",
        reason: `Mã hàng ${item.sku} chưa có giá bán, không thể thêm vào đơn.`,
      });
      return;
    }
    const inCart = cart[item.skuId]?.quantity ?? 0;
    if (item.quantity > 0 && inCart + 1 > item.quantity) {
      setAlert({
        tone: "error",
        title:
          item.fundCustodyQty != null
            ? "Vượt số lượng Quỹ vàng được cấp"
            : "Không đủ số lượng tồn kho",
        reason:
          item.fundCustodyQty != null
            ? "Chỉ bán trong hạn mức custody Admin đã cấp. Không dùng tồn cửa hàng để tăng SL."
            : "Không thể bán vượt tồn. Hết hàng thì thêm để đặt hàng, không được đặt khi còn tồn nhưng thiếu SL.",
        detail: `${sellableQtyLabel(item)}. Bạn đang chọn: ${inCart + 1}.`,
      });
      return;
    }
    void ensureSessionOpen().then((ok) => {
      if (!ok) return;
      setCart((current) => ({
        ...current,
        [item.skuId]: {
          ...current[item.skuId],
          quantity: inCart + 1,
          adj: current[item.skuId]?.adj ?? 0,
        },
      }));
      setRecentIds((current) => [item.skuId, ...current.filter((id) => id !== item.skuId)].slice(0, 8));
    });
  }

  async function tryAddFromLabelCode(raw: string) {
    const code = raw.trim();
    if (code.length < 2) return;

    const now = Date.now();
    if (code === lastScanRef.current.code && now - lastScanRef.current.at < 600) return;
    lastScanRef.current = { code, at: now };

    const gate = scanGateRef.current;
    if (gate.paid || gate.reviewing || gate.pickingCustomer || gate.hasPicker) return;
    if (scanBusyRef.current) return;

    if (ycScanOpensSavedOrder && isPosSavedOrderScanCode(code)) {
      scanBusyRef.current = true;
      try {
        const found = await findSaleAwaitingGoldByDocumentCode(code);
        if (!found.ok) {
          setAlert({
            tone: "error",
            title: "Không mở được đơn đã lưu",
            reason: found.message,
          });
          return;
        }
        if (!found.data) {
          setAlert({
            tone: "error",
            title: "Không thấy đơn đã lưu",
            reason: `Không có đơn khớp mã «${code.trim().toUpperCase()}» trong «Đơn đã lưu».`,
          });
          return;
        }
        setMainTab("sell");
        setQuery("");
        const refreshed = await refreshSalesAwaitingGold();
        if (refreshed.ok) {
          setAwaitingGold(refreshed.data.items);
          const fresh =
            refreshed.data.items.find((item) => item.saleId === found.data?.saleId) ?? found.data;
          setGoldConfirmRow(fresh);
        } else {
          setGoldConfirmRow(found.data);
        }
        setReviewing(true);
      } catch (err) {
        setAlert({
          tone: "error",
          title: "Không mở được đơn đã lưu",
          reason: formatActionError(err instanceof Error ? err.message : "Lỗi không xác định."),
        });
      } finally {
        scanBusyRef.current = false;
      }
      return;
    }

    if (catalogRef.current.length === 0) {
      // START - Cursor - P10-04 - 04/12/2026
      setAlert({
        tone: "error",
        title: catalogLoading ? "Đang tải danh mục" : "Không có sản phẩm để bán",
        reason: catalogLoading
          ? "Chờ danh sách sản phẩm tải xong rồi quét lại."
          : employeeFundEnabled
            ? "Tài khoản chưa được Admin cấp vàng để bán."
            : "Danh mục bán đang trống.",
      });
      // END - Cursor - P10-04 - 04/12/2026
      return;
    }

    scanBusyRef.current = true;
    setQuery(code);
    setPageIndex(0);
    try {
      const resolved = await resolveUniqueSkuIdByLabelCode(code);
      if (resolved.status === "empty") return;
      if (resolved.status === "not_found") {
        setAlert({
          tone: "error",
          title: "Không tìm thấy tem",
          reason: `Không có sản phẩm khớp mã «${code}».`,
        });
        return;
      }
      if (resolved.status === "ambiguous") {
        setAlert({
          tone: "error",
          title: "Nhiều sản phẩm khớp",
          reason: `Mã «${code}» khớp ${resolved.count} SKU. Quét đủ mã tem hoặc chọn tay trên lưới.`,
        });
        return;
      }

      let item = catalogRef.current.find((row) => row.skuId === resolved.skuId);
      if (!item) {
        const hydrated = await fetchPosCatalogBySkuIds([resolved.skuId]); // ECO0692_ANHNT - P28 - 28/12/2026
        if (hydrated.ok && hydrated.data[0]) {
          item = hydrated.data[0];
          setCatalog((current) => upsertCatalogBySkuId(current, hydrated.data));
        }
      }
      if (!item) {
        setAlert({
          tone: "error",
          title: "Sản phẩm không có trên quầy",
          reason: `Đã nhận mã «${code}» nhưng SKU không nằm trong danh mục bán hiện tại.`,
        });
        return;
      }
      if (item.marketGroupClass) {
        setPickerClass(item.marketGroupClass);
        return;
      }

      addItem(item);
      setQuery("");
      searchRef.current?.focus();
    } catch (err) {
      setAlert({
        tone: "error",
        title: "Không quét được tem",
        reason: formatActionError(err instanceof Error ? err.message : "Lỗi không xác định."),
      });
    } finally {
      scanBusyRef.current = false;
    }
  }

  catalogRef.current = catalog;
  scanGateRef.current = {
    paid: Boolean(paid),
    reviewing,
    pickingCustomer,
    hasPicker: Boolean(pickerClass),
  };
  tryAddFromLabelCodeRef.current = tryAddFromLabelCode;

  useEffect(() => {
    return subscribeBarcodeWedge({
      onScan: (code) => {
        void tryAddFromLabelCodeRef.current(code);
      },
      shouldIgnore: () => {
        const gate = scanGateRef.current;
        return gate.paid || gate.reviewing || gate.pickingCustomer || gate.hasPicker;
      },
    });
  }, []);

  function setQty(skuId: string, quantity: number) {
    const item = catalog.find((row) => row.skuId === skuId);
    if (!item) return;
    if (quantity <= 0) {
      removeLine(skuId);
      return;
    }
    if (item.quantity > 0 && quantity > item.quantity) {
      setAlert({
        tone: "error",
        title:
          item.fundCustodyQty != null
            ? "Vượt số lượng Quỹ vàng được cấp"
            : "Không đủ số lượng tồn kho",
        reason:
          item.fundCustodyQty != null
            ? `«${item.name}» chỉ còn ${item.quantity} trên Quỹ vàng — không bán vượt cấp.`
            : `Sản phẩm "${item.name}" không đủ tồn để bán số lượng này.`,
        detail: `${sellableQtyLabel(item)}. Bạn đang chọn: ${quantity}.`,
      });
      return;
    }
    setCart((current) => ({
      ...current,
      [skuId]: {
        ...current[skuId],
        quantity,
        adj: current[skuId]?.adj ?? 0,
      },
    }));
  }

  function setAdj(skuId: string, adj: number) {
    setCart((current) => {
      const entry = current[skuId];
      if (!entry) return current;
      const nextAdj = Number.isFinite(adj) ? Math.trunc(adj) : 0;
      return {
        ...current,
        [skuId]: { ...entry, adj: nextAdj },
      };
    });
  }

  function setStoneQuantity(skuId: string, quantity: number) {
    setCart((current) => {
      const entry = current[skuId];
      if (!entry) return current;
      const next = Number.isFinite(quantity) ? Math.max(0, Math.trunc(quantity)) : 0;
      return { ...current, [skuId]: { ...entry, stoneQty: next } };
    });
  }

  function setStoneUnitPrice(skuId: string, unitDong: number) {
    setCart((current) => {
      const entry = current[skuId];
      if (!entry) return current;
      const next = Number.isFinite(unitDong) ? Math.max(0, Math.trunc(unitDong)) : 0;
      return { ...current, [skuId]: { ...entry, stoneUnit: next } };
    });
  }

  /** Tiền công cuối >= 0: không giảm quá tiền công gốc. */
  function setLaborAdj(skuId: string, laborAdjDong: number) {
    const base = catalog.find((row) => row.skuId === skuId)?.laborFeeDong ?? 0;
    setCart((current) => {
      const entry = current[skuId];
      if (!entry) return current;
      const raw = Number.isFinite(laborAdjDong) ? Math.trunc(laborAdjDong) : 0;
      return { ...current, [skuId]: { ...entry, laborAdj: Math.max(-base, raw) } };
    });
  }

  function removeLine(skuId: string) {
    setCart((current) => {
      const next = { ...current };
      delete next[skuId];
      return next;
    });
    setRecentIds((current) => current.filter((id) => id !== skuId));
  }

  const fetchActiveVouchers = useCallback(
    (isCurrent: () => boolean = () => true) =>
      loadActiveVouchersForPosAction()
        .then((res) => {
          if (!isCurrent()) return;
          if (res.ok) {
            setActiveVouchers(res.data);
            setVouchersError(null);
          } else {
            setVouchersError(formatActionError(res.message, "Không tải được danh sách voucher."));
          }
        })
        .catch((err) => {
          if (isCurrent()) {
            setVouchersError(formatActionError(err, "Không tải được danh sách voucher."));
          }
        })
        .finally(() => {
          if (isCurrent()) setVouchersLoading(false);
        }),
    [],
  );

  function loadVouchers() {
    setVouchersLoading(true);
    setVouchersError(null);
    return fetchActiveVouchers();
  }

  useEffect(() => {
    let alive = true;
    void fetchActiveVouchers(() => alive);
    return () => {
      alive = false;
    };
  }, [fetchActiveVouchers]);

  function resetDraft() {
    setCart({});
    setCharges([]);
    setVoucherSelections({});
    setOperatorStaffId("");
    setPickupDueAt(defaultPickupDueAt());
    setRecentIds([]);
    setNote("");
    setCustomer(null);
    setPayMode("FULL");
    setPaidDong(0);
    setDueDate(defaultDueDateIso());
    setReviewing(false);
    setPaymentMethod("CASH");
    setUseCash(true);
    setUseTransfer(false);
    setCashDong(0);
    setTransferDong(0);
    setActiveHeldOrderId(null);
    setActiveHoldNo(null);
    idempotencyKey.current = null;
  }

  function clearOrder() {
    const hadItems = Object.keys(cart).length > 0;
    const holdNo = activeHoldNo;
    resetDraft();
    if (hadItems) {
      setAlert({
        tone: "success",
        title: holdNo ? "Đã đóng đơn đang soạn" : "Đã hủy đơn nháp",
        reason: holdNo
          ? `Giỏ đã xóa. Đơn ${holdNo} vẫn nằm trong danh sách lưu đơn.`
          : "Giỏ hàng đã xóa. Kho không đổi vì đơn chưa hoàn tất.",
      });
    }
  }

  async function reloadHeldList() {
    setHeldLoading(true);
    try {
      const result = await fetchHeldOrders();
      if (!result.ok) {
        setAlert({
          tone: "error",
          title: "Không tải được đơn lưu",
          reason: formatActionError(result.message, "Không tải được danh sách đơn lưu."),
        });
        return;
      }
      setHeldList(result.data.items);
      setHeldVisibleToAll(result.data.visibleToAll);
      setHeldSeesAll(result.data.seesAll);
    } finally {
      setHeldLoading(false);
    }
  }

  async function onSaveHold() {
    const items = Object.entries(cart)
      .map(([skuId, entry]) => {
        const item = catalog.find((row) => row.skuId === skuId);
        if (!item || entry.quantity <= 0) return null;
        return {
          sku_id: skuId,
          quantity: entry.quantity,
          price_adjustment_per_chi: entry.adj,
        };
      })
      .filter(
        (
          row,
        ): row is { sku_id: string; quantity: number; price_adjustment_per_chi: number } =>
          row !== null,
      );
    if (items.length === 0 || pending || savingHold) return;
    if (!customer || customer.isWalkIn) {
      setAlert({
        tone: "error",
        title: "Chưa chọn khách hàng",
        reason: "Vui lòng chọn khách hàng trước khi xác nhận hóa đơn.",
      });
      setPickingCustomer(true);
      return;
    }
    setSavingHold(true);
    try {
      const heldMethod = resolvePaymentMethod();
      const saved = await saveHeldOrder({
        customerId: customer.id,
        paymentMethod: heldMethod === "MIXED" ? "CASH" : heldMethod,
        note,
        heldOrderId: activeHeldOrderId,
        items,
      });
      if (!saved.ok) {
        setAlert({
          tone: "error",
          title: "Không lưu được đơn",
          reason: formatActionError(saved.message, "Lưu đơn thất bại. Giỏ hàng vẫn giữ nguyên."),
        });
        return;
      }
      resetDraft();
      await reloadHeldList();
      setAlert({
        tone: "success",
        title: "Đã lưu đơn",
        reason: `${saved.data.holdNo} chưa thanh toán. Kho chưa trừ. Quầy trống để nhận khách tiếp.`,
      });
    } catch (err) {
      setAlert({
        tone: "error",
        title: "Không lưu được đơn",
        reason: formatActionError(err, "Lưu đơn thất bại. Giỏ hàng vẫn giữ nguyên."),
      });
    } finally {
      setSavingHold(false);
    }
  }

  function requestResumeHold(id: string) {
    if (pending || savingHold) return;
    const hasItems = Object.keys(cart).length > 0;
    if (hasItems && activeHeldOrderId !== id) {
      setReplaceHoldId(id);
      return;
    }
    void applyHeldOrder(id);
  }

  async function applyHeldOrder(id: string) {
    setHeldBusyId(id);
    setReplaceHoldId(null);
    try {
      const loaded = await getHeldOrder(id);
      if (!loaded.ok) {
        setAlert({
          tone: "error",
          title: "Không mở được đơn đã lưu",
          reason: formatActionError(loaded.message, "Không tải được chi tiết đơn lưu."),
        });
        return;
      }
      const detail = loaded.data;
      const nextCart: CartQtyMap = {};
      const missing: string[] = [];
      const overStock: string[] = [];
      for (const item of detail.items) {
        const cat = catalog.find((row) => row.skuId === item.skuId);
        if (!cat || cat.unitPriceDong === null) {
          missing.push(item.sku);
          continue;
        }
        const weight = cat.weightChi > 0 ? cat.weightChi : 1;
        const adj = Math.round((item.unitPriceDong - cat.unitPriceDong) / weight);
        nextCart[item.skuId] = { quantity: item.quantity, adj };
        if (cat.quantity > 0 && item.quantity > cat.quantity) {
          overStock.push(`${item.name} (tồn ${cat.quantity}, đơn ${item.quantity})`);
        }
      }
      if (Object.keys(nextCart).length === 0) {
        setAlert({
          tone: "error",
          title: "Không mở được đơn đã lưu",
          reason: "Không còn sản phẩm nào trên quầy để điền lại giỏ.",
          detail: missing.length ? `Mã không còn bán: ${missing.join(", ")}.` : undefined,
        });
        return;
      }
      setCart(nextCart);
      setRecentIds(Object.keys(nextCart));
      setCustomer(customerFromHold(detail));
      setNote(detail.note ?? "");
      setPaymentMethod(detail.paymentMethod === "TRANSFER" ? "TRANSFER" : "CASH");
      setUseCash(detail.paymentMethod !== "TRANSFER");
      setUseTransfer(detail.paymentMethod === "TRANSFER");
      setPayMode("FULL");
      setPaidDong(0);
      setDueDate(defaultDueDateIso());
      setReviewing(false);
      setActiveHeldOrderId(detail.id);
      setActiveHoldNo(detail.holdNo);
      idempotencyKey.current = null;
      if (missing.length || overStock.length) {
        setAlert({
          tone: "error",
          title: "Đã mở đơn, cần kiểm tra giỏ",
          reason: missing.length
            ? `Một số mã không còn trên quầy: ${missing.join(", ")}.`
            : "Một số dòng vượt tồn hiện tại. Điều chỉnh trước khi thanh toán.",
          detail: overStock.length ? overStock.join(". ") : undefined,
        });
      }
    } catch (err) {
      setAlert({
        tone: "error",
        title: "Không mở được đơn đã lưu",
        reason: formatActionError(err, "Không tải được chi tiết đơn lưu."),
      });
    } finally {
      setHeldBusyId(null);
    }
  }

  async function confirmCancelHold(id: string) {
    setHeldBusyId(id);
    setCancelHoldId(null);
    try {
      const result = await cancelHeldOrder(id);
      if (!result.ok) {
        setAlert({
          tone: "error",
          title: "Không hủy được đơn lưu",
          reason: formatActionError(result.message, "Hủy đơn lưu thất bại."),
        });
        return;
      }
      if (activeHeldOrderId === id) {
        resetDraft();
      }
      await reloadHeldList();
      setAlert({
        tone: "success",
        title: "Đã hủy đơn lưu",
        reason: `${result.data.holdNo} đã đóng. Kho không đổi.`,
      });
    } catch (err) {
      setAlert({
        tone: "error",
        title: "Không hủy được đơn lưu",
        reason: formatActionError(err, "Hủy đơn lưu thất bại."),
      });
    } finally {
      setHeldBusyId(null);
    }
  }

  function paymentValidationError(): string | null {
    if (saleContext.isShared && !operatorStaffId) {
      return "Tài khoản dùng chung phải chọn nhân viên đứng quầy.";
    }
    if ((isPreorder || payMode !== "FULL") && !pickupDueAt) {
      return "Đặt cọc / đặt hàng phải có thời điểm dự kiến nhận vàng.";
    }
    const voucherError = voucherSlotsBlockingError(voucherState.slots);
    if (voucherError) return voucherError;
    for (const charge of charges) {
      const named = charge.name.trim();
      if (!named && charge.amountDong <= 0 && !charge.reason.trim()) continue;
      if (!named) return "Khoản thu thêm phải có tên.";
      if (charge.amountDong <= 0) return "Khoản thu thêm phải lớn hơn 0. Không dùng khoản âm để giảm giá.";
      if (!charge.reason.trim()) return `Khoản "${named}" cần lý do.`;
    }
    // P10 §5.3: Flag ON — QV không chọn method/status; provisional CASH + full YC amount.
    if (employeeFundEnabled) return null;
    if (payMode === "FULL") {
      return paymentSplitValidationError(displayTotal);
    }
    if (effectivePaidDong < displayTotal && !dueDate) {
      return "Đơn còn nợ phải có ngày hẹn trả tiền.";
    }
    if (payMode === "PARTIAL") {
      if (paidDong > displayTotal) {
        return "Số tiền thu không được vượt tổng đơn.";
      }
    }
    return paymentSplitValidationError(effectivePaidDong);
  }

  function paymentSplitValidationError(targetPaid: number): string | null {
    if (targetPaid <= 0) return null;
    if (!useCash && !useTransfer) {
      return "Chọn ít nhất một hình thức thanh toán (Tiền mặt và/hoặc Chuyển khoản).";
    }
    const cashPart = useCash ? Math.max(0, Math.trunc(cashDong)) : 0;
    const transferPart = useTransfer ? Math.max(0, Math.trunc(transferDong)) : 0;
    if (useCash && !useTransfer && cashPart !== targetPaid) {
      return "Số tiền mặt phải bằng số tiền thu.";
    }
    if (useTransfer && !useCash && transferPart !== targetPaid) {
      return "Số tiền chuyển khoản phải bằng số tiền thu.";
    }
    if (useCash && useTransfer) {
      if (cashPart <= 0 || transferPart <= 0) {
        return "Khi chọn cả hai hình thức, mỗi khoản phải lớn hơn 0.";
      }
      if (cashPart + transferPart !== targetPaid) {
        return `Tổng tiền mặt + chuyển khoản phải bằng số tiền thu (${formatDongDigits(targetPaid)}đ).`;
      }
    }
    if (useTransfer) {
      if (transferAccountKind !== "COMPANY" && transferAccountKind !== "PERSONAL") {
        return "Chuyển khoản phải chọn tài khoản công ty hoặc cá nhân.";
      }
      if (transferAccountKind === "PERSONAL" && !transferAccountNote.trim()) {
        return "Tài khoản cá nhân cần thông tin nhận diện (tên/số TK).";
      }
    }
    return null;
  }

  function resolvePaymentMethod(): "CASH" | "TRANSFER" | "MIXED" {
    if (useCash && useTransfer) return "MIXED";
    if (useTransfer) return "TRANSFER";
    return "CASH";
  }

  function buildPaymentSplits(targetPaid: number): Array<{
    method: "CASH" | "TRANSFER";
    amount_dong: number;
    receive_account_kind?: "COMPANY" | "PERSONAL" | null;
    receive_account_note?: string | null;
  }> {
    if (targetPaid <= 0) return [];
    const splits: Array<{
      method: "CASH" | "TRANSFER";
      amount_dong: number;
      receive_account_kind?: "COMPANY" | "PERSONAL" | null;
      receive_account_note?: string | null;
    }> = [];
    if (useCash) {
      const amount = useTransfer ? Math.max(0, Math.trunc(cashDong)) : targetPaid;
      if (amount > 0) splits.push({ method: "CASH", amount_dong: amount });
    }
    if (useTransfer) {
      const amount = useCash ? Math.max(0, Math.trunc(transferDong)) : targetPaid;
      if (amount > 0) {
        splits.push({
          method: "TRANSFER",
          amount_dong: amount,
          receive_account_kind: transferAccountKind || null,
          receive_account_note:
            transferAccountKind === "PERSONAL" ? transferAccountNote.trim() || null : null,
        });
      }
    }
    return splits;
  }

  function syncPaymentAllocations(targetPaid: number, nextCash = useCash, nextTransfer = useTransfer) {
    if (targetPaid <= 0 || (!nextCash && !nextTransfer)) {
      setCashDong(0);
      setTransferDong(0);
      return;
    }
    if (nextCash && nextTransfer) {
      const cash = Math.min(Math.max(0, Math.trunc(cashDong)), targetPaid);
      const safeCash = cash > 0 && cash < targetPaid ? cash : Math.floor(targetPaid / 2);
      setCashDong(safeCash);
      setTransferDong(targetPaid - safeCash);
      return;
    }
    if (nextCash) {
      setCashDong(targetPaid);
      setTransferDong(0);
      return;
    }
    setCashDong(0);
    setTransferDong(targetPaid);
  }

  function openReview() {
    if (lines.length === 0 || pending) return;
    if (!customer || customer.isWalkIn) {
      setAlert({
        tone: "error",
        title: "Chưa chọn khách hàng",
        reason: "Vui lòng chọn khách hàng trước khi xác nhận hóa đơn.",
      });
      setPickingCustomer(true);
      return;
    }
    const priceOut = lines.some((line) =>
      isPricePerChiOutOfAllowedRange(
        transactionPricePerChiDong(
          line.referenceUnitPriceDong,
          line.priceAdjustmentPerChi,
          line.weightChi,
        ),
        line.referenceUnitPriceDong,
        line.weightChi,
      ),
    );
    if (priceOut) {
      setAlert({
        tone: "error",
        title: "Giá ngoài khoảng cho phép",
        reason: PRICE_OUT_OF_RANGE_CONFIRM,
      });
      return;
    }
    const error = paymentValidationError();
    if (error) {
      setAlert({
        tone: "error",
        title: "Không thể xác nhận thanh toán",
        reason: error,
      });
      return;
    }
    if (resolvePaidDong(payMode, paidDong, displayTotal) === 0) {
      setConfirmZeroPay(true);
      return;
    }
    setReviewing(true);
  }

  async function reloadAwaitingGold() {
    if (!employeeFundEnabled) return;
    const res = await refreshSalesAwaitingGold();
    if (res.ok) setAwaitingGold(res.data.items);
  }

  async function onRefreshHeldAndFundStatus() {
    await Promise.all([reloadHeldList(), reloadAwaitingGold()]);
  }

  async function confirmRejectAwaitingGold() {
    if (!rejectAwaitingRow) return;
    const reason = rejectAwaitingReason.trim();
    if (!reason) {
      setRejectAwaitingError("Bắt buộc nhập lý do hủy.");
      return;
    }
    setRejectAwaitingError(null);
    setHeldBusyId(rejectAwaitingRow.saleId);
    try {
      const res = await rejectAwaitingSaleYc({
        saleId: rejectAwaitingRow.saleId,
        reason,
      });
      if (!res.ok) {
        setRejectAwaitingError(formatActionError(res.message));
        return;
      }
      setRejectAwaitingRow(null);
      setRejectAwaitingReason("");
      if (goldConfirmRow?.saleId === rejectAwaitingRow.saleId) {
        setGoldConfirmRow(null);
        setReviewing(false);
      }
      await onRefreshHeldAndFundStatus();
      setAlert({
        tone: "success",
        title: "Đã hủy yêu cầu thu",
        reason: `${res.data.code}${res.data.invoiceNo ? ` · ${res.data.invoiceNo}` : ""} — phiếu REJECTED, HĐ void.`,
      });
    } catch (err) {
      setRejectAwaitingError(formatActionError(err, "Hủy yêu cầu thu thất bại."));
    } finally {
      setHeldBusyId(null);
    }
  }

  async function onConfirmGoldDelivery() {
    if (!goldConfirmRow || pending) return;
    if (!goldConfirmRow.canConfirmGold || !goldConfirmRow.canActGold) return; // ECO0692_ANHNT - P26 - 28/12/2026
    if (goldConfirmRow.goldShortages.length > 0) return; // ECO0692_ANHNT - P26 - 28/12/2026
    const row = goldConfirmRow;
    setPending(true);
    try {
      const res = await confirmSaleGoldDelivery(row.saleId);
      if (!res.ok) {
        setAlert({
          tone: "error",
          title: "Không xác nhận trả vàng",
          reason: res.message,
        });
        return;
      }
      setGoldConfirmRow(null);
      setReviewing(false);
      await reloadAwaitingGold();
      const invoiceNo = res.data.invoiceNo || row.invoiceNo || "";
      // Như luồng bán thường: màn thành công → xem/in hóa đơn cuối
      if (invoiceNo) {
        setPaid({
          invoiceNo,
          saleNo: res.data.saleNo || row.saleNo,
          saleId: row.saleId,
          totalDong: row.totalDong,
          paidDong: row.paidDong,
          remainingDong: Math.max(0, row.totalDong - row.paidDong),
          paymentMethod: "CASH",
          transactionType: "SALE",
          fulfillmentStatus: "DELIVERED",
          depositWorkflowStatus: null,
        });
      } else {
        setAlert({
          tone: "success",
          title: res.data.alreadyConfirmed
            ? `Đã xác nhận trước: ${res.data.saleNo}`
            : `Đã xác nhận trả vàng · ${res.data.saleNo}`,
          reason: "Không tìm thấy mã HĐ để mở in — mở Hóa đơn từ menu.",
        });
      }
    } finally {
      setPending(false);
    }
  }

  async function onPrintFundSlip() {
    if (lines.length === 0 || pending) return;
    // Same payload as F9 complete — creates HD + YC; stock deferred until gold confirm.
    await onCheckout({ printFundSlip: true });
  }

  async function onReprintFundSlip() {
    if (!goldConfirmRow || pending) return;
    setPending(true);
    try {
      const printRes = await loadSaleFundRequestForPrint(goldConfirmRow.saleId);
      if (!printRes.ok) {
        setAlert({
          tone: "error",
          title: "Không in lại phiếu YC-THU",
          reason: formatActionError(printRes.message, "Không tải được phiếu yêu cầu thu."),
        });
        return;
      }
      setYcPrintRow(printRes.data);
    } finally {
      setPending(false);
    }
  }

  async function onCheckout(opts?: { printFundSlip?: boolean }) {
    if (goldConfirmRow) {
      await onConfirmGoldDelivery();
      return;
    }
    if (lines.length === 0 || pending) return;
    if (!customer || customer.isWalkIn) {
      setAlert({
        tone: "error",
        title: "Chưa chọn khách hàng",
        reason: "Vui lòng chọn khách hàng trước khi xác nhận hóa đơn.",
      });
      setReviewing(false);
      setPickingCustomer(true);
      return;
    }
    const priceOut = lines.some((line) =>
      isPricePerChiOutOfAllowedRange(
        transactionPricePerChiDong(
          line.referenceUnitPriceDong,
          line.priceAdjustmentPerChi,
          line.weightChi,
        ),
        line.referenceUnitPriceDong,
        line.weightChi,
      ),
    );
    if (priceOut) {
      setReviewing(false);
      setAlert({
        tone: "error",
        title: "Giá ngoài khoảng cho phép",
        reason: PRICE_OUT_OF_RANGE_CONFIRM,
      });
      return;
    }
    const error = paymentValidationError();
    if (error) {
      setAlert({
        tone: "error",
        title: "Không thể xác nhận thanh toán",
        reason: error,
      });
      return;
    }
    if (
      employeeFundEnabled &&
      !opts?.printFundSlip &&
      payMode !== "PARTIAL" &&
      !isPreorder
    ) {
      setAlert({
        tone: "error",
        title: "Cần in phiếu trước",
        reason: "Bấm «In phiếu» để tạo hóa đơn và yêu cầu thu. F9 trả vàng sau khi Quỹ tiền xác nhận.",
      });
      return;
    }
    setPending(true);
    if (!idempotencyKey.current) {
      idempotencyKey.current = crypto.randomUUID();
    }
    // Flag ON: provisional full amount + CASH so YC gets total; RPC resets sale → UNPAID until QT.
    const fundProvisional = Boolean(employeeFundEnabled && opts?.printFundSlip);
    const paidToSend = fundProvisional
      ? displayTotal
      : resolvePaidDong(payMode, paidDong, displayTotal);
    const dueToSend = paidToSend < displayTotal ? dueDate : null;
    const method = fundProvisional ? ("CASH" as const) : resolvePaymentMethod();
    const splits = fundProvisional
      ? [{ method: "CASH" as const, amount_dong: paidToSend }]
      : buildPaymentSplits(paidToSend);
    const chargePayload = charges
      .filter((row) => row.name.trim() && row.amountDong > 0)
      .map((row) => ({
        name: row.name.trim(),
        amount_dong: row.amountDong,
        reason: row.reason.trim(),
      }));
    const payload = {
      customerId: customer.id,
      customerName: customer.name,
      customerPhone: customer.phone,
      paymentMethod: method,
      paymentSplits: splits,
      note,
      idempotencyKey: idempotencyKey.current,
      paidDong: paidToSend,
      dueDate: dueToSend,
      charges: chargePayload,
      operatorStaffId: saleContext.isShared ? operatorStaffId : null,
      pickupDueAt:
        isPreorder || payMode !== "FULL" ? new Date(pickupDueAt).toISOString() : null,
      items: lines.map((line) => ({
        sku_id: line.skuId,
        quantity: line.quantity,
        price_adjustment_per_chi: line.priceAdjustmentPerChi,
        // Server tính thành tiền đá = đơn giá × số lượng. SKU cũ (tiền đá nhập tay) đi đường cũ.
        ...(line.stoneLegacyAmount
          ? { stone_price_dong: line.stonePriceDong }
          : { stone_quantity: line.stoneQuantity, stone_unit_price_dong: line.stoneUnitPriceDong }),
        labor_adjust_dong: line.laborAdjustDong,
      })),
      vouchers: vouchersEnabled ? toAppliedSaleVoucherInputs(voucherState.slots) : [],
    };
    try {
      const actionResult = activeHeldOrderId
        ? await completeHeldSale({ ...payload, heldOrderId: activeHeldOrderId })
        : await completeSale(payload);
      if (!actionResult.ok) {
        setAlert({
          tone: "error",
          title: "Không hoàn tất được giao dịch",
          reason: formatActionError(
            actionResult.message,
            "Máy chủ từ chối hoàn tất giao dịch. Kiểm tra tồn kho, khách hàng và số tiền rồi thử lại.",
          ),
          detail:
            "Đơn chưa hoàn tất. Hóa đơn chưa phát hành. Kho chưa trừ. Bạn có thể thử lại với cùng đơn này.",
        });
        if (FUND_SESSION_ERROR.test(String(actionResult.message ?? ""))) router.refresh(); // ECO0692_ANHNT - P26 - 28/12/2026
        return;
      }
      const result = actionResult.sale;
      const closedHoldId = activeHeldOrderId;
      const changedSkuIds = Array.from(new Set(lines.map((line) => line.skuId)));
      resetDraft();
      if (closedHoldId) {
        await reloadHeldList();
      }
      const depositWf = result.deposit_workflow_status;
      const saleId = result.sale_id;
      if (opts?.printFundSlip && saleId && employeeFundEnabled) {
        setReviewing(false);
        await reloadAwaitingGold();
        const printRes = await loadSaleFundRequestForPrint(saleId);
        if (printRes.ok) {
          setYcPrintRow(printRes.data); // xem trước rồi In — không auto print
          setAlert({
            tone: "success",
            title: `Đã phát hành ${result.invoice_no}`,
            reason: "Đơn vào «Đơn đã lưu» chờ Quỹ tiền. Kiểm tra phiếu YC-THU rồi In phiếu.",
          });
        } else {
          setAlert({
            tone: "error",
            title: `Đã phát hành ${result.invoice_no} — chưa mở được phiếu YC`,
            reason: formatActionError(
              printRes.message,
              "Không tải phiếu YC-THU để xem/in. Dùng «Tải lại» trên Đơn đã lưu rồi mở lại.",
            ),
          });
        }
      } else if (depositWf && saleId) {
        setDepositSaleId(saleId);
      } else {
        setPaid({
          invoiceNo: result.invoice_no,
          saleNo: result.sale_no,
          saleId,
          totalDong: Number(result.total_dong),
          paidDong: Number(result.paid_dong),
          remainingDong: Number(result.remaining_dong),
          paymentMethod: method,
          transactionType: result.transaction_type,
          fulfillmentStatus: result.fulfillment_status,
          depositWorkflowStatus: depositWf ?? null,
        });
      }
      idempotencyKey.current = null;
      void refreshPosStock(changedSkuIds).then((stockResult) => {
        if (!stockResult.ok) return;
        const map = stockResult.data;
        setCatalog((current) => current.map((item) => applyStoreStockMap(item, map)));
      });
    } catch (err) {
      setAlert({
        tone: "error",
        title: "Không hoàn tất được giao dịch",
        reason: formatActionError(
          err,
          "Máy chủ từ chối hoàn tất giao dịch. Kiểm tra tồn kho, khách hàng và số tiền rồi thử lại.",
        ),
        detail:
          "Đơn chưa hoàn tất. Hóa đơn chưa phát hành. Kho chưa trừ. Bạn có thể thử lại với cùng đơn này.",
      });
      if (FUND_SESSION_ERROR.test(err instanceof Error ? err.message : String(err))) router.refresh(); // ECO0692_ANHNT - P26 - 28/12/2026
    } finally {
      setPending(false);
    }
  }

  async function onManualStockRefresh() {
    setStockRefreshing(true);
    try {
      const stockResult = await refreshPosStock();
      if (!stockResult.ok) {
        setAlert({
          tone: "error",
          title: "Không làm mới được tồn kho",
          reason: formatActionError(
            stockResult.message,
            "Không tải được số lượng tồn hiện tại.",
          ),
        });
        return;
      }
      const map = stockResult.data;
      setCatalog((current) => current.map((item) => applyStoreStockMap(item, map)));
    } catch (err) {
      // START - Cursor - stale-server-action - 23/12/2026
      if (isStaleServerActionError(err) && !hasCartItemsRef.current) {
        const reloadKey = "tlkv:stale-action-reload-at";
        const lastReload = Number(window.sessionStorage.getItem(reloadKey) || "0");
        if (Date.now() - lastReload > 30_000) {
          window.sessionStorage.setItem(reloadKey, String(Date.now()));
          window.location.reload();
          return;
        }
      }
      // END - Cursor - stale-server-action - 23/12/2026
      setAlert({
        tone: "error",
        title: "Không làm mới được tồn kho",
        reason: formatActionError(err, "Không tải được số lượng tồn hiện tại."),
      });
    } finally {
      setStockRefreshing(false);
    }
  }

  return (
    <div className="-mx-6 -my-5 flex min-h-[calc(100dvh-8rem)] flex-col bg-[var(--tlkv-bg)]">
      <div className="flex flex-1 min-h-0 flex-col gap-4 overflow-y-auto px-6 py-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="text-[18px] font-semibold">Bán hàng</h1>
            {/* P14 Q9: tab Đổi luôn hiện (Flag OFF = AS-IS settle) */}
            <div className="inline-flex rounded-lg border border-[var(--tlkv-line)] bg-white p-0.5">
              <button
                type="button"
                onClick={() => setMainTab("sell")}
                className={`h-8 rounded-md px-3 text-[12px] font-semibold ${
                  mainTab === "sell"
                    ? "bg-[var(--tlkv-red)] text-white"
                    : "text-[var(--tlkv-text)] hover:bg-[var(--tlkv-bg)]"
                }`}
              >
                Bán hàng
              </button>
              <button
                type="button"
                onClick={() => setMainTab("exchange")}
                aria-label="Bán đổi kiêm nhập kho"
                className={`h-8 rounded-md px-3 text-[12px] font-semibold ${
                  mainTab === "exchange"
                    ? "bg-[var(--tlkv-red)] text-white"
                    : "text-[var(--tlkv-text)] hover:bg-[var(--tlkv-bg)]"
                }`}
              >
                Bán đổi
              </button>
            </div>
          </div>
        </div>

        {mainTab === "exchange" ? (
          <ExchangeWorkspace
            title="Bán đổi"
            ariaLabel="Bán đổi kiêm nhập kho"
            catalog={catalog
              .filter((row) => !row.isMarketGold && !row.marketGroupClass)
              .map((row) => ({
                skuId: row.skuId,
                sku: row.sku,
                name: row.name,
                msp: row.msp,
                quantity: row.quantity,
                weightChi: row.weightChi,
                measuredWeightChi: row.measuredWeightChi, // Cursor - silver-chi-by-weight - 18/12/2026
                unitPriceDong: row.unitPriceDong,
                imageUrl: row.imageUrl,
                browseGroup: row.browseGroup || row.category || "Khác",
                category: row.category || "",
                brandName: row.brandName,
                productTypeId: row.productTypeId ?? null,
                metalClass: row.metalClass ?? null,
                referenceSellDongPerChi: row.referenceSellDongPerChi ?? 0,
                suggestedBuyDongPerChi: row.suggestedBuyDongPerChi ?? 0,
                suggestedBuyDongPerPiece: row.suggestedBuyDongPerPiece ?? row.lastCostDong ?? 0,
                priceRowId: null,
                goldTypeHint: row.goldType ?? null,
                goldAgeHint: isSilverDisplayMetal({ metalClass: row.metalClass }) ? null : (row.goldAge ?? null), // Cursor - silver-no-hl - 18/12/2026
                allowDirectBuy: true,
              }))}
            catalogLoading={catalogLoading}
            catalogLoadError={catalogLoadError}
            productTypes={productTypes}
            customer={customer}
            onOpenCustomer={() => setPickingCustomer(true)}
            onRequestHydrateSkuIds={(skuIds) => {
              void fetchPosCatalogBySkuIds(skuIds).then((result) => { // ECO0692_ANHNT - P28 - 28/12/2026
                if (!result.ok || result.data.length === 0) return;
                setCatalog((current) => upsertCatalogBySkuId(current, result.data));
              });
            }}
            onSuccess={(result) => {
              setAlert({
                tone: "success",
                title: `Đổi hàng ${result.exchangeNo}`,
                reason: `Mua ${result.buyNo} · Đơn hàng ${result.invoiceNo} · NET ${formatDong(result.netDong)}${
                  result.ycCode ? ` · YC ${result.ycCode}` : ""
                }`,
              });
            }}
          />
        ) : null}

        {mainTab === "sell" ? (
          <>
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative min-w-[240px] flex-1">
            <MagnifyingGlass
              size={16}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--tlkv-muted)]"
            />
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPageIndex(0);
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                void tryAddFromLabelCode(query);
              }}
              placeholder="Tìm MSP / barcode / mã hàng rồi Enter — hoặc quét tem"
              className={`${CATALOG_FILTER_INPUT} pr-14`}
            />
            <kbd className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 rounded bg-[var(--tlkv-bg)] px-1.5 text-[10px] font-semibold text-[var(--tlkv-muted)]">
              F2
            </kbd>
          </label>
          <label className={CATALOG_FILTER_SHELL}>
            <span className={CATALOG_FILTER_LABEL}>Loại vàng/bạc</span>
            <select
              value={metalClass}
              onChange={(event) => {
                setMetalClass(event.target.value);
                setPageIndex(0);
                void ensureFullCatalog();
              }}
              className={CATALOG_FILTER_SELECT}
            >
              <option value="all">Tất cả loại</option>
              {METAL_CLASS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
              <option value="none">Chưa phân loại</option>
            </select>
          </label>
          <label className={CATALOG_FILTER_SHELL}>
            <span className={CATALOG_FILTER_LABEL}>Thương hiệu</span>
            <select
              value={brandId}
              onChange={(event) => {
                setBrandId(event.target.value);
                setCategoryName("all");
                setProductTypeId("all");
                setGroup("Tất cả");
                setPageIndex(0);
                void ensureFullCatalog();
              }}
              className={CATALOG_FILTER_SELECT}
            >
              <option value="all">Tất cả thương hiệu</option>
              {brands.map((brand) => (
                <option key={brand.id} value={brand.id}>
                  {brand.name}
                </option>
              ))}
              <option value="none">Không thương hiệu</option>
            </select>
          </label>
          <label className={CATALOG_FILTER_SHELL}>
            <span className={CATALOG_FILTER_LABEL}>Danh mục</span>
            <select
              value={categoryName}
              onChange={(event) => {
                setCategoryName(event.target.value);
                setPageIndex(0);
                void ensureFullCatalog();
              }}
              className={CATALOG_FILTER_SELECT}
            >
              <option value="all">Tất cả danh mục</option>
              {categoryOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className={CATALOG_FILTER_SHELL}>
            <span className={CATALOG_FILTER_LABEL}>Loại sản phẩm</span>
            <select
              value={productTypeId}
              onChange={(event) => {
                setProductTypeId(event.target.value);
                setPageIndex(0);
                void ensureFullCatalog();
              }}
              className={CATALOG_FILTER_SELECT}
            >
              <option value="all">Tất cả loại</option>
              {productTypeOptions.types.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name}
                </option>
              ))}
              {productTypeOptions.hasNone ? <option value="none">Chưa phân loại</option> : null}
            </select>
          </label>
          <button
            type="button"
            onClick={() => searchRef.current?.focus()}
            className={CATALOG_FILTER_BUTTON}
          >
            <Barcode size={16} />
            Quét mã vạch
          </button>
          <button
            type="button"
            disabled={stockRefreshing}
            onClick={() => void onManualStockRefresh()}
            className={`${CATALOG_FILTER_BUTTON} disabled:opacity-60`}
          >
            <ArrowsClockwise size={16} className={stockRefreshing ? "animate-spin" : undefined} />
            {stockRefreshing ? "Đang cập nhật tồn..." : "Làm mới tồn kho"}
          </button>
        </div>

        <div
          className={`grid min-h-0 flex-1 grid-cols-1 items-start gap-4 ${browseOnly ? "" : "xl:grid-cols-[minmax(0,1fr)_420px]"}`}
        >
          <section className="flex min-h-0 w-full min-w-0 flex-col rounded-[12px] bg-white p-4 shadow-[var(--tlkv-shadow)]">
            <div className="flex gap-2 overflow-x-auto pb-1">
              {groups.map((item) => {
                const active = item === group;
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => {
                      setGroup(item);
                      setPageIndex(0);
                      if (item !== "Tất cả") void ensureFullCatalog();
                    }}
                    className={`h-9 shrink-0 rounded-full border px-3 text-[13px] font-semibold ${
                      active
                        ? "border-[var(--tlkv-red)] bg-[var(--tlkv-red)] text-white"
                        : "border-[var(--tlkv-line)] bg-white text-[var(--tlkv-text)] shadow-[var(--tlkv-shadow)] hover:bg-[var(--tlkv-red-soft)]"
                    }`}
                  >
                    {item}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 grid min-h-0 auto-rows-max grid-cols-2 content-start items-start gap-3 overflow-y-auto md:grid-cols-3 xl:grid-cols-4">
              {catalogLoading && catalog.length === 0 ? (
                <div
                  className="contents"
                  aria-busy="true"
                  aria-label="Đang tải danh mục"
                >
                  {Array.from({ length: PAGE_SIZE }, (_, i) => (
                    <div
                      key={`pos-skel-${i}`}
                      className="h-[168px] animate-pulse rounded-[12px] bg-[var(--tlkv-bg)]"
                      aria-hidden
                    />
                  ))}
                </div>
              ) : catalogLoadError && catalog.length === 0 ? (
                <p className="col-span-full py-10 text-center text-[13px] text-[var(--tlkv-red)]">
                  {catalogLoadError}
                </p>
              ) : pageItems.length === 0 ? (
                // START - Cursor - P10-04 - 04/12/2026
                <p className="col-span-full py-10 text-center text-[13px] text-[var(--tlkv-muted)]">
                  {catalog.length === 0 && !query.trim()
                    ? "Tài khoản chưa được Admin cấp vàng để bán"
                    : "Không có sản phẩm khớp tìm kiếm."}
                </p>
                // END - Cursor - P10-04 - 04/12/2026
              ) : (
                pageItems.map((item) => (
                  <CatalogCard key={item.skuId} item={item} onAdd={onGridAdd} />
                ))
              )}
            </div>

            <div className="mt-3 flex items-center justify-between text-[12px] text-[var(--tlkv-muted)]">
              <p>
                {filtered.length === 0 ? 0 : pageIndex * PAGE_SIZE + 1} -{" "}
                {Math.min((pageIndex + 1) * PAGE_SIZE, filtered.length)} / {filtered.length} SP
              </p>
              <div className="flex gap-1">
                <button
                  type="button"
                  disabled={pageIndex === 0}
                  onClick={() => setPageIndex((value) => Math.max(0, value - 1))}
                  className="h-8 rounded-lg border border-[var(--tlkv-line)] px-2 disabled:opacity-40"
                >
                  Trước
                </button>
                <button
                  type="button"
                  disabled={pageIndex + 1 >= pageCount && !catalogPartial}
                  onClick={() => {
                    if (pageIndex + 1 >= pageCount && catalogPartial) {
                      void ensureFullCatalog().then(() =>
                        setPageIndex((value) => value + 1),
                      );
                      return;
                    }
                    setPageIndex((value) => value + 1);
                  }}
                  className="h-8 rounded-lg border border-[var(--tlkv-line)] px-2 disabled:opacity-40"
                >
                  Sau
                </button>
              </div>
            </div>

            <div className="mt-3 border-t border-[var(--tlkv-line)] pt-3">
              <p className="text-[12px] font-semibold">Sản phẩm vừa chọn</p>
              <div className="mt-2 flex gap-2 overflow-x-auto">
                {recentItems.length === 0 ? (
                  <p className="text-[12px] text-[var(--tlkv-muted)]">Chưa chọn món nào.</p>
                ) : (
                  recentItems.map((item) => (
                    <div key={item.skuId} className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg">
                      <ProductThumb name={item.name} imageUrl={item.imageUrl} size={56} />
                      <button
                        type="button"
                        aria-label={`Bỏ ${item.name}`}
                        onClick={() => removeLine(item.skuId)}
                        className="absolute top-0.5 right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-black/55 text-white"
                      >
                        <X size={10} />
                      </button>
                    </div>
                  ))
                )}
                <button
                  type="button"
                  onClick={() => searchRef.current?.focus()}
                  className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-lg border border-dashed border-[var(--tlkv-line)] text-[10px] text-[var(--tlkv-muted)]"
                >
                  <Plus size={14} />
                  Chọn thêm
                </button>
              </div>
            </div>
          </section>

          {!browseOnly ? (
          <PosCartPanel
            customer={customer}
            lines={lines}
            merchandiseTotal={merchandiseTotal}
            charges={charges}
            displayTotal={displayTotal}
            note={note}
            useCash={useCash}
            useTransfer={useTransfer}
            cashDong={cashDong}
            transferDong={transferDong}
            transferAccountKind={transferAccountKind}
            transferAccountNote={transferAccountNote}
            payMode={payMode}
            paidDong={paidDong}
            dueDate={dueDate}
            pending={pending}
            isPreorder={isPreorder}
            isShared={saleContext.isShared}
            operators={saleContext.operators}
            operatorStaffId={operatorStaffId}
            pickupDueAt={pickupDueAt}
            onOpenCustomer={() => setPickingCustomer(true)}
            onClear={clearOrder}
            onNoteChange={setNote}
            onUseCashChange={(value) => {
              setUseCash(value);
              if (!value && !useTransfer) setUseTransfer(true);
            }}
            onUseTransferChange={(value) => {
              setUseTransfer(value);
              if (!value && !useCash) setUseCash(true);
              if (!value) {
                setTransferAccountKind("");
                setTransferAccountNote("");
              }
            }}
            onTransferAccountKindChange={setTransferAccountKind}
            onTransferAccountNoteChange={setTransferAccountNote}
            onCashDongChange={(value) => {
              const capped = Math.max(0, Math.min(value, effectivePaidDong));
              setCashDong(capped);
              if (useTransfer) setTransferDong(Math.max(0, effectivePaidDong - capped));
            }}
            onTransferDongChange={(value) => {
              const capped = Math.max(0, Math.min(value, effectivePaidDong));
              setTransferDong(capped);
              if (useCash) setCashDong(Math.max(0, effectivePaidDong - capped));
            }}
            onPayModeChange={setPayMode}
            onPaidDongChange={setPaidDong}
            onDueDateChange={setDueDate}
            onQty={setQty}
            onAdj={setAdj}
            onStoneQuantity={setStoneQuantity}
            onStoneUnitPrice={setStoneUnitPrice}
            onLaborAdj={setLaborAdj}
            onRemove={removeLine}
            onChargesChange={setCharges}
            onOperatorChange={setOperatorStaffId}
            onPickupDueAtChange={setPickupDueAt}
            onCheckout={openReview}
            onCancel={clearOrder}
            onAddMore={() => searchRef.current?.focus()}
            onSave={() => void onSaveHold()}
            saving={savingHold}
            heldHoldNo={activeHoldNo}
            employeeFundEnabled={employeeFundEnabled}
            voucherDiscountDong={voucherDiscountDong}
            voucherSlot={
              vouchersEnabled ? (
                <PosVoucherPanel
                  activeVouchers={activeVouchers}
                  loading={vouchersLoading}
                  loadError={vouchersError}
                  onReload={() => void loadVouchers()}
                  cartLines={voucherCartLines}
                  selections={voucherSelections}
                  slots={voucherState.slots}
                  onChange={setVoucherSelections}
                />
              ) : null
            }
          />
          ) : null}
        </div>

        <PosHeldOrdersTable
          items={heldList}
          awaitingGold={employeeFundEnabled ? awaitingGold : []}
          visibleToAll={heldVisibleToAll}
          seesAll={heldSeesAll}
          activeHoldId={activeHeldOrderId}
          loading={heldLoading}
          busyId={heldBusyId}
          refreshing={heldLoading && employeeFundEnabled}
          onResume={requestResumeHold}
          onCancel={(id) => setCancelHoldId(id)}
          canRejectAwaitingYc={canRejectAwaitingYc}
          onRejectAwaitingGold={(row) => {
            setRejectAwaitingRow(row);
            setRejectAwaitingReason("");
            setRejectAwaitingError(null);
          }}
          onOpenAwaitingGold={(row) => {
            void (async () => {
              const res = await refreshSalesAwaitingGold();
              if (res.ok) {
                setAwaitingGold(res.data.items);
                const fresh =
                  res.data.items.find((item) => item.saleId === row.saleId) ?? row;
                setGoldConfirmRow(fresh);
              } else {
                setGoldConfirmRow(row);
              }
              setReviewing(true);
            })();
          }}
          onRefreshStatus={
            employeeFundEnabled ? () => void onRefreshHeldAndFundStatus() : undefined
          }
        />
          </>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2 border-t border-[var(--tlkv-line)] bg-white px-6 py-2 text-[12px] text-[var(--tlkv-muted)]">
        <Shortcut keys="F2" label="Tìm sản phẩm" />
        <Shortcut keys="F3" label="Khách hàng" />
        <Shortcut keys="Del" label="Xóa dòng" />
        <Shortcut keys="F8" label="Hủy đơn" />
        <Shortcut keys="F9" label="Thanh toán" />
      </div>

      {pickerClass ? (
        <MarketGoldPickerModal
          marketClass={pickerClass}
          items={pickerItems}
          inCartQty={(skuId) => cart[skuId]?.quantity ?? 0}
          onPick={(item) => {
            addItem(item);
            setPickerClass(null);
          }}
          onClose={() => setPickerClass(null)}
        />
      ) : null}

      {pickingCustomer ? (
        <CustomerSelectModal
          onClose={() => {
            setPickingCustomer(false);
            if (returnToReview.current) {
              returnToReview.current = false;
              setReviewing(true);
            }
          }}
          onSelect={(selected) => {
            setCustomer(selected);
            setPickingCustomer(false);
            if (returnToReview.current) {
              returnToReview.current = false;
              setReviewing(true);
            }
          }}
        />
      ) : null}


      {reviewing && (customer || goldConfirmRow) ? (
        <PosCheckoutDialog
          customer={
            customer ??
            ({
              id: "awaiting-gold",
              customerNo: "",
              name: goldConfirmRow?.customerName || "Khách",
              phone: "",
              address: "",
              isWalkIn: false,
            } as CustomerRecord)
          }
          lines={goldConfirmRow ? [] : lines}
          charges={goldConfirmRow ? [] : charges}
          displayTotal={goldConfirmRow ? goldConfirmRow.totalDong : displayTotal}
          paymentMethod={paymentMethod}
          note={note}
          paidDong={goldConfirmRow ? goldConfirmRow.paidDong : effectivePaidDong}
          remainingDong={
            goldConfirmRow
              ? Math.max(0, goldConfirmRow.totalDong - goldConfirmRow.paidDong)
              : remainingDong
          }
          dueDate={payMode === "FULL" ? null : dueDate}
          pending={pending}
          isPreorder={isPreorder}
          isDeposit={payMode === "PARTIAL"}
          operatorName={operatorName}
          pickupDueAt={isPreorder || payMode !== "FULL" ? pickupDueAt : null}
          employeeFundEnabled={employeeFundEnabled}
          goldConfirmMode={Boolean(goldConfirmRow)}
          fundAwaitingLabel={
            goldConfirmRow && !goldConfirmRow.canConfirmGold
              ? "Đang chờ Quỹ tiền xác nhận YC-THU. F9 vẫn khóa."
              // START - ECO0692_ANHNT - P26 - 28/12/2026
              : goldConfirmRow && goldConfirmRow.goldShortages.length > 0
                ? formatGoldShortageAlert(goldConfirmRow.goldShortages)
                : goldConfirmRow && !goldConfirmRow.canActGold
                  ? "Chờ Quỹ vàng xác nhận trả vàng."
                  : null
              // END - ECO0692_ANHNT - P26 - 28/12/2026
          }
          invoiceNo={goldConfirmRow?.invoiceNo ?? null}
          appliedVouchers={
            goldConfirmRow
              ? []
              : Object.values(voucherState.slots)
                  .filter((slot) => slot.actualDiscountDong > 0)
                  .map((slot) => ({
                    code: slot.voucher.code,
                    name: slot.voucher.name,
                    amountDong: slot.actualDiscountDong,
                  }))
          }
          onClose={() => {
            setReviewing(false);
            setGoldConfirmRow(null);
          }}
          onConfirm={() => void onCheckout()}
          onPrintFundSlip={() => void onPrintFundSlip()}
          canReprintFundSlip={Boolean(
            goldConfirmRow && !goldConfirmRow.canConfirmGold && goldConfirmRow.pendingYcCount > 0,
          )}
          onReprintFundSlip={() => void onReprintFundSlip()}
          canCancelFundRequest={Boolean(
            canRejectAwaitingYc &&
              goldConfirmRow &&
              !goldConfirmRow.canConfirmGold &&
              goldConfirmRow.pendingYcCount > 0,
          )}
          onCancelFundRequest={() => {
            if (!goldConfirmRow) return;
            setReviewing(false);
            setRejectAwaitingRow(goldConfirmRow);
            setRejectAwaitingReason("");
            setRejectAwaitingError(null);
          }}
          onChangeCustomer={() => {
            returnToReview.current = true;
            setReviewing(false);
            setPickingCustomer(true);
          }}
        />
      ) : null}

      {ycPrintRow ? (
        <YcPrintPreviewOverlay request={ycPrintRow} onClose={() => setYcPrintRow(null)} />
      ) : null}

      {depositSaleId ? (
        <DepositPosPanel
          saleId={depositSaleId}
          invoiceNo=""
          onDone={() => setDepositSaleId(null)}
        />
      ) : null}

      {paid ? (
        <PosPaymentSuccess
          invoiceNo={paid.invoiceNo}
          saleNo={paid.saleNo}
          totalDong={paid.totalDong}
          paidDong={paid.paidDong}
          remainingDong={paid.remainingDong}
          paymentMethod={paid.paymentMethod}
          transactionType={paid.transactionType}
          fulfillmentStatus={paid.fulfillmentStatus}
          onStay={() => setPaid(null)}
          onViewInvoice={() => {
            const no = paid.invoiceNo;
            setPaid(null);
            router.push(invoiceDetailPath(no));
          }}
        />
      ) : null}

      {confirmZeroPay ? (
        <Modal
          title="Xác nhận thanh toán 0 đ"
          onClose={() => setConfirmZeroPay(false)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setConfirmZeroPay(false)}
                className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium"
              >
                Không
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmZeroPay(false);
                  setReviewing(true);
                }}
                className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white"
              >
                Có, tiếp tục
              </button>
            </>
          }
        >
          <p className="text-[13.5px] leading-relaxed">
            Khách hàng chưa thanh toán tiền. Bạn có chắc chắn muốn tiếp tục không?
          </p>
        </Modal>
      ) : null}

      {rejectAwaitingRow ? (
        <Modal
          title={`Hủy yêu cầu thu · ${rejectAwaitingRow.invoiceNo || rejectAwaitingRow.saleNo}`}
          onClose={() => {
            setRejectAwaitingRow(null);
            setRejectAwaitingReason("");
            setRejectAwaitingError(null);
          }}
          footer={
            <>
              <button
                type="button"
                onClick={() => {
                  setRejectAwaitingRow(null);
                  setRejectAwaitingReason("");
                  setRejectAwaitingError(null);
                }}
                className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={heldBusyId === rejectAwaitingRow.saleId}
                onClick={() => void confirmRejectAwaitingGold()}
                className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white disabled:opacity-40"
              >
                Hủy yêu cầu
              </button>
            </>
          }
        >
          <label className="block text-[12px] font-medium text-[var(--tlkv-muted)]">
            Lý do hủy
          </label>
          <textarea
            value={rejectAwaitingReason}
            onChange={(e) => setRejectAwaitingReason(e.target.value)}
            rows={3}
            className="mt-1 w-full rounded-lg border border-[var(--tlkv-line)] px-3 py-2 text-[13px]"
            autoFocus
          />
          {rejectAwaitingError ? (
            <p className="mt-2 text-[12px] text-[var(--tlkv-red)]">{rejectAwaitingError}</p>
          ) : null}
        </Modal>
      ) : null}

      {replaceHoldId || cancelHoldId ? (
        <ResultAlert
          alert={{
            tone: "error",
            title: replaceHoldId ? "Thay giỏ hiện tại?" : "Hủy đơn đã lưu?",
            reason: replaceHoldId
              ? "Giỏ đang có sản phẩm. Mở đơn đã lưu sẽ thay toàn bộ giỏ, không gộp."
              : "Đơn lưu sẽ đóng. Kho không đổi. Nếu đơn này đang mở trên giỏ, giỏ cũng sẽ xóa.",
          }}
          onClose={() => {
            setReplaceHoldId(null);
            setCancelHoldId(null);
          }}
        >
          <button
            type="button"
            onClick={() => {
              setReplaceHoldId(null);
              setCancelHoldId(null);
            }}
            className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium"
          >
            Không
          </button>
          <button
            type="button"
            onClick={() => {
              if (replaceHoldId) void applyHeldOrder(replaceHoldId);
              else if (cancelHoldId) void confirmCancelHold(cancelHoldId);
            }}
            className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white"
          >
            {replaceHoldId ? "Mở đơn" : "Hủy đơn lưu"}
          </button>
        </ResultAlert>
      ) : null}

      {alert ? (
        <ResultAlert
          alert={alert}
          onClose={() => setAlert(null)}
        >
          {alert.tone === "error" && reviewing ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setAlert(null);
                  setReviewing(false);
                }}
                className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium"
              >
                Quay lại đơn hàng
              </button>
              <button
                type="button"
                onClick={() => {
                  setAlert(null);
                  void onCheckout();
                }}
                className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white"
              >
                Thử lại
              </button>
            </>
          ) : alert.tone === "error" && /Tải lại trang/.test(alert.reason ?? "") ? (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white"
            >
              Tải lại trang
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setAlert(null)}
              className={`h-10 rounded-lg px-4 text-[13px] font-semibold text-white ${
                alert.tone === "success" ? "bg-[var(--tlkv-green)]" : "bg-[var(--tlkv-red)]"
              }`}
            >
              Đã hiểu
            </button>
          )}
        </ResultAlert>
      ) : null}
    </div>
  );
}

function Shortcut({ keys, label }: { keys: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <kbd className="rounded bg-[var(--tlkv-bg)] px-1.5 py-0.5 font-semibold text-[var(--tlkv-text)]">
        {keys}
      </kbd>
      {label}
    </span>
  );
}
