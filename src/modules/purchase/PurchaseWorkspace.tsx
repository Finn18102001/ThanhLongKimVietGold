"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ClockCounterClockwise, Printer, Warning } from "@phosphor-icons/react";
import { CustomerSelectModal } from "@/modules/customer/components/CustomerSelectModal";
import type {
  MarketGoldClass,
  MarketGoldClassPrices,
  PosProductTypeOption,
} from "@/modules/pos/types";
import { formatPhoneDisplay } from "@/modules/customer/labels";
import { CustomerTierBadges } from "@/modules/customer/components/CustomerTierBadges"; // Cursor - p19-customer-tier - 22/12/2026
import type { CustomerRecord } from "@/modules/customer/types";
import { formatViDate, formatViDateTime } from "@/shared/lib/datetime";
import { normalizeBoardPurityHint, parseOptionalGoldAgeInput } from "@/shared/lib/gold-age";
import { subscribeBarcodeWedge } from "@/shared/lib/barcode-wedge";
import { formatDong } from "@/shared/lib/money";
import { PERSONAL_TRANSFER_NOTES } from "@/shared/lib/transfer-personal-accounts";
import { formatActionError, type ActionResult } from "@/shared/lib/action-result";
import { createEffectAbort, isAbortError } from "@/shared/lib/cancellable"; // ECO0692_ANHNT - P28 - 28/12/2026
import { resolveUniqueSkuIdByLabelCode } from "@/modules/label-print/msp-search";
import { ROUTES } from "@/shared/navigation/routes";
import { useFundOpeningGate } from "@/app/(admin)/_fund-session/FundOpeningProvider";
import { DongInput } from "@/shared/ui/DongInput";
import { Modal } from "@/shared/ui/Modal";
import { ResultAlert, type ResultAlertModel } from "@/shared/ui/ResultAlert";
import { YcPrintPreviewOverlay } from "@/modules/fund-cash/YcPrintPreviewOverlay";
import type { CashRequestRow } from "@/modules/fund-cash/types";
import {
  cancelBuyAwaitingPayment,
  checkBuybackInvoice,
  checkBuyFundRequestStatus,
  collectBuyPayment,
  completeBuy,
  completeBuyMelt,
  confirmBuyInvoiceAndComplete,
  confirmBuyMelt,
  getBuy,
  getCustomerDebtSummary,
  issueBuyFundRequest,
  issueMeltCommitment,
  loadBuyFundRequestForPrint,
  loadBuyFundRequestForPrintByBuy,
  refreshBuysAwaitingFund,
  setBuyMeltWeights,
  setBuyStone,
  skipBuyMelt,
  startBuyMelting,
  uploadBuyFile,
} from "./actions";
import { upsertCatalogBySkuId } from "@/modules/pos/progressive-catalog";
import { peekPurchaseCatalogCache, setPurchaseCatalogCache } from "./catalog-client-cache";
// START - ECO0692_ANHNT - P28 - 28/12/2026
import {
  fetchPurchaseCatalog,
  fetchPurchaseCatalogBySkuIds,
  fetchPurchaseCatalogFirstPage,
} from "./catalog-fetch";
// END - ECO0692_ANHNT - P28 - 28/12/2026
import { BuyAttachmentsPanel } from "./components/BuyAttachmentsPanel";
import { BuyLabelPrintButton } from "./components/BuyLabelPrintButton";
import { BuyWorkflowPanel } from "./components/BuyWorkflowPanel";
import { ExchangeWorkspace } from "./components/ExchangeWorkspace";
import { Form02Document } from "./components/Form02Document";
import { JewelryBuyModal } from "./components/JewelryBuyModal";
import { MarketGoldModal } from "./components/MarketGoldModal";
import { MeltCommitmentDocument } from "./components/MeltCommitmentDocument";
import { PurchaseCartPanel } from "./components/PurchaseCartPanel";
import { PurchaseCatalogPanel } from "./components/PurchaseCatalogPanel";
import { PurchasePendingFundTable } from "./components/PurchasePendingFundTable";
import { RecentBuysModal } from "./components/RecentBuysModal";
import { PurchaseVoucherDocument } from "./components/PurchaseVoucherDocument";
import { printPurchaseDocument } from "./print";
import { assertBuyMaySkipMelt, buyLinesMayOfferSkipMelt } from "./skip-melt-eligibility";
import {
  defaultDueDateIso,
  parseDongInput,
  purchaseInputClass,
  resolvePaidDong,
} from "./components/purchaseFormUtils";
import {
  formatChi,
  formatStoneDetail,
  paymentMethodLabel,
  receiveAccountKindLabel,
  paymentStatusBadgeClass,
  paymentStatusLabel,
} from "./labels";
import {
  PRICE_OUT_OF_RANGE_CONFIRM,
  lineHasPriceException,
  buyItemHasStone,
  buyLineHasStone,
  lineStonePieceDong,
  buyLineDisplayDong,
  lineTotalDong,
  toBuyItemPayload,
  buyLinesMissingMetalClass,
  type BuyAttachmentDocKind,
  type BuyAwaitingFundList,
  type BuyAwaitingFundRow,
  type BuyDetail,
  type BuyLine,
  type BuyPayMode,
  type CatalogBuyLine,
  type JewelryBuyLine,
  type BuyChargeDraft,
  type DebtSummary,
  type MarketBuyLine,
  type BuyStoneItemPayload,
  type MarketGoldRef,
  type MeltWeightItemPayload,
  type PaymentMethod,
  type PurchaseCatalogItem,
  buyChargesTotalDong,
} from "./types";
import {
  canPrintBuyInvoiceFromFlow,
  canPrintCommitmentFromFlow,
  isBuyInMeltWorkflow,
} from "./workflowLabels";
import { buyLinesFromInvoice } from "./buyback-fill";
import type { JewelryBuyCardPrices, JewelryBuyClass } from "./jewelry-buy-price";

type PrintDocKind = "commitment" | "form02" | "invoice";

const EMPTY_AWAITING_FUND: BuyAwaitingFundList = {
  items: [],
  total: 0,
  seesAll: false,
};

export function PurchaseWorkspace({
  browseOnly = false,
  catalog: initialCatalog,
  catalogDeferred = false,
  marketRefs,
  marketPrices = {},
  jewelryPrices = {},
  productTypes = [],
  employeeFundEnabled = false,
  initialAwaitingFund = EMPTY_AWAITING_FUND,
}: {
  catalog: PurchaseCatalogItem[];
  /** When true, RSC skipped full catalog; client loads via loadPurchaseCatalogAction (+ cache). */
  catalogDeferred?: boolean;
  marketRefs: MarketGoldRef[];
  marketPrices?: MarketGoldClassPrices;
  jewelryPrices?: JewelryBuyCardPrices;
  productTypes?: PosProductTypeOption[];
  employeeFundEnabled?: boolean;
  initialAwaitingFund?: BuyAwaitingFundList;
  browseOnly?: boolean;
}) {
  const { ensureSessionOpen } = useFundOpeningGate();
  const idempotencyKey = useRef<string | null>(null);
  const collectKey = useRef<string | null>(null);
  const bootCatalog = catalogDeferred
    ? (peekPurchaseCatalogCache() ?? initialCatalog)
    : initialCatalog;
  const [catalog, setCatalog] = useState(bootCatalog);
  const [catalogLoading, setCatalogLoading] = useState(
    () => catalogDeferred && bootCatalog.length === 0,
  );
  const [catalogLoadError, setCatalogLoadError] = useState<string | null>(null);

  const [lines, setLines] = useState<BuyLine[]>([]);
  const [charges, setCharges] = useState<BuyChargeDraft[]>([]);
  const [customer, setCustomer] = useState<CustomerRecord | null>(null);
  const [debt, setDebt] = useState<DebtSummary | null>(null);
  const [pickingCustomer, setPickingCustomer] = useState(false);
  const [showMarket, setShowMarket] = useState(false);
  const [marketClass, setMarketClass] = useState<MarketGoldClass | null>(null);
  const [showJewelry, setShowJewelry] = useState(false);
  const [jewelryClass, setJewelryClass] = useState<JewelryBuyClass | null>(null);
  const [buybackInvoiceNo, setBuybackInvoiceNo] = useState("");
  const [buybackChecking, setBuybackChecking] = useState(false);
  const [buybackMessage, setBuybackMessage] = useState<string | null>(null);
  const [buybackOk, setBuybackOk] = useState(false);
  const [buybackBaseDong, setBuybackBaseDong] = useState<number | null>(null);
  const [buybackIssuedAt, setBuybackIssuedAt] = useState<string | null>(null);
  const [buybackVouchers, setBuybackVouchers] = useState<
    Array<{ id: string; code: string; name: string; discountValue: number; buybackAmountDong: number }>
  >([]);
  const [buybackVoucherId, setBuybackVoucherId] = useState("");
  const [showRecent, setShowRecent] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CASH");
  const [payMode, setPayMode] = useState<BuyPayMode>("FULL");
  const [paidDong, setPaidDong] = useState(0);
  const [dueDate, setDueDate] = useState(defaultDueDateIso);
  const [note, setNote] = useState("");
  const [bankAccount, setBankAccount] = useState("");
  const [bankAccountHolder, setBankAccountHolder] = useState("");
  const [receiveAccountKind, setReceiveAccountKind] = useState<"" | "COMPANY" | "PERSONAL">("");
  const [receiveAccountNote, setReceiveAccountNote] = useState("");
  const [collectAccountKind, setCollectAccountKind] = useState<"" | "COMPANY" | "PERSONAL">("");
  const [collectAccountNote, setCollectAccountNote] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [meltChoiceOpen, setMeltChoiceOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [alert, setAlert] = useState<ResultAlertModel | null>(null);
  const [success, setSuccess] = useState<{
    buyId: string;
    buyNo: string;
    totalDong: number;
    paidDong: number;
    remainingDong: number;
    skipMelt: boolean;
  } | null>(null);

  const [detail, setDetail] = useState<BuyDetail | null>(null);
  const [fundCanConfirmInvoice, setFundCanConfirmInvoice] = useState(!employeeFundEnabled);
  const [fundRequestCode, setFundRequestCode] = useState<string | null>(null);
  const [fundRequestStatus, setFundRequestStatus] = useState<string | null>(null);
  const [fundStatusMessage, setFundStatusMessage] = useState<string | null>(null);
  const [ycPrintRow, setYcPrintRow] = useState<CashRequestRow | null>(null);
  const [awaitingFundItems, setAwaitingFundItems] = useState<BuyAwaitingFundRow[]>(
    initialAwaitingFund.items,
  );
  const [awaitingFundSeesAll, setAwaitingFundSeesAll] = useState(initialAwaitingFund.seesAll);
  const [awaitingFundLoading, setAwaitingFundLoading] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [collectAmount, setCollectAmount] = useState(0);
  const [collectMethod, setCollectMethod] = useState<PaymentMethod>("CASH");
  const [collectDue, setCollectDue] = useState(defaultDueDateIso);
  const [collectPending, setCollectPending] = useState(false);
  const [workflowPending, setWorkflowPending] = useState(false);
  const [uploadPending, setUploadPending] = useState(false);
  const [printDoc, setPrintDoc] = useState<PrintDocKind>("invoice");
  const [detailTab, setDetailTab] = useState<"overview" | "docs">("overview");
  const [cancelAwaitingOpen, setCancelAwaitingOpen] = useState(false);
  const [cancelAwaitingReason, setCancelAwaitingReason] = useState("");
  const [cancelAwaitingError, setCancelAwaitingError] = useState<string | null>(null);
  const [mainTab, setMainTab] = useState<"buy" | "exchange">("buy");
  const workflowKey = useRef<string | null>(null);
  const catalogRef = useRef(bootCatalog);
  const scanBusyRef = useRef(false);
  const lastScanRef = useRef({ code: "", at: 0 });
  const scanGateRef = useRef({
    blocked: false,
  });

  useEffect(() => {
    if (!catalogDeferred) return;
    const { signal, isStale, cleanup } = createEffectAbort();
    const cached = peekPurchaseCatalogCache();
    if (cached && cached.length > 0) {
      setCatalog(cached);
      setCatalogLoading(false);
      setCatalogLoadError(null);
    } else {
      setCatalogLoading(true);
    }

    void (async () => {
      try {
        const page1 = await fetchPurchaseCatalogFirstPage(signal); // ECO0692_ANHNT - P28 - 28/12/2026
        if (isStale()) return;
        if (!page1.ok) {
          if (!peekPurchaseCatalogCache()?.length) {
            setCatalogLoadError(
              formatActionError(page1.message, "Không tải được danh mục mua vào."),
            );
          }
          setCatalogLoading(false);
          return;
        }

        setCatalog(page1.data.items);
        setCatalogLoadError(null);
        setCatalogLoading(false);
        if (page1.data.complete) {
          setPurchaseCatalogCache(page1.data.items);
          return;
        }

        const full = await fetchPurchaseCatalog(signal); // ECO0692_ANHNT - P28 - 28/12/2026
        if (isStale()) return;
        if (!full.ok) {
          setAlert({
            tone: "error",
            title: "Chưa tải đủ danh mục mua",
            reason: formatActionError(
              full.message,
              "Đang dùng danh sách rút gọn. Thử Làm mới hoặc quét tem.",
            ),
          });
          return;
        }
        setPurchaseCatalogCache(full.data);
        setCatalog(full.data);
      } catch (err) {
        if (isAbortError(err) || isStale()) return;
        setCatalogLoadError(formatActionError(err, "Không tải được danh mục mua vào."));
        setCatalogLoading(false);
      }
    })();

    return cleanup;
  }, [catalogDeferred]);
  const tryAddFromLabelCodeRef = useRef<(raw: string) => Promise<void>>(async () => {});

  const selectedBuybackVoucher = buybackVouchers.find((row) => row.id === buybackVoucherId) ?? null;
  const buybackLockedDong =
    buybackOk && selectedBuybackVoucher ? selectedBuybackVoucher.buybackAmountDong : null;
  const merchandiseDong = useMemo(
    () =>
      buybackLockedDong != null
        ? buybackLockedDong
        : lines.reduce((sum, line) => sum + lineTotalDong(line), 0),
    [buybackLockedDong, lines],
  );
  const hasMarketLines = useMemo(() => lines.some((line) => line.isMarketGold), [lines]);
  const chargesDong = useMemo(
    () => (hasMarketLines ? buyChargesTotalDong(charges) : 0),
    [charges, hasMarketLines],
  );
  const totalDong = merchandiseDong + chargesDong;
  const effectivePaid = resolvePaidDong(payMode, paidDong, totalDong);
  const remainingDong = Math.max(0, totalDong - effectivePaid);
  const anyCatalogException =
    buybackLockedDong == null && lines.some(lineHasPriceException);


  useEffect(() => {
    if (!hasMarketLines && charges.length > 0) setCharges([]);
  }, [hasMarketLines, charges.length]);

  async function onSelectCustomer(next: CustomerRecord) {
    if (next.isWalkIn) {
      setAlert({
        tone: "error",
        title: "Chưa chọn khách hàng",
        reason: "Vui lòng chọn khách hàng trước khi xác nhận hóa đơn.",
      });
      return;
    }
    setCustomer(next);
    setPickingCustomer(false);
    try {
      setDebt(await getCustomerDebtSummary(next.id));
    } catch {
      setDebt(null);
    }
  }

  function onChangeLine(localId: string, patch: Partial<BuyLine>) {
    if (buybackOk && patch.quantity !== undefined) return;
    if (buybackLockedDong != null && patch.unitPriceDong !== undefined) return;
    const current = lines.find((line) => line.localId === localId);
    if (!current) return;

    // START - ECO0692_ANHNT - mua-vao-no-stock-qty-cap - 14/12/2026
    // Mua từ khách → stock IN; không cap SL theo tồn kho (chỉ bán/xuất mới check đủ tồn).
    if (patch.quantity !== undefined) {
      const raw = patch.quantity;
      if (!Number.isInteger(raw) || raw < 1) {
        if (raw <= 0) return;
        setAlert({
          tone: "error",
          title: "Số lượng không hợp lệ",
          reason: "Số lượng phải là số nguyên dương.",
        });
        return;
      }
    }
    // END - ECO0692_ANHNT - mua-vao-no-stock-qty-cap - 14/12/2026

    setLines((prev) =>
      prev.map((line): BuyLine => {
        if (line.localId !== localId) return line;
        if (line.kind === "jewelry") {
          const jewelryPatch = patch as Partial<JewelryBuyLine>;
          return {
            ...line,
            ...jewelryPatch,
            kind: "jewelry",
            isMarketGold: false,
            jewelryBuyClass: jewelryPatch.jewelryBuyClass ?? line.jewelryBuyClass,
            quantity: 1,
          };
        }
        if (line.kind === "catalog") {
          const nextQty =
            patch.quantity !== undefined
              ? Math.max(1, Math.trunc(patch.quantity) || 1)
              : line.quantity;
          const nextUnit =
            patch.unitPriceDong !== undefined
              ? Math.max(0, Math.trunc(patch.unitPriceDong) || 0)
              : line.unitPriceDong;
          const catalogPatch = patch as Partial<CatalogBuyLine>;
          return {
            ...line,
            ...catalogPatch,
            kind: "catalog",
            isMarketGold: false,
            skuId: catalogPatch.skuId ?? line.skuId,
            sku: catalogPatch.sku ?? line.sku,
            unitPriceDong: nextUnit,
            quantity: nextQty,
          };
        }
        const marketPatch = patch as Partial<MarketBuyLine>;
        return {
          ...line,
          ...marketPatch,
          kind: "market",
          isMarketGold: true,
          quantity:
            patch.quantity !== undefined
              ? Math.max(1, Math.trunc(patch.quantity) || 1)
              : line.quantity,
        };
      }),
    );
  }

  /** Click catalog → add/bump line on cart (POS-like; edit qty/price on invoice). */
  async function addCatalogItem(item: PurchaseCatalogItem) {
    if (browseOnly || buybackOk) return;
    const sessionOk = await ensureSessionOpen();
    if (!sessionOk) return;
    const weight = item.weightChi > 0 ? item.weightChi : 1;
    // Board buy / chỉ trước; không link → quy đổi last_cost / chiếc sang / chỉ (SRS §6).
    const buyPrice =
      item.suggestedBuyDongPerChi > 0
        ? item.suggestedBuyDongPerChi
        : item.suggestedBuyDongPerPiece > 0
          ? Math.round(item.suggestedBuyDongPerPiece / weight)
          : 0;
    if (buyPrice <= 0) {
      setAlert({
        tone: "error",
        title: "Chưa có giá mua",
        reason: "Sản phẩm chưa có giá mua bảng giá và cũng chưa có giá vốn/giá mua đã lưu.",
      });
      return;
    }
    const unit = buyPrice;

    setLines((prev) => {
      const existing = prev.find(
        (line): line is CatalogBuyLine =>
          line.kind === "catalog" && line.skuId === item.skuId,
      );
      if (existing) {
        return prev.map((line) =>
          line.localId === existing.localId
            ? { ...existing, quantity: existing.quantity + 1 }
            : line,
        );
      }
      const next: CatalogBuyLine = {
        kind: "catalog",
        isMarketGold: false,
        localId: crypto.randomUUID(),
        skuId: item.skuId,
        sku: item.sku,
        productName: item.name,
        goldType: item.goldTypeHint || item.browseGroup || "Catalog",
        goldAge: normalizeBoardPurityHint(item.goldAgeHint) || "",
        quantity: 1,
        weightChi: weight,
        unitPriceDong: unit,
        referencePriceDongPerChi: buyPrice,
        priceRowId: item.priceRowId,
        imageUrl: item.imageUrl,
        allowDirectBuy: Boolean(item.allowDirectBuy),
        brandName: item.brandName,
        metalClass: item.metalClass ?? null,
        measuredWeightChi: item.measuredWeightChi, // Cursor - silver-chi-by-weight - 18/12/2026
      };
      return [...prev, next];
    });
  }

  async function tryAddFromLabelCode(raw: string) {
    const code = raw.trim();
    if (code.length < 2) return;

    const now = Date.now();
    if (code === lastScanRef.current.code && now - lastScanRef.current.at < 600) return;
    lastScanRef.current = { code, at: now };

    if (scanGateRef.current.blocked) return;
    if (scanBusyRef.current) return;
    if (catalogRef.current.length === 0) {
      setAlert({
        tone: "error",
        title: "Đang tải danh mục",
        reason: "Chờ danh sách sản phẩm tải xong rồi quét lại.",
      });
      return;
    }

    scanBusyRef.current = true;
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
        const hydrated = await fetchPurchaseCatalogBySkuIds([resolved.skuId]); // ECO0692_ANHNT - P28 - 28/12/2026
        if (hydrated.ok && hydrated.data[0]) {
          item = hydrated.data[0];
          setCatalog((current) => upsertCatalogBySkuId(current, hydrated.data));
        }
      }
      if (!item) {
        setAlert({
          tone: "error",
          title: "Sản phẩm không có trên danh mục mua",
          reason: `Đã nhận mã «${code}» nhưng SKU không nằm trong danh mục mua hiện tại.`,
        });
        return;
      }

      addCatalogItem(item);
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
    blocked:
      reviewing ||
      pickingCustomer ||
      showMarket ||
      showJewelry ||
      showRecent ||
      meltChoiceOpen ||
      mainTab === "exchange" ||
      Boolean(detail) ||
      detailLoading,
  };
  tryAddFromLabelCodeRef.current = tryAddFromLabelCode;

  function resetDraft() {
    setLines([]);
    setCharges([]);
    setNote("");
    setBankAccount("");
    setBankAccountHolder("");
    setPayMode("FULL");
    setPaidDong(0);
    setDueDate(defaultDueDateIso());
    setSuccess(null);
    setBuybackInvoiceNo("");
    setBuybackChecking(false);
    setBuybackMessage(null);
    setBuybackOk(false);
    setBuybackBaseDong(null);
    setBuybackIssuedAt(null);
    setBuybackVouchers([]);
    setBuybackVoucherId("");
    setCustomer(null);
    setDebt(null);
    idempotencyKey.current = null;
  }

  async function handleCheckBuyback() {
    setBuybackChecking(true);
    setBuybackMessage(null);
    setBuybackOk(false);
    setBuybackVoucherId("");
    setBuybackVouchers([]);
    setBuybackBaseDong(null);
    setBuybackIssuedAt(null);
    const result = await checkBuybackInvoice(buybackInvoiceNo);
    if (!result.ok) {
      setBuybackChecking(false);
      setBuybackMessage(formatActionError(result.message, "Không kiểm tra được hóa đơn."));
      return;
    }
    if (!result.data.ok) {
      setBuybackChecking(false);
      setBuybackMessage(result.data.reason || "Hóa đơn không dùng được.");
      setBuybackBaseDong(result.data.baseDong ?? null);
      setBuybackIssuedAt(result.data.issuedAt ?? null);
      return;
    }
    const skuIds = [...new Set(result.data.lines.map((line) => line.skuId).filter(Boolean))];
    let catalogRows = catalogRef.current;
    if (skuIds.length > 0) {
      const hydrated = await fetchPurchaseCatalogBySkuIds(skuIds);
      if (hydrated.ok) {
        catalogRows = upsertCatalogBySkuId(catalogRows, hydrated.data);
        setCatalog((current) => upsertCatalogBySkuId(current, hydrated.data));
      }
    }
    const filled = buyLinesFromInvoice({
      lines: result.data.lines,
      catalog: catalogRows,
      marketPrices,
      jewelryPrices,
    });
    setBuybackChecking(false);
    if (!filled.ok) {
      setBuybackMessage(filled.reason);
      return;
    }
    if (!result.data.customerId || result.data.customerWalkIn) {
      setBuybackMessage("Hóa đơn không có khách hàng thật.");
      return;
    }
    setLines(filled.lines);
    setCustomer({
      id: result.data.customerId,
      customerNo: result.data.customerNo ?? "",
      name: result.data.customerName ?? "",
      phone: result.data.customerPhone ?? "",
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
      citizenIdIssuePlace: null,
      citizenIdExpiryDate: null,
      businessName: null,
      representativeName: null,
      documents: [],
      createdAt: "",
      updatedAt: "",
      totalDong: 0,
      saleCount: 0,
      debtDong: 0,
      lastActivityAt: "",
    });
    try {
      setDebt(await getCustomerDebtSummary(result.data.customerId));
    } catch {
      setDebt(null);
    }
    setBuybackOk(true);
    setBuybackBaseDong(result.data.baseDong ?? null);
    setBuybackIssuedAt(result.data.issuedAt ?? null);
    setBuybackVouchers(result.data.vouchers);
    setBuybackInvoiceNo(result.data.invoiceNo ?? buybackInvoiceNo);
    const invoiceLabel = result.data.invoiceNo ? `Hóa đơn ${result.data.invoiceNo}` : "Hóa đơn hợp lệ";
    setBuybackMessage(
      result.data.voucherEligible
        ? invoiceLabel
        : result.data.reason || "Không có voucher mua hàng phù hợp với ngày mua.",
    );
  }

  function openReview() {
    if (!customer || customer.isWalkIn) {
      setAlert({
        tone: "error",
        title: "Chưa chọn khách hàng",
        reason: "Vui lòng chọn khách hàng trước khi xác nhận hóa đơn.",
      });
      setPickingCustomer(true);
      return;
    }
    if (lines.length === 0) {
      setAlert({
        tone: "error",
        title: "Chưa có hàng",
        reason: "Thêm ít nhất một dòng hàng trước khi chốt.",
      });
      return;
    }
    const missingMetal = buyLinesMissingMetalClass(lines);
    if (missingMetal.length > 0) {
      setAlert({
        tone: "error",
        title: "Chưa chọn loại vàng/bạc",
        reason: `Bắt buộc chọn loại cho: ${missingMetal.map((l) => l.productName).join(", ")}.`,
      });
      return;
    }
    if (remainingDong > 0 && !dueDate) {
      setAlert({
        tone: "error",
        title: "Thiếu ngày hẹn trả",
        reason: "Khi chưa trả đủ cho khách, phải có ngày hẹn trả.",
      });
      return;
    }
    if (anyCatalogException) {
      setAlert({
        tone: "error",
        title: "Giá ngoài khoảng cho phép",
        reason: PRICE_OUT_OF_RANGE_CONFIRM,
      });
      return;
    }
    if (hasMarketLines) {
      for (const charge of charges) {
        const named = charge.name.trim();
        if (!named) {
          setAlert({
            tone: "error",
            title: "Khoản thu thêm thiếu tên",
            reason: "Khoản thu thêm phải có tên.",
          });
          return;
        }
        if (charge.amountDong <= 0) {
          setAlert({
            tone: "error",
            title: "Khoản thu thêm không hợp lệ",
            reason: "Khoản thu thêm phải lớn hơn 0. Không dùng khoản âm để giảm giá.",
          });
          return;
        }
      }
    }
    if (paymentMethod === "TRANSFER") {
      if (receiveAccountKind !== "COMPANY" && receiveAccountKind !== "PERSONAL") {
        setAlert({
          tone: "error",
          title: "Thiếu loại tài khoản",
          reason: "Chuyển khoản phải chọn tài khoản công ty hoặc cá nhân của khách.",
        });
        return;
      }
      if (
        receiveAccountKind === "PERSONAL" &&
        !bankAccount.trim() &&
        !bankAccountHolder.trim() &&
        !receiveAccountNote.trim()
      ) {
        setAlert({
          tone: "error",
          title: "Thiếu nhận diện TK cá nhân",
          reason: "Nhập số TK / chủ TK hoặc ghi chú nhận diện tài khoản cá nhân.",
        });
        return;
      }
    }
    if (!idempotencyKey.current) {
      idempotencyKey.current = crypto.randomUUID();
    }
    setReviewing(true);
  }

  const openReviewRef = useRef(openReview);
  openReviewRef.current = openReview;

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "F9") return;
      event.preventDefault();
      openReviewRef.current();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    return subscribeBarcodeWedge({
      onScan: (code) => {
        void tryAddFromLabelCodeRef.current(code);
      },
      shouldIgnore: () => scanGateRef.current.blocked,
    });
  }, []);

  /** Same rule as `pos_buy_skip_melt` — see skip-melt-eligibility.ts */
  const canOfferSkipMelt = useMemo(() => buyLinesMayOfferSkipMelt(lines), [lines]);

  async function submitBuy(skipMelt: boolean) {
    if (!customer || pending) return;
    if (skipMelt) {
      const skipBlock = assertBuyMaySkipMelt(lines);
      if (skipBlock) {
        setReviewing(false);
        setMeltChoiceOpen(false);
        setAlert({
          tone: "error",
          title: "Không bỏ qua bước nấu được",
          reason: skipBlock,
        });
        return;
      }
    }
    const missingMetal = buyLinesMissingMetalClass(lines);
    if (missingMetal.length > 0) {
      setAlert({
        tone: "error",
        title: "Chưa chọn loại vàng/bạc",
        reason: `Bắt buộc chọn loại cho: ${missingMetal.map((l) => l.productName).join(", ")}.`,
      });
      return;
    }
    if (anyCatalogException) {
      setReviewing(false);
      setMeltChoiceOpen(false);
      setAlert({
        tone: "error",
        title: "Giá ngoài khoảng cho phép",
        reason: PRICE_OUT_OF_RANGE_CONFIRM,
      });
      return;
    }
    for (const line of lines) {
      if (line.isMarketGold || line.kind === "jewelry") continue;
      // Board purity may seed "999,9"; normalize seed only — free-typed commas still fail in modals.
      const parsed = parseOptionalGoldAgeInput(
        normalizeBoardPurityHint(line.goldAge) ?? line.goldAge,
      );
      if (!parsed.ok) {
        setReviewing(false);
        setMeltChoiceOpen(false);
        setAlert({
          tone: "error",
          title: "Tuổi vàng/hàm lượng không hợp lệ",
          reason: `${line.productName}: ${parsed.error}`,
        });
        return;
      }
    }
    setPending(true);
    try {
      const chargePayload = hasMarketLines
        ? charges
            .filter((c) => c.name.trim() && c.amountDong > 0)
            .map((c) => ({
              name: c.name.trim(),
              amount_dong: Math.trunc(c.amountDong),
              reason: c.reason.trim() || undefined,
            }))
        : [];
      const created = await completeBuy({
        customerId: customer.id,
        paymentMethod,
        items: lines.map(toBuyItemPayload),
        note: note.trim() || null,
        paidDong: effectivePaid,
        dueDate: remainingDong > 0 ? dueDate : null,
        approvePriceException: false,
        priceExceptionReason: null,
        bankAccount: bankAccount.trim() || null,
        bankAccountHolder: bankAccountHolder.trim() || null,
        receiveAccountKind: paymentMethod === "TRANSFER" ? receiveAccountKind || null : null,
        receiveAccountNote:
          paymentMethod === "TRANSFER" && receiveAccountKind === "PERSONAL"
            ? receiveAccountNote.trim() || null
            : null,
        charges: chargePayload,
        buyback:
          buybackLockedDong != null && buybackInvoiceNo.trim() && buybackVoucherId
            ? { invoice_no: buybackInvoiceNo.trim(), voucher_id: buybackVoucherId }
            : null,
        idempotencyKey: idempotencyKey.current || crypto.randomUUID(),
      });
      if (!created.ok) {
        setReviewing(false);
        setMeltChoiceOpen(false);
        setAlert({
          tone: "error",
          title: "Không tạo được giao dịch",
          reason: formatActionError(created.message, "Lỗi không xác định."),
        });
        idempotencyKey.current = crypto.randomUUID();
        return;
      }
      const result = created.data;
      if (skipMelt) {
        const skipped = await skipBuyMelt({ buyId: result.buyId });
        if (!skipped.ok) {
          setReviewing(false);
          setMeltChoiceOpen(false);
          setAlert({
            tone: "error",
            title: "Đã tạo phiếu nhưng không bỏ qua nấu được",
            reason: formatActionError(skipped.message),
          });
          void openDetail(result.buyId);
          return;
        }
      }
      setSuccess({
        buyId: result.buyId,
        buyNo: result.buyNo,
        totalDong: result.totalDong,
        paidDong: result.paidDong,
        remainingDong: result.remainingDong,
        skipMelt,
      });
      setReviewing(false);
      setMeltChoiceOpen(false);
      setLines([]);
      setCharges([]);
      setNote("");
      setBankAccount("");
      setBankAccountHolder("");
      setPayMode("FULL");
      setPaidDong(0);
      idempotencyKey.current = null;
      try {
        setDebt(await getCustomerDebtSummary(customer.id));
      } catch {
        /* ignore */
      }
      void reloadAwaitingFundList();
      void openDetail(result.buyId);
    } catch (err) {
      setReviewing(false);
      setMeltChoiceOpen(false);
      setAlert({
        tone: "error",
        title: "Không tạo được giao dịch",
        reason: formatActionError(err, "Lỗi không xác định."),
      });
      idempotencyKey.current = crypto.randomUUID();
    } finally {
      setPending(false);
    }
  }

  function onConfirmBuyClick() {
    if (canOfferSkipMelt) {
      setReviewing(false);
      setMeltChoiceOpen(true);
      return;
    }
    void submitBuy(false);
  }

  async function refreshFundStatus(buyId: string) {
    if (!employeeFundEnabled) {
      setFundCanConfirmInvoice(true);
      return;
    }
    const res = await checkBuyFundRequestStatus(buyId);
    if (!res.ok) {
      setFundCanConfirmInvoice(false);
      setFundStatusMessage(res.message);
      return;
    }
    setFundRequestCode(res.data.requestCode);
    setFundRequestStatus(res.data.requestStatus);
    setFundCanConfirmInvoice(res.data.canConfirmInvoice);
    setFundStatusMessage(
      res.data.canConfirmInvoice
        ? "Quỹ tiền đã xác nhận — có thể xác nhận Phiếu 02."
        : res.data.requestStatus
          ? "Đang chờ Quỹ tiền xác nhận."
          : "Chưa in phiếu YC-CHI.",
    );
  }

  async function reloadAwaitingFundList() {
    if (!employeeFundEnabled) return;
    setAwaitingFundLoading(true);
    try {
      const res = await refreshBuysAwaitingFund({ limit: 50, offset: 0 });
      if (!res.ok) return;
      setAwaitingFundItems(res.data.items);
      setAwaitingFundSeesAll(res.data.seesAll);
    } finally {
      setAwaitingFundLoading(false);
    }
  }

  async function onReprintFundSlip() {
    if (!detail) return;
    setWorkflowPending(true);
    try {
      const printRes = await loadBuyFundRequestForPrintByBuy(detail.id);
      if (!printRes.ok) {
        setAlert({
          tone: "error",
          title: "Không in lại phiếu YC-CHI",
          reason: formatActionError(printRes.message, "Không tải được phiếu yêu cầu chi."),
        });
        return;
      }
      setYcPrintRow(printRes.data);
    } finally {
      setWorkflowPending(false);
    }
  }

  async function onIssueFundSlip() {
    if (!detail) return;
    setWorkflowPending(true);
    try {
      const res = await issueBuyFundRequest(detail.id);
      if (!res.ok) {
        setAlert({
          tone: "error",
          title: "Không in phiếu YC-CHI",
          reason: res.message,
        });
        return;
      }
      setFundRequestCode(res.data.code);
      setFundRequestStatus(res.data.status);
      setFundCanConfirmInvoice(res.data.status === "CONFIRMED");
      setFundStatusMessage(
        res.data.alreadyExists
          ? `Đã có ${res.data.code} — mở lại để in.`
          : `Đã tạo ${res.data.code} — chờ Quỹ tiền.`,
      );
      const printRes = await loadBuyFundRequestForPrint(res.data.requestId);
      await reloadAwaitingFundList();
      // P10 M1: sau In phiếu — đóng drawer, quầy trống tạo phiếu mới (đơn nằm list dưới).
      setDetail(null);
      if (printRes.ok) {
        setYcPrintRow(printRes.data); // xem trước rồi In — không auto print
        setAlert({
          tone: "success",
          title: "Đã gửi chờ Quỹ tiền",
          reason: `${res.data.buyNo} · ${res.data.code} nằm trong «Đơn mua đang chờ xác nhận». Kiểm tra phiếu YC-CHI rồi In phiếu.`,
        });
      } else {
        setAlert({
          tone: "error",
          title: "Đã gửi chờ Quỹ tiền — chưa mở được phiếu YC",
          reason: formatActionError(
            printRes.message,
            "Không tải phiếu YC-CHI để xem/in. Dùng «Tải lại trạng thái» rồi mở đơn để in lại.",
          ),
        });
      }
    } finally {
      setWorkflowPending(false);
    }
  }

  async function onConfirmCancelAwaiting() {
    if (!detail || workflowPending) return;
    const reason = cancelAwaitingReason.trim();
    if (reason.length < 3) {
      setCancelAwaitingError("Phải nhập lý do hủy (tối thiểu 3 ký tự).");
      return;
    }
    setWorkflowPending(true);
    setCancelAwaitingError(null);
    try {
      const res = await cancelBuyAwaitingPayment({ buyId: detail.id, reason });
      if (!res.ok) {
        const msg = formatActionError(res.message, "Không hủy được phiếu mua chờ thanh toán");
        setCancelAwaitingOpen(false);
        setCancelAwaitingReason("");
        setAlert({
          tone: "error",
          title: "Không hủy được",
          reason: msg,
        });
        // QT đã xác nhận trước: tải lại trạng thái, giữ flow mua (không bắt mở lại).
        const refreshed = await getBuy(detail.id);
        setDetail(refreshed);
        await refreshFundStatus(refreshed.id);
        await reloadAwaitingFundList();
        return;
      }
      setCancelAwaitingOpen(false);
      setCancelAwaitingReason("");
      setDetail(null);
      await reloadAwaitingFundList();
      setAlert({
        tone: "success",
        title: "Đã hủy phiếu mua",
        reason: `${res.data.buyNo} · yêu cầu thanh toán đã hủy.`,
      });
    } finally {
      setWorkflowPending(false);
    }
  }

  async function openDetail(buyId: string) {
    setDetailLoading(true);
    setDetail(null);
    setDetailTab("overview");
    collectKey.current = null;
    workflowKey.current = null;
    setCancelAwaitingOpen(false);
    setCancelAwaitingReason("");
    setCancelAwaitingError(null);
    setPrintDoc("invoice");
    setFundCanConfirmInvoice(!employeeFundEnabled);
    setFundRequestCode(null);
    setFundRequestStatus(null);
    setFundStatusMessage(null);
    try {
      const buy = await getBuy(buyId);
      setDetail(buy);
      setCollectAmount(buy.remainingDong > 0 ? buy.remainingDong : 0);
      setCollectMethod((buy.paymentMethod as PaymentMethod) || "CASH");
      setCollectDue(buy.dueDate || defaultDueDateIso());
      if (isBuyInMeltWorkflow(buy) && buy.workflowStatus === "INTAKE") {
        setPrintDoc("commitment");
      } else if (buy.workflowStatus === "FORM02_READY") {
        setPrintDoc("form02");
      } else if (canPrintBuyInvoiceFromFlow(buy)) {
        setPrintDoc("invoice");
      } else if (buy.meltCommitmentNo && isBuyInMeltWorkflow(buy)) {
        setPrintDoc("commitment");
      }
      if (
        employeeFundEnabled &&
        (buy.workflowStatus === "INVOICE_ISSUED" || buy.workflowStatus === "FORM02_READY")
      ) {
        await refreshFundStatus(buy.id);
      }
    } catch (err) {
      setAlert({
        tone: "error",
        title: "Không tải phiếu mua",
        reason: formatActionError(err, "Lỗi không xác định."),
      });
    } finally {
      setDetailLoading(false);
    }
  }

  async function runWorkflow(
    action: () => Promise<ActionResult<BuyDetail>>,
    opts?: { print?: PrintDocKind; successTitle?: string },
  ): Promise<boolean> {
    if (workflowPending) return false;
    if (!workflowKey.current) workflowKey.current = crypto.randomUUID();
    setWorkflowPending(true);
    try {
      const result = await action();
      if (!result.ok) {
        setAlert({
          tone: "error",
          title: "Không cập nhật được quy trình",
          reason: formatActionError(result.message, "Lỗi không xác định."),
        });
        workflowKey.current = crypto.randomUUID();
        return false;
      }
      const buy = result.data;
      setDetail(buy);
      workflowKey.current = null;
      if (opts?.print) {
        setPrintDoc(opts.print);
      }
      if (opts?.successTitle) {
        setAlert({ tone: "success", title: opts.successTitle, reason: buy.buyNo });
      }
      void reloadAwaitingFundList();
      return true;
    } catch (err) {
      setAlert({
        tone: "error",
        title: "Không cập nhật được quy trình",
        reason: formatActionError(err, "Lỗi không xác định."),
      });
      workflowKey.current = crypto.randomUUID();
      return false;
    } finally {
      setWorkflowPending(false);
    }
  }

  async function onUploadWorkflowFile(file: File, docKind: BuyAttachmentDocKind) {
    if (!detail || uploadPending) return;
    setUploadPending(true);
    try {
      const fd = new FormData();
      fd.set("buyId", detail.id);
      fd.set("docKind", docKind);
      fd.set("file", file);
      const result = await uploadBuyFile(fd);
      if (!result.ok) {
        setAlert({
          tone: "error",
          title: "Không tải được file",
          reason: formatActionError(result.message),
        });
        return;
      }
      setDetail(result.data);
      setAlert({
        tone: "success",
        title: docKind === "PURITY_TEST" ? "Đã upload phiếu kiểm tra HL" : "Đã đính kèm tài liệu",
        reason: result.data.buyNo,
      });
    } finally {
      setUploadPending(false);
    }
  }

  function printDocument(kind: PrintDocKind) {
    if (detail && kind === "invoice" && !canPrintBuyInvoiceFromFlow(detail)) return;
    if (
      detail &&
      kind === "commitment" &&
      !canPrintCommitmentFromFlow(String(detail.workflowStatus), detail.skipMelt)
    ) {
      return;
    }
    setPrintDoc(kind);
    printPurchaseDocument();
  }

  const searchParams = useSearchParams();
  useEffect(() => {
    const buyId = searchParams.get("buy");
    if (buyId) void openDetail(buyId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- open from invoice directory
  }, [searchParams]);

  async function onCollectPayment() {
    if (!detail || collectPending) return;
    if (collectAmount <= 0) {
      setAlert({
        tone: "error",
        title: "Số tiền không hợp lệ",
        reason: "Số tiền trả thêm phải lớn hơn 0.",
      });
      return;
    }
    if (!collectKey.current) {
      collectKey.current = crypto.randomUUID();
    }
    setCollectPending(true);
    try {
      const nextRemaining = Math.max(0, detail.remainingDong - collectAmount);
      if (collectMethod === "TRANSFER") {
        if (collectAccountKind !== "COMPANY" && collectAccountKind !== "PERSONAL") {
          setAlert({
            tone: "error",
            title: "Thiếu loại tài khoản",
            reason: "Chuyển khoản phải chọn tài khoản công ty hoặc cá nhân.",
          });
          return;
        }
        if (
          collectAccountKind === "PERSONAL" &&
          !detail.customerBankAccount?.trim() &&
          !detail.customerBankHolder?.trim() &&
          !collectAccountNote.trim()
        ) {
          setAlert({
            tone: "error",
            title: "Thiếu nhận diện TK cá nhân",
            reason: "Nhập ghi chú nhận diện hoặc đảm bảo phiếu đã có số TK / chủ TK.",
          });
          return;
        }
      }
      const collected = await collectBuyPayment({
        buyId: detail.id,
        amountDong: collectAmount,
        paymentMethod: collectMethod,
        idempotencyKey: collectKey.current,
        dueDate: nextRemaining > 0 ? collectDue : null,
        receiveAccountKind: collectMethod === "TRANSFER" ? collectAccountKind || null : null,
        receiveAccountNote:
          collectMethod === "TRANSFER" && collectAccountKind === "PERSONAL"
            ? collectAccountNote.trim() || null
            : null,
      });
      if (!collected.ok) {
        setAlert({
          tone: "error",
          title: "Không thu/trả được",
          reason: formatActionError(collected.message, "Lỗi không xác định."),
        });
        collectKey.current = crypto.randomUUID();
        return;
      }
      const result = collected.data;
      const refreshed = await getBuy(detail.id);
      setDetail(refreshed);
      setCollectAmount(result.remainingDong > 0 ? result.remainingDong : 0);
      collectKey.current = null;
      if (customer) {
        try {
          setDebt(await getCustomerDebtSummary(customer.id));
        } catch {
          /* ignore */
        }
      }
      setAlert({
        tone: "success",
        title: "Đã trả thêm cho khách",
        reason: `${result.buyNo}: còn phải trả ${formatDong(result.remainingDong)}.`,
      });
    } catch (err) {
      setAlert({
        tone: "error",
        title: "Không thu/trả được",
        reason: formatActionError(err, "Lỗi không xác định."),
      });
      collectKey.current = crypto.randomUUID();
    } finally {
      setCollectPending(false);
    }
  }

  return (
    <div className="-mx-6 -my-5 flex min-h-[calc(100dvh-8rem)] flex-col bg-[var(--tlkv-bg)]">
      <div className="flex min-h-0 flex-1 flex-col gap-4 px-6 py-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[18px] font-semibold">Mua hàng từ khách</h1>
            {/* P14 Q9: tab Đổi luôn hiện (Flag OFF = AS-IS settle) */}
            <div className="inline-flex rounded-lg border border-[var(--tlkv-line)] bg-white p-0.5">
              <button
                type="button"
                onClick={() => setMainTab("buy")}
                className={`h-8 rounded-md px-3 text-[12px] font-semibold ${
                  mainTab === "buy"
                    ? "bg-[var(--tlkv-red)] text-white"
                    : "text-[var(--tlkv-text)] hover:bg-[var(--tlkv-bg)]"
                }`}
              >
                Mua vào
              </button>
              <button
                type="button"
                onClick={() => setMainTab("exchange")}
                aria-label="Mua đổi kiêm nhập kho"
                className={`h-8 rounded-md px-3 text-[12px] font-semibold ${
                  mainTab === "exchange"
                    ? "bg-[var(--tlkv-red)] text-white"
                    : "text-[var(--tlkv-text)] hover:bg-[var(--tlkv-bg)]"
                }`}
              >
                Mua đổi
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowRecent(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[12px] font-medium hover:bg-[var(--tlkv-bg)]"
            >
              <ClockCounterClockwise size={14} />
              Phiếu gần đây
            </button>
            <Link
              href={ROUTES.pos}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[12px] font-medium hover:bg-[var(--tlkv-bg)]"
            >
              <ArrowLeft size={14} />
              Quay lại POS bán
            </Link>
          </div>
        </div>

        {mainTab === "buy" && success ? (
          <div className="rounded-[12px] border border-[var(--tlkv-green)]/30 bg-[var(--tlkv-green-soft)] px-4 py-3">
            <p className="text-[14px] font-semibold text-[var(--tlkv-green)]">
              Đã tạo giao dịch {success.buyNo}
              {success.skipMelt
                ? " — tiếp tục xác nhận khách (không nấu)"
                : " — tiếp tục phiếu cam kết nấu"}
            </p>
            <p className="mt-1 text-[12px] text-[var(--tlkv-text)]">
              Tổng ước tính {formatDong(success.totalDong)} · Trả dự kiến{" "}
              {formatDong(success.paidDong)} · Còn {formatDong(success.remainingDong)}
            </p>
            <div className="mt-2 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => void openDetail(success.buyId)}
                className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--tlkv-red)]"
              >
                <Printer size={14} />
                Mở quy trình / in chứng từ
              </button>
              <button
                type="button"
                onClick={resetDraft}
                className="text-[12px] font-semibold text-[var(--tlkv-red)]"
              >
                Tạo giao dịch mới
              </button>
            </div>
          </div>
        ) : null}

        {mainTab === "exchange" ? (
          <ExchangeWorkspace
            title="Mua đổi"
            ariaLabel="Mua đổi kiêm nhập kho"
            catalog={catalog}
            catalogLoading={catalogLoading}
            catalogLoadError={catalogLoadError}
            productTypes={productTypes}
            marketPrices={marketPrices}
            customer={customer}
            onOpenCustomer={() => setPickingCustomer(true)}
            onRequestHydrateSkuIds={(skuIds) => {
              void fetchPurchaseCatalogBySkuIds(skuIds).then((result) => { // ECO0692_ANHNT - P28 - 28/12/2026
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
        ) : (
        <div
          className={`grid min-h-0 flex-1 grid-cols-1 gap-4 ${browseOnly ? "" : "xl:grid-cols-[minmax(0,1fr)_420px]"}`}
        >
          <div className="flex min-h-0 flex-col gap-4">
            <PurchaseCatalogPanel
              catalog={catalog}
              catalogLoading={catalogLoading}
              catalogLoadError={catalogLoadError}
              productTypes={productTypes}
              onPickCatalog={addCatalogItem}
              onLabelCodeSubmit={(code) => {
                void tryAddFromLabelCode(code);
              }}
              onRequestHydrateSkuIds={(skuIds) => {
                void fetchPurchaseCatalogBySkuIds(skuIds).then((result) => { // ECO0692_ANHNT - P28 - 28/12/2026
                  if (!result.ok || result.data.length === 0) return;
                  setCatalog((current) => upsertCatalogBySkuId(current, result.data));
                });
              }}
              marketPrices={marketPrices}
              jewelryPrices={jewelryPrices}
              buyTabs
              onOpenJewelry={(cls) => {
                if (buybackOk) return;
                setJewelryClass(cls);
                setShowJewelry(true);
              }}
              onOpenMarket={(cls) => {
                if (buybackOk) return;
                setMarketClass(cls);
                setShowMarket(true);
              }}
            />
          </div>

          {!browseOnly ? (
          <PurchaseCartPanel
            customer={customer}
            debt={debt}
            lines={lines}
            totalDong={totalDong}
            merchandiseDong={merchandiseDong}
            charges={hasMarketLines ? charges : []}
            onChargesChange={setCharges}
            effectivePaid={effectivePaid}
            remainingDong={remainingDong}
            paymentMethod={paymentMethod}
            onPaymentMethod={(m) => {
              setPaymentMethod(m);
              if (m !== "TRANSFER") {
                setReceiveAccountKind("");
                setReceiveAccountNote("");
              }
            }}
            payMode={payMode}
            onPayMode={setPayMode}
            paidDong={paidDong}
            onPaidDong={setPaidDong}
            dueDate={dueDate}
            onDueDate={setDueDate}
            note={note}
            onNote={setNote}
            bankAccount={bankAccount}
            onBankAccount={setBankAccount}
            bankAccountHolder={bankAccountHolder}
            onBankAccountHolder={setBankAccountHolder}
            receiveAccountKind={receiveAccountKind}
            onReceiveAccountKind={setReceiveAccountKind}
            receiveAccountNote={receiveAccountNote}
            onReceiveAccountNote={setReceiveAccountNote}
            pending={pending}
            anyCatalogException={anyCatalogException}
            onOpenCustomer={() => setPickingCustomer(true)}
            onClear={resetDraft}
            onChangeLine={onChangeLine}
            onRemove={(id) => {
              if (buybackOk) return;
              setLines((prev) => prev.filter((l) => l.localId !== id));
            }}
            onCheckout={openReview}
            employeeFundEnabled={employeeFundEnabled}
            buybackInvoiceNo={buybackInvoiceNo}
            onBuybackInvoiceNo={(value) => {
              setBuybackInvoiceNo(value);
              setBuybackOk(false);
              setBuybackVoucherId("");
              setBuybackVouchers([]);
              setBuybackMessage(null);
              setBuybackIssuedAt(null);
              setBuybackBaseDong(null);
            }}
            buybackChecking={buybackChecking}
            buybackMessage={buybackMessage}
            buybackOk={buybackOk}
            buybackBaseDong={buybackBaseDong}
            buybackIssuedAt={buybackIssuedAt}
            buybackVouchers={buybackVouchers}
            buybackVoucherId={buybackVoucherId}
            onBuybackVoucherId={setBuybackVoucherId}
            buybackAmountDong={buybackLockedDong}
            buybackLinesLocked={buybackOk}
            onCheckBuyback={() => {
              void handleCheckBuyback();
            }}
          />
          ) : null}
        </div>
        )}
      </div>

      {employeeFundEnabled && mainTab === "buy" ? (
        <div className="mt-4">
          <PurchasePendingFundTable
            items={awaitingFundItems}
            seesAll={awaitingFundSeesAll}
            activeBuyId={detail?.id ?? null}
            loading={awaitingFundLoading}
            busyId={workflowPending || detailLoading ? detail?.id ?? null : null}
            refreshing={awaitingFundLoading}
            onOpen={(buyId) => void openDetail(buyId)}
            onRefreshStatus={() => {
              void (async () => {
                await reloadAwaitingFundList();
                if (detail?.id) await refreshFundStatus(detail.id);
              })();
            }}
          />
        </div>
      ) : null}

      {pickingCustomer ? (
        <CustomerSelectModal
          onClose={() => setPickingCustomer(false)}
          onSelect={(c) => void onSelectCustomer(c)}
        />
      ) : null}


      {showJewelry && jewelryClass ? (
        <JewelryBuyModal
          jewelryClass={jewelryClass}
          cardPrice={jewelryPrices[jewelryClass]}
          onClose={() => setShowJewelry(false)}
          onAdd={(line) => {
            setLines((prev) => [...prev, line]);
            setShowJewelry(false);
          }}
        />
      ) : null}

      {showMarket ? (
        <MarketGoldModal
          key={marketClass ?? "none"}
          marketRefs={marketRefs}
          marketClass={marketClass}
          marketPrice={marketClass ? marketPrices[marketClass] : undefined}
          onClose={() => setShowMarket(false)}
          onAdd={(line) => {
            setLines((prev) => [...prev, line]);
            setShowMarket(false);
          }}
        />
      ) : null}

      {showRecent ? (
        <RecentBuysModal
          onClose={() => setShowRecent(false)}
          onOpen={(buyId) => {
            setShowRecent(false);
            void openDetail(buyId);
          }}
        />
      ) : null}

      {reviewing && customer ? (
        <Modal
          title="Xác nhận mua vào"
          wide
          onClose={() => !pending && setReviewing(false)}
          footer={
            <>
              <button
                type="button"
                disabled={pending}
                onClick={() => setReviewing(false)}
                className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium"
              >
                Quay lại
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => onConfirmBuyClick()}
                className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white disabled:opacity-40"
              >
                {pending ? "Đang tạo..." : "Tạo giao dịch tiếp nhận"}
              </button>
            </>
          }
        >
          <div className="mb-4 flex items-start gap-2 rounded-lg bg-[var(--tlkv-amber-soft)] px-3 py-2.5 text-[13px] text-[var(--tlkv-amber)]">
            <Warning size={18} className="mt-0.5 shrink-0" />
            <p>
              Kiểm tra khách, trọng lượng và giá trước khi tạo giao dịch. Hệ thống tạo phiếu tiếp
              nhận (đang xử lý) — chưa nhập kho. Tiếp theo: phiếu cam kết nấu → nấu → xác nhận.
            </p>
          </div>
          <div className="grid gap-4 lg:grid-cols-[1fr_240px]">
            <div>
              <p className="text-[13px] font-semibold">{customer.name}</p>
              <p className="text-[12px] text-[var(--tlkv-muted)]">
                {formatPhoneDisplay(customer.phone)} · {customer.customerNo}
              </p>
              {/* START - Cursor - p19-customer-tier - 22/12/2026 */}
              {customer.tier ? (
                <div className="mt-1">
                  <CustomerTierBadges tier={customer.tier} compact />
                </div>
              ) : null}
              {/* END - Cursor - p19-customer-tier - 22/12/2026 */}
              <table className="mt-3 w-full text-left text-[12px]">
                <thead className="text-[11px] text-[var(--tlkv-muted)]">
                  <tr className="border-b border-[var(--tlkv-line)]">
                    <th className="py-1.5 font-medium">Hàng</th>
                    <th className="py-1.5 font-medium">Hàm lượng vàng</th>
                    <th className="py-1.5 font-medium">SL × TL</th>
                    <th className="py-1.5 text-right font-medium">Tiền</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line) => {
                    const reviewLineDong = buyLineDisplayDong(line);
                    return (
                    <tr key={line.localId} className="border-b border-[var(--tlkv-line)]">
                      <td className="py-2">
                        {line.productName}
                        {line.isMarketGold ? (
                          <span className="ml-1 text-[10px] text-[var(--tlkv-muted)]">(TT)</span>
                        ) : null}
                        {buyLineHasStone(line) ? (
                          <span className="block text-[11px] text-[var(--tlkv-muted)]">
                            Đá {formatStoneDetail(line)} · {formatDong(lineStonePieceDong(line))}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2 tabular-nums">
                        {line.goldAge.trim() || "—"}
                      </td>
                      <td className="py-2">
                        {line.quantity} × {formatChi(line.weightChi)}
                      </td>
                      <td className="py-2 text-right font-medium">
                        {formatDong(reviewLineDong)}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="rounded-[12px] border border-[var(--tlkv-line)] p-3 text-[13px]">
              {buybackLockedDong != null && buybackBaseDong != null ? (
                <>
                  <PreviewRow
                    label="Tiền hàng"
                    value={formatDong(lines.reduce((sum, line) => sum + buyLineDisplayDong(line), 0))}
                  />
                  {buybackBaseDong - buybackLockedDong > 0 ? (
                    <PreviewRow
                      label="Giảm giá voucher"
                      value={`-${formatDong(buybackBaseDong - buybackLockedDong)}`}
                    />
                  ) : null}
                </>
              ) : null}
              <PreviewRow label="Tổng" value={formatDong(totalDong)} strong />
              <PreviewRow label="Trả ngay" value={formatDong(effectivePaid)} />
              <PreviewRow label="Còn trả" value={formatDong(remainingDong)} accent />
              <PreviewRow label="Hình thức" value={paymentMethodLabel(paymentMethod)} />
              {bankAccount.trim() ? (
                <PreviewRow label="Số TK" value={bankAccount.trim()} />
              ) : null}
              {bankAccountHolder.trim() ? (
                <PreviewRow label="Chủ TK" value={bankAccountHolder.trim()} />
              ) : null}
              {remainingDong > 0 ? (
                <PreviewRow label="Hẹn trả" value={formatViDate(dueDate)} />
              ) : null}
              {anyCatalogException ? (
                <p className="mt-2 text-[11px] font-medium text-[var(--tlkv-red)]">
                  Có dòng ngoài khoảng ±300k - không cho chốt. Quay lại chỉnh giá.
                </p>
              ) : null}
            </div>
          </div>
        </Modal>
      ) : null}

      {meltChoiceOpen && customer ? (
        <Modal
          title="Có nấu vàng không?"
          onClose={() => !pending && setMeltChoiceOpen(false)}
          footer={
            <>
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  setMeltChoiceOpen(false);
                  setReviewing(true);
                }}
                className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium"
              >
                Quay lại
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => void submitBuy(true)}
                className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-semibold disabled:opacity-40"
              >
                {pending ? "Đang tạo..." : "Không, bỏ qua bước nấu"}
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => void submitBuy(false)}
                className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white disabled:opacity-40"
              >
                {pending ? "Đang tạo..." : "Có, nấu vàng"}
              </button>
            </>
          }
        >
          <p className="text-[13px] text-[var(--tlkv-text)]">
            Sản phẩm không phải vàng/bạc thị trường — có thể mua trực tiếp không cần nấu. Bạn có muốn
            thực hiện nấu vàng không?
          </p>
          <p className="mt-2 text-[12px] text-[var(--tlkv-muted)]">
            Chọn <span className="font-medium">Có, nấu vàng</span> để giữ flow cam kết → nấu → phiếu
            HL. Chọn <span className="font-medium">Không, bỏ qua bước nấu</span> để chuyển thẳng tới
            xác nhận khách → hóa đơn mua → phiếu 02. Vàng/bạc thị trường luôn đi flow nấu.
          </p>
        </Modal>
      ) : null}

      {(detail || detailLoading) && (
        <Modal
          title={detail ? `Phiếu ${detail.buyNo}` : "Đang tải..."}
          wide
          onClose={() => {
            if (!collectPending && !workflowPending) setDetail(null);
          }}
          footer={
            <div className="flex flex-wrap gap-2">
              {detail && isBuyInMeltWorkflow(detail) ? (
                <>
                  {canPrintCommitmentFromFlow(String(detail.workflowStatus), detail.skipMelt) ? (
                    <button
                      type="button"
                      onClick={() => printDocument("commitment")}
                      className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] font-medium"
                    >
                      <Printer size={16} />
                      In cam kết
                    </button>
                  ) : null}
                  {canPrintBuyInvoiceFromFlow(detail) && (
                    <button
                      type="button"
                      onClick={() => printDocument("invoice")}
                      className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] font-medium"
                    >
                      <Printer size={16} />
                      In hóa đơn mua
                    </button>
                  )}
                  {(detail.form02No ||
                    detail.workflowStatus === "FORM02_READY" ||
                    detail.status === "COMPLETED") && (
                    <button
                      type="button"
                      onClick={() => printDocument("form02")}
                      className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] font-medium"
                    >
                      <Printer size={16} />
                      In phiếu 02
                    </button>
                  )}
                </>
              ) : null}
              {detail &&
              (detail.status === "COMPLETED" || detail.workflowStatus === "COMPLETED") ? (
                <button
                  type="button"
                  onClick={() => printDocument("invoice")}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white"
                >
                  <Printer size={16} />
                  In hóa đơn mua
                </button>
              ) : null}
              {detail &&
              employeeFundEnabled &&
              detail.status === "PROCESSING" &&
              (detail.workflowStatus === "INVOICE_ISSUED" ||
                detail.workflowStatus === "FORM02_READY") &&
              fundRequestStatus !== "CONFIRMED" &&
              fundRequestStatus !== "REJECTED" ? (
                <button
                  type="button"
                  disabled={workflowPending}
                  onClick={() => {
                    setCancelAwaitingError(null);
                    setCancelAwaitingReason("");
                    setCancelAwaitingOpen(true);
                  }}
                  className="h-10 rounded-lg border border-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-[var(--tlkv-red)] disabled:opacity-40"
                >
                  Hủy yêu cầu
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium"
              >
                Đóng
              </button>
            </div>
          }
        >
          {detailLoading || !detail ? (
            <p className="text-[13px] text-[var(--tlkv-muted)]">Đang tải chi tiết...</p>
          ) : (
            <div
              className={`grid gap-4 ${
                isBuyInMeltWorkflow(detail) || detail.workflowStatus === "COMPLETED"
                  ? "lg:grid-cols-[minmax(0,1fr)_300px]"
                  : ""
              }`}
            >
              <div className="space-y-4">
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setDetailTab("overview")}
                    className={`h-8 rounded-lg px-2.5 text-[11px] font-semibold ${
                      detailTab === "overview"
                        ? "bg-[var(--tlkv-red-soft)] text-[var(--tlkv-red)]"
                        : "border border-[var(--tlkv-line)] text-[var(--tlkv-muted)]"
                    }`}
                  >
                    Chi tiết
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailTab("docs")}
                    className={`h-8 rounded-lg px-2.5 text-[11px] font-semibold ${
                      detailTab === "docs"
                        ? "bg-[var(--tlkv-red-soft)] text-[var(--tlkv-red)]"
                        : "border border-[var(--tlkv-line)] text-[var(--tlkv-muted)]"
                    }`}
                  >
                    Tài liệu ({detail.attachments?.length ?? 0})
                  </button>
                  <BuyLabelPrintButton buy={detail} />
                </div>

                {detailTab === "docs" ? (
                  <BuyAttachmentsPanel
                    buy={detail}
                    onUpdated={(next) => {
                      setDetail(next);
                    }}
                  />
                ) : (
                  <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <p className="text-[13px] font-semibold">{detail.customerName}</p>
                    <p className="text-[12px] text-[var(--tlkv-muted)]">
                      {formatPhoneDisplay(detail.customerPhone)}
                      {detail.customerNo ? ` · ${detail.customerNo}` : ""}
                    </p>
                  </div>
                  <div className="text-[13px] sm:text-right">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${paymentStatusBadgeClass(detail.paymentStatus)}`}
                    >
                      {paymentStatusLabel(detail.paymentStatus)}
                    </span>
                    <p className="mt-1 text-[12px] text-[var(--tlkv-muted)]">
                      {detail.completedAt ? formatViDateTime(detail.completedAt) : "Đang xử lý"}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[13px] sm:grid-cols-4">
                  <DebtChip label="Tổng" value={formatDong(detail.totalDong)} />
                  <DebtChip label="Đã trả" value={formatDong(detail.paidDong)} />
                  <DebtChip label="Còn trả" value={formatDong(detail.remainingDong)} />
                  <DebtChip
                    label="Hẹn trả"
                    value={detail.dueDate ? formatViDate(detail.dueDate) : "-"}
                  />
                </div>

                <div>
                  <h3 className="text-[13px] font-semibold">Hàng mua</h3>
                  <table className="mt-1 w-full text-left text-[12px]">
                    <thead className="text-[11px] text-[var(--tlkv-muted)]">
                      <tr className="border-b border-[var(--tlkv-line)]">
                        <th className="py-1.5 font-medium">Tên</th>
                        <th className="py-1.5 font-medium">Brand</th>
                        <th className="py-1.5 font-medium">SL</th>
                        <th className="py-1.5 font-medium">Trước</th>
                        <th className="py-1.5 font-medium">Sau</th>
                        <th className="py-1.5 text-right font-medium">Tiền</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.items.map((item) => (
                        <tr key={item.id} className="border-b border-[var(--tlkv-line)]">
                          <td className="py-2">
                            {item.productName}
                            {item.isMarketGold ? (
                              <span className="ml-1 text-[10px] text-[var(--tlkv-muted)]">
                                (thị trường)
                              </span>
                            ) : null}
                            {buyItemHasStone(item) ? (
                              <span className="block text-[11px] text-[var(--tlkv-muted)]">
                                Đá {formatStoneDetail(item)} · {formatDong(item.stonePriceDong)}
                              </span>
                            ) : null}
                          </td>
                          <td className="py-2">{item.brandName || "—"}</td>
                          <td className="py-2">{item.quantity}</td>
                          <td className="py-2">
                            {formatChi(
                              item.weightBeforeChi > 0 ? item.weightBeforeChi : item.weightChi,
                            )}
                          </td>
                          <td className="py-2">
                            {item.weightAfterChi != null ? formatChi(item.weightAfterChi) : "—"}
                          </td>
                          <td className="py-2 text-right font-medium">
                            {formatDong(item.totalPriceDong)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {detail.payments.length > 0 ? (
                  <div>
                    <h3 className="text-[13px] font-semibold">Lịch sử trả tiền</h3>
                    <ul className="mt-1 space-y-1 text-[12px]">
                      {detail.payments.map((p) => (
                        <li
                          key={p.id}
                          className="flex flex-wrap justify-between gap-2 border-b border-[var(--tlkv-line)] py-1.5"
                        >
                          <span>
                            {formatViDateTime(p.paidAt)} · {paymentMethodLabel(p.paymentMethod)}
                            {receiveAccountKindLabel(p.receiveAccountKind)
                              ? ` · ${receiveAccountKindLabel(p.receiveAccountKind)}`
                              : ""}
                            {p.actorEmail ? (
                              <span className="text-[var(--tlkv-muted)]"> · {p.actorEmail}</span>
                            ) : null}
                          </span>
                          <span className="font-medium">{formatDong(p.amountDong)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {detail.status === "COMPLETED" || detail.workflowStatus === "COMPLETED" ? (
                  detail.remainingDong > 0 ? (
                    <div className="rounded-[12px] border border-[var(--tlkv-line)] p-3">
                      <h3 className="text-[13px] font-semibold">Trả thêm cho khách</h3>
                      <div className="mt-2 grid gap-2 sm:grid-cols-3">
                        <Field label="Số tiền (VND)">
                          <DongInput
                            value={collectAmount > 0 ? String(collectAmount) : ""}
                            onValueChange={(digits) =>
                              setCollectAmount(digits ? Number(digits) : 0)
                            }
                            className={purchaseInputClass}
                          />
                        </Field>
                        <Field label="Hình thức">
                          <select
                            value={collectMethod}
                            onChange={(e) => setCollectMethod(e.target.value as PaymentMethod)}
                            className={purchaseInputClass}
                          >
                            <option value="CASH">Tiền mặt</option>
                            <option value="TRANSFER">Chuyển khoản</option>
                            <option value="CARD">Thẻ</option>
                          </select>
                        </Field>
                        <Field label="Ngày hẹn (nếu còn)">
                          <input
                            type="date"
                            value={collectDue}
                            onChange={(e) => setCollectDue(e.target.value)}
                            className={purchaseInputClass}
                          />
                        </Field>
                      </div>
                      {collectMethod === "TRANSFER" ? (
                        <div className="mt-2 grid gap-2 sm:grid-cols-2">
                          <Field label="Loại TK khách">
                            <select
                              value={collectAccountKind}
                              onChange={(e) =>
                                setCollectAccountKind(
                                  e.target.value as "" | "COMPANY" | "PERSONAL",
                                )
                              }
                              className={purchaseInputClass}
                            >
                              <option value="">Chọn…</option>
                              <option value="COMPANY">Công ty</option>
                              <option value="PERSONAL">Cá nhân</option>
                            </select>
                          </Field>
                          {collectAccountKind === "PERSONAL" ? (
                            <Field label="TK cá nhân">
                              <select
                                value={collectAccountNote}
                                onChange={(e) => setCollectAccountNote(e.target.value)}
                                className={purchaseInputClass}
                              >
                                <option value="">Chọn TK cá nhân…</option>
                                {PERSONAL_TRANSFER_NOTES.map((note) => (
                                  <option key={note} value={note}>
                                    {note}
                                  </option>
                                ))}
                              </select>
                            </Field>
                          ) : null}
                        </div>
                      ) : null}
                      <button
                        type="button"
                        disabled={collectPending || collectAmount <= 0}
                        onClick={() => void onCollectPayment()}
                        className="mt-3 h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[12px] font-semibold text-white disabled:opacity-40"
                      >
                        {collectPending ? "Đang ghi..." : "Ghi trả thêm"}
                      </button>
                    </div>
                  ) : (
                    <p className="text-[12px] font-medium text-[var(--tlkv-green)]">
                      Đã trả đủ cho khách trên phiếu này.
                    </p>
                  )
                ) : (
                  <p className="text-[12px] text-[var(--tlkv-muted)]">
                    Thanh toán / nhập kho ghi nhận khi xác nhận hóa đơn → Phiếu 02 (điểm hoàn thành).
                  </p>
                )}
                  </>
                )}
              </div>

              {isBuyInMeltWorkflow(detail) ||
              detail.workflowStatus === "COMPLETED" ||
              detail.status === "COMPLETED" ? (
                <BuyWorkflowPanel
                  buy={detail}
                  pending={workflowPending}
                  uploadPending={uploadPending}
                  employeeFundEnabled={employeeFundEnabled}
                  fundCanConfirmInvoice={fundCanConfirmInvoice}
                  fundRequestCode={fundRequestCode}
                  fundRequestStatus={fundRequestStatus}
                  fundStatusMessage={fundStatusMessage}
                  onIssueFundSlip={() => void onIssueFundSlip()}
                  onReprintFundSlip={() => void onReprintFundSlip()}
                  onCheckFundStatus={() => void refreshFundStatus(detail.id)}
                  onIssueCommitment={() =>
                    void runWorkflow(
                      () =>
                        issueMeltCommitment({
                          buyId: detail.id,
                          idempotencyKey: workflowKey.current || undefined,
                        }),
                      { print: "commitment", successTitle: "Đã tạo phiếu cam kết nấu" },
                    )
                  }
                  onStartMelt={() =>
                    void runWorkflow(
                      () =>
                        startBuyMelting({
                          buyId: detail.id,
                          idempotencyKey: workflowKey.current || undefined,
                        }),
                      { successTitle: "Đã chuyển sang nấu vàng" },
                    )
                  }
                  onSetWeights={(items: MeltWeightItemPayload[]) =>
                    void runWorkflow(
                      () =>
                        setBuyMeltWeights({
                          buyId: detail.id,
                          items,
                          idempotencyKey: workflowKey.current || undefined,
                        }),
                      { successTitle: "Đã lưu khối lượng sau nấu" },
                    )
                  }
                  onSetStone={(items: BuyStoneItemPayload[]) =>
                    runWorkflow(
                      () =>
                        setBuyStone({
                          buyId: detail.id,
                          items,
                          idempotencyKey: workflowKey.current || undefined,
                        }),
                      { successTitle: "Đã lưu thông tin đá" },
                    )
                  }
                  onUploadFile={(file, docKind) => onUploadWorkflowFile(file, docKind)}
                  onConfirmAgree={() =>
                    void runWorkflow(
                      () =>
                        confirmBuyMelt({
                          buyId: detail.id,
                          agree: true,
                          idempotencyKey: workflowKey.current || undefined,
                          paymentMethod: detail.paymentMethod as PaymentMethod,
                          dueDate: detail.dueDate,
                        }),
                      {
                        successTitle: "Đã đồng ý — tạo hóa đơn mua",
                      },
                    )
                  }
                  onConfirmCancel={() =>
                    void runWorkflow(
                      () =>
                        confirmBuyMelt({
                          buyId: detail.id,
                          agree: false,
                          idempotencyKey: workflowKey.current || undefined,
                        }),
                      { successTitle: "Đã hủy giao dịch theo yêu cầu khách" },
                    )
                  }
                  onConfirmInvoice={() =>
                    void runWorkflow(
                      () =>
                        confirmBuyInvoiceAndComplete({
                          buyId: detail.id,
                          idempotencyKey: workflowKey.current || undefined,
                        }),
                      {
                        print: "form02",
                        successTitle: "Đã hoàn thành — Phiếu 02 + ghi nhận kho / dòng tiền",
                      },
                    )
                  }
                  onComplete={() =>
                    void runWorkflow(
                      () =>
                        completeBuyMelt({
                          buyId: detail.id,
                          idempotencyKey: workflowKey.current || undefined,
                        }),
                      {
                        successTitle: "Đã hoàn thành — ghi nhận kho / dòng tiền",
                      },
                    )
                  }
                  onPrintCommitment={() => printDocument("commitment")}
                  onPrintForm02={() => printDocument("form02")}
                  onPrintInvoice={() => printDocument("invoice")}
                />
              ) : null}
            </div>
          )}
        </Modal>
      )}

      {ycPrintRow ? (
        <YcPrintPreviewOverlay request={ycPrintRow} onClose={() => setYcPrintRow(null)} />
      ) : null}

      {cancelAwaitingOpen && detail ? (
        <Modal
          title={`Hủy ${detail.buyNo}`}
          onClose={() => {
            if (!workflowPending) {
              setCancelAwaitingOpen(false);
              setCancelAwaitingError(null);
            }
          }}
          footer={
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={workflowPending}
                onClick={() => {
                  setCancelAwaitingOpen(false);
                  setCancelAwaitingError(null);
                }}
                className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium disabled:opacity-40"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={workflowPending}
                onClick={() => void onConfirmCancelAwaiting()}
                className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white disabled:opacity-40"
              >
                Xác nhận hủy
              </button>
            </div>
          }
        >
          <label className="block text-[12px] font-medium text-[var(--tlkv-muted)]">
            Lý do hủy (bắt buộc)
            <textarea
              value={cancelAwaitingReason}
              onChange={(e) => setCancelAwaitingReason(e.target.value)}
              rows={3}
              className="mt-1 w-full rounded-lg border border-[var(--tlkv-line)] px-3 py-2 text-[13px] text-[var(--tlkv-text)]"
              placeholder="Nhập lý do hủy đơn chờ thanh toán"
            />
          </label>
          {cancelAwaitingError ? (
            <p className="mt-2 text-[12px] text-[var(--tlkv-red)]">{cancelAwaitingError}</p>
          ) : null}
        </Modal>
      ) : null}

      {alert ? (
        <ResultAlert
          alert={alert}
          onClose={() => {
            setAlert(null);
            if (detail?.id) {
              void (async () => {
                try {
                  const refreshed = await getBuy(detail.id);
                  setDetail(refreshed);
                  if (
                    employeeFundEnabled &&
                    (refreshed.workflowStatus === "INVOICE_ISSUED" ||
                      refreshed.workflowStatus === "FORM02_READY")
                  ) {
                    await refreshFundStatus(refreshed.id);
                  }
                  await reloadAwaitingFundList();
                } catch {
                  /* keep current detail */
                }
              })();
            } else {
              void reloadAwaitingFundList();
            }
          }}
        />
      ) : null}

      {detail ? (
        <div className="hidden print:block">
          {printDoc === "commitment" ? (
            <MeltCommitmentDocument buy={detail} />
          ) : printDoc === "form02" ? (
            <Form02Document buy={detail} />
          ) : (
            <PurchaseVoucherDocument buy={detail} />
          )}
        </div>
      ) : null}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-[12px]">
      <span className="text-[var(--tlkv-muted)]">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

function PreviewRow({
  label,
  value,
  strong,
  accent,
}: {
  label: string;
  value: string;
  strong?: boolean;
  accent?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-0.5">
      <span className="text-[var(--tlkv-muted)]">{label}</span>
      <span
        className={
          accent
            ? "font-semibold text-[var(--tlkv-red)]"
            : strong
              ? "font-semibold"
              : "font-medium"
        }
      >
        {value}
      </span>
    </div>
  );
}

function DebtChip({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[var(--tlkv-line)] px-2.5 py-2">
      <p className="text-[10px] text-[var(--tlkv-muted)]">{label}</p>
      <p className="mt-0.5 text-[12px] font-semibold">{value}</p>
    </div>
  );
}
