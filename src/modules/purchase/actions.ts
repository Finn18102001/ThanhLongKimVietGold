"use server";

import { revalidatePath } from "next/cache";
import {
  actionFail,
  formatActionError,
  runAction,
  type ActionResult,
} from "@/shared/lib/action-result";
import { createServerSupabase } from "@/shared/supabase/server";
import type {
  BuyAttachment,
  BuyAttachmentDocKind,
  BuyAwaitingFundList,
  BuyAwaitingFundRow,
  BuyDetail,
  BuyDetailItem,
  BuyItemPayload,
  BuyListPage,
  BuyListRow,
  BuyPaymentRow,
  BuyStatus,
  BuyStoneItemPayload,
  BuyWorkflowStatus,
  CollectBuyPaymentResult,
  CompleteBuyResult,
  CompleteExchangeResult,
  DebtSummary,
  ExchangeBuyLineInput,
  ExchangeSellLineInput,
  MarketGoldRef,
  MeltWeightItemPayload,
  PaymentMethod,
} from "./types";

function asNumber(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value !== "") return Number(value);
  return 0;
}

function asWorkflowStatus(value: unknown, fallback: BuyWorkflowStatus): BuyWorkflowStatus | string {
  if (typeof value === "string" && value) return value;
  return fallback;
}

function asBuyStatus(value: unknown, fallback: BuyStatus): BuyStatus | string {
  if (typeof value === "string" && value) return value;
  return fallback;
}

function mapWorkflowFields(row: Record<string, unknown>, completedAt: string | null) {
  const status = asBuyStatus(
    row.status ?? row.buyStatus,
    completedAt ? "COMPLETED" : "PROCESSING",
  );
  const workflowFallback: BuyWorkflowStatus =
    status === "COMPLETED"
      ? "COMPLETED"
      : status === "CANCELLED" || status === "VOIDED"
        ? "CANCELLED"
        : "INTAKE";
  return {
    status,
    workflowStatus: asWorkflowStatus(
      row.workflowStatus ?? row.workflow_status,
      workflowFallback,
    ),
    meltCommitmentNo:
      (row.meltCommitmentNo as string | null) ??
      (row.melt_commitment_no as string | null) ??
      null,
    form02No: (row.form02No as string | null) ?? (row.form02_no as string | null) ?? null,
    meltingStartedAt:
      (row.meltingStartedAt as string | null) ??
      (row.melting_started_at as string | null) ??
      null,
    attachmentPdfPath:
      (row.attachmentPdfPath as string | null) ??
      (row.attachment_pdf_path as string | null) ??
      null,
  };
}

function mapBuyListRow(row: Record<string, unknown>): BuyListRow {
  const completedAt = (row.completedAt as string | null) ?? null;
  return {
    id: String(row.id),
    buyNo: String(row.buyNo ?? ""),
    customerId: String(row.customerId ?? ""),
    customerName: String(row.customerName ?? ""),
    customerPhone: String(row.customerPhone ?? ""),
    totalDong: asNumber(row.totalDong),
    paidDong: asNumber(row.paidDong),
    remainingDong: asNumber(row.remainingDong),
    paymentStatus: String(row.paymentStatus ?? "UNPAID"),
    paymentMethod: String(row.paymentMethod ?? "CASH"),
    dueDate: (row.dueDate as string | null) ?? null,
    actorEmail: String(row.actorEmail ?? ""),
    completedAt,
    note: (row.note as string | null) ?? null,
    ...mapWorkflowFields(row, completedAt),
  };
}

function mapBuyDetailItem(item: Record<string, unknown>): BuyDetailItem {
  const weightChi = asNumber(item.weightChi ?? item.weight_chi);
  const weightBefore =
    item.weightBeforeChi != null || item.weight_before_chi != null
      ? asNumber(item.weightBeforeChi ?? item.weight_before_chi)
      : weightChi;
  const afterRaw = item.weightAfterChi ?? item.weight_after_chi;
  const quantity = asNumber(item.quantity);
  const totalPriceDong = asNumber(item.totalPriceDong ?? item.total_price_dong);
  const stonePriceDong = asNumber(item.stonePriceDong ?? item.stone_price_dong ?? 0);
  const goldRaw = item.goldAmountDong ?? item.gold_amount_dong;
  return {
    id: String(item.id),
    skuId: item.skuId != null ? String(item.skuId) : item.sku_id != null ? String(item.sku_id) : null,
    productName: String(item.productName ?? item.product_name ?? ""),
    goldType: (item.goldType as string | null) ?? (item.gold_type as string | null) ?? null,
    goldAge: (item.goldAge as string | null) ?? (item.gold_age as string | null) ?? null,
    brandId:
      item.brandId != null
        ? String(item.brandId)
        : item.brand_id != null
          ? String(item.brand_id)
          : null,
    brandName: (item.brandName as string | null) ?? (item.brand_name as string | null) ?? null,
    quantity,
    weightChi,
    weightBeforeChi: weightBefore,
    weightAfterChi: afterRaw == null || afterRaw === "" ? null : asNumber(afterRaw),
    unitPriceDong: asNumber(item.unitPriceDong ?? item.unit_price_dong),
    totalPriceDong,
    isMarketGold: Boolean(item.isMarketGold ?? item.is_market_gold),
    priceException: Boolean(item.priceException ?? item.price_exception),
    stoneWeightChi: asNumber(item.stoneWeightChi ?? item.stone_weight_chi ?? 0),
    stoneQuantity: asNumber(item.stoneQuantity ?? item.stone_quantity ?? 0),
    stoneUnitPriceDong: asNumber(item.stoneUnitPriceDong ?? item.stone_unit_price_dong ?? 0),
    stonePriceDong,
    goldAmountDong: goldRaw == null ? totalPriceDong - stonePriceDong * quantity : asNumber(goldRaw),
  };
}

function mapBuyAttachment(row: Record<string, unknown>): BuyAttachment {
  return {
    id: String(row.id),
    storagePath: String(row.storagePath ?? row.storage_path ?? ""),
    fileName: String(row.fileName ?? row.file_name ?? ""),
    mimeType: String(row.mimeType ?? row.mime_type ?? ""),
    byteSize:
      row.byteSize != null || row.byte_size != null
        ? asNumber(row.byteSize ?? row.byte_size)
        : null,
    docKind: String(row.docKind ?? row.doc_kind ?? "RELATED"),
    actorEmail: String(row.actorEmail ?? row.actor_email ?? ""),
    createdAt: String(row.createdAt ?? row.created_at ?? ""),
  };
}

/**
 * Creates a PROCESSING buy intake (melt workflow entry).
 * Same args as former pos_complete_buy; does not complete stock-in.
 * Catalog items: BE enforces ±300k vs reference_price_dong_per_chi (sell / chỉ).
 * Market gold (`is_market_gold`): UI sends reference 0; BE skips ±300k for market.
 */
export async function completeBuy(input: {
  customerId: string;
  paymentMethod: PaymentMethod;
  items: BuyItemPayload[];
  note?: string | null;
  paidDong?: number | null;
  dueDate?: string | null;
  approvePriceException?: boolean;
  priceExceptionReason?: string | null;
  bankAccount?: string | null;
  bankAccountHolder?: string | null;
  receiveAccountKind?: "COMPANY" | "PERSONAL" | null;
  receiveAccountNote?: string | null;
  /** P13: khoản thu thêm — server chỉ chấp nhận khi có dòng market gold. */
  charges?: Array<{ name: string; amount_dong: number; reason?: string }>;
  buyback?: { invoice_no: string; voucher_id: string } | null;
  idempotencyKey?: string;
}): Promise<ActionResult<CompleteBuyResult>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_create_buy_intake", {
      p_idempotency_key: input.idempotencyKey || crypto.randomUUID(),
      p_customer_id: input.customerId,
      p_payment_method: input.paymentMethod,
      p_items: input.items,
      p_note: input.note || null,
      p_paid_dong: input.paidDong ?? null,
      p_due_date: input.dueDate || null,
      p_approve_price_exception: input.approvePriceException ?? false,
      p_price_exception_reason: input.priceExceptionReason || null,
      p_bank_account: input.bankAccount?.trim() || null,
      p_bank_account_holder: input.bankAccountHolder?.trim() || null,
      p_receive_account_kind: input.receiveAccountKind || null,
      p_receive_account_note: input.receiveAccountNote || null,
      p_charges: input.charges ?? [],
      p_buyback: input.buyback ?? null,
    });
    if (error) throw new Error(error.message);

    const raw = data as Record<string, unknown>;
    const buyId = String(raw.buyId ?? raw.buy_id ?? "");
    const classedLines = input.items.filter((item) => item.is_market_gold && item.market_class);
    if (buyId && classedLines.length > 0) {
      // Display grouping only: on failure the sell grid derives the group from tuổi vàng,
      // so a failure here must never turn the committed buy into an error.
      try {
        await supabase.rpc("pos_set_market_gold_class", { p_buy_id: buyId, p_lines: classedLines });
      } catch {
        // ignore
      }
    }

    revalidatePath("/purchase");
    revalidatePath("/inventory");
    revalidatePath("/customers");
    revalidatePath("/pos");

    return {
      buyId,
      buyNo: String(raw.buyNo ?? raw.buy_no ?? ""),
      totalDong: asNumber(raw.totalDong ?? raw.total_dong),
      paidDong: asNumber(raw.paidDong ?? raw.paid_dong),
      remainingDong: asNumber(raw.remainingDong ?? raw.remaining_dong),
      paymentStatus: String(raw.paymentStatus ?? raw.payment_status ?? "UNPAID"),
      dueDate: (raw.dueDate as string | null) ?? (raw.due_date as string | null) ?? null,
      customerId: String(raw.customerId ?? raw.customer_id ?? input.customerId),
    };
  }, "Không tạo được giao dịch mua.");
}

export async function issueMeltCommitment(input: {
  buyId: string;
  idempotencyKey?: string;
}): Promise<ActionResult<BuyDetail>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { error } = await supabase.rpc("pos_issue_melt_commitment", {
      p_buy_id: input.buyId,
      p_idempotency_key: input.idempotencyKey || crypto.randomUUID(),
    });
    if (error) throw new Error(error.message);
    revalidatePath("/purchase");
    return getBuy(input.buyId);
  }, "Không lập được cam kết nấu.");
}

/**
 * Skip melt/purity → `AWAITING_CONFIRM` via `pos_buy_skip_melt`.
 * BE only allows skip when no line has `is_market_gold` (catalog in stock OK).
 * See `skip-melt-eligibility.ts`.
 */
export async function skipBuyMelt(input: {
  buyId: string;
  idempotencyKey?: string;
}): Promise<ActionResult<BuyDetail>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { error } = await supabase.rpc("pos_buy_skip_melt", {
      p_buy_id: input.buyId,
      p_idempotency_key: input.idempotencyKey || crypto.randomUUID(),
    });
    if (error) throw new Error(error.message);
    revalidatePath("/purchase");
    return getBuy(input.buyId);
  }, "Không bỏ qua bước nấu được.");
}

export async function startBuyMelting(input: {
  buyId: string;
  idempotencyKey?: string;
}): Promise<ActionResult<BuyDetail>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { error } = await supabase.rpc("pos_start_buy_melting", {
      p_buy_id: input.buyId,
      p_idempotency_key: input.idempotencyKey || crypto.randomUUID(),
    });
    if (error) throw new Error(error.message);
    revalidatePath("/purchase");
    return getBuy(input.buyId);
  }, "Không bắt đầu nấu được.");
}

export async function setBuyMeltWeights(input: {
  buyId: string;
  items: MeltWeightItemPayload[];
  idempotencyKey?: string;
}): Promise<ActionResult<BuyDetail>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { error } = await supabase.rpc("pos_set_buy_melt_weights", {
      p_buy_id: input.buyId,
      p_items: input.items,
      p_idempotency_key: input.idempotencyKey || crypto.randomUUID(),
    });
    if (error) throw new Error(error.message);
    revalidatePath("/purchase");
    return getBuy(input.buyId);
  }, "Không lưu được khối lượng sau nấu.");
}

/**
 * Sửa trọng lượng đá + số lượng đá ở bước upload phiếu kiểm tra hàm lượng (WEIGHT_ENTERED).
 * Đơn giá đá không đổi; server tính lại thành tiền đá = đơn giá × số lượng mới và tổng phiếu.
 */
export async function setBuyStone(input: {
  buyId: string;
  items: BuyStoneItemPayload[];
  idempotencyKey?: string;
}): Promise<ActionResult<BuyDetail>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { error } = await supabase.rpc("pos_set_buy_stone", {
      p_buy_id: input.buyId,
      p_items: input.items,
      p_idempotency_key: input.idempotencyKey || crypto.randomUUID(),
    });
    if (error) throw new Error(error.message);
    revalidatePath("/purchase");
    return getBuy(input.buyId);
  }, "Không lưu được thông tin đá.");
}

/**
 * Customer confirm: agree → INVOICE_ISSUED (no stock/cash yet);
 * disagree → CANCELLED + rollback temp data.
 */
export async function confirmBuyMelt(input: {
  buyId: string;
  agree: boolean;
  idempotencyKey?: string;
  paymentMethod?: PaymentMethod | null;
  paidDong?: number | null;
  dueDate?: string | null;
}): Promise<ActionResult<BuyDetail>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const payload: Record<string, unknown> = {
      p_buy_id: input.buyId,
      p_agree: input.agree,
      p_idempotency_key: input.idempotencyKey || crypto.randomUUID(),
    };
    if (input.paymentMethod != null) payload.p_payment_method = input.paymentMethod;
    if (input.paidDong != null && input.paidDong > 0) payload.p_paid_dong = input.paidDong;
    if (input.dueDate != null) payload.p_due_date = input.dueDate;

    const { error } = await supabase.rpc("pos_confirm_buy_melt", payload);
    if (error) throw new Error(error.message);
    revalidatePath("/purchase");
    revalidatePath("/invoices");
    return getBuy(input.buyId);
  }, "Không xác nhận nấu được.");
}

/** After invoice step: confirm → FORM02_READY (+ form02_no). Print not required. */
export async function confirmBuyInvoice(input: {
  buyId: string;
  idempotencyKey?: string;
}): Promise<ActionResult<BuyDetail>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { error } = await supabase.rpc("pos_confirm_buy_invoice", {
      p_buy_id: input.buyId,
      p_idempotency_key: input.idempotencyKey || crypto.randomUUID(),
    });
    if (error) throw new Error(error.message);
    revalidatePath("/purchase");
    revalidatePath("/invoices");
    return getBuy(input.buyId);
  }, "Không xác nhận hóa đơn mua được.");
}

/** Form 02 done → COMPLETED + stock + cash + payable. */
export async function completeBuyMelt(input: {
  buyId: string;
  idempotencyKey?: string;
}): Promise<ActionResult<BuyDetail>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { error } = await supabase.rpc("pos_complete_buy_melt", {
      p_buy_id: input.buyId,
      p_idempotency_key: input.idempotencyKey || crypto.randomUUID(),
    });
    if (error) throw new Error(error.message);
    revalidatePath("/inventory");
    revalidatePath("/customers");
    revalidatePath("/invoices");
    return getBuy(input.buyId);
  }, "Không hoàn tất phiếu mua được.");
}

/**
 * Step 7 completion point: Xác nhận hóa đơn → mint Phiếu 02 → COMPLETED
 * (stock IN + cash/payable). Same BE RPCs as before; no separate “Hoàn tất” step.
 * Idempotency keys are distinct so a partial success can resume via completeBuyMelt.
 */
function mapBuyAwaitingFundRow(raw: Record<string, unknown>): BuyAwaitingFundRow {
  return {
    buyId: String(raw.buyId ?? ""),
    buyNo: String(raw.buyNo ?? ""),
    customerId: raw.customerId ? String(raw.customerId) : null,
    customerName: raw.customerName ? String(raw.customerName) : null,
    customerPhone: raw.customerPhone ? String(raw.customerPhone) : null,
    totalDong: asNumber(raw.totalDong),
    intendedPaidDong:
      raw.intendedPaidDong != null && raw.intendedPaidDong !== ""
        ? asNumber(raw.intendedPaidDong)
        : null,
    paymentMethod: raw.paymentMethod ? String(raw.paymentMethod) : null,
    workflowStatus: asWorkflowStatus(raw.workflowStatus, "INVOICE_ISSUED"),
    status: asBuyStatus(raw.status, "PROCESSING"),
    actorEmail: raw.actorEmail ? String(raw.actorEmail) : null,
    createdAt: raw.createdAt ? String(raw.createdAt) : null,
    requestId: raw.requestId ? String(raw.requestId) : null,
    requestCode: raw.requestCode ? String(raw.requestCode) : null,
    requestStatus: raw.requestStatus ? String(raw.requestStatus) : null,
    requestAmountDong:
      raw.requestAmountDong != null && raw.requestAmountDong !== ""
        ? asNumber(raw.requestAmountDong)
        : null,
    cashAccountCode: raw.cashAccountCode ? String(raw.cashAccountCode) : null,
    itemCount: asNumber(raw.itemCount),
    fundPhase: String(raw.fundPhase ?? "NEED_ISSUE"),
    canCompleteForm02: Boolean(raw.canCompleteForm02),
  };
}

/** P10 M1: đơn mua chờ QT / chờ Phiếu 02 (Flag ON). */
export async function listBuysAwaitingFund(input?: {
  limit?: number;
  offset?: number;
}): Promise<BuyAwaitingFundList> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_list_buys_awaiting_fund", {
    p_limit: input?.limit ?? 50,
    p_offset: input?.offset ?? 0,
  });
  if (error) throw new Error(error.message);
  const row = (data ?? {}) as Record<string, unknown>;
  return {
    items: ((row.items as Record<string, unknown>[]) ?? []).map(mapBuyAwaitingFundRow),
    total: asNumber(row.total),
    seesAll: Boolean(row.seesAll),
  };
}

export async function refreshBuysAwaitingFund(input?: {
  limit?: number;
  offset?: number;
}): Promise<ActionResult<BuyAwaitingFundList>> {
  return runAction(
    () => listBuysAwaitingFund(input),
    "Không tải được đơn mua đang chờ xác nhận.",
  );
}

/** P10 Flag ON: QV in phiếu → tạo YC-CHI PENDING (idempotent). */
export async function issueBuyFundRequest(buyId: string): Promise<
  ActionResult<{
    requestId: string;
    code: string;
    status: string;
    amountDong: number;
    alreadyExists: boolean;
    buyNo: string;
  }>
> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_buy_issue_fund_request", {
      p_buy_id: buyId,
    });
    if (error) throw new Error(error.message);
    const row = (data ?? {}) as Record<string, unknown>;
    const requestId = String(row.id ?? "");
    if (!requestId) throw new Error("Không nhận được mã YC-CHI.");
    // P10 §5.3: sau In phiếu YC-CHI → phiếu mua UNPAID đến khi QT confirm.
    await supabase.rpc("pos_employee_fund_mark_awaiting_payment", {
      p_source_type: "buy",
      p_source_id: buyId,
    });
    revalidatePath("/purchase");
    return {
      requestId,
      code: String(row.code ?? ""),
      status: String(row.status ?? "PENDING"),
      amountDong: Number(row.amountDong ?? 0),
      alreadyExists: Boolean(row.alreadyExists),
      buyNo: String(row.buyNo ?? ""),
    };
  }, "Không phát hành phiếu YC-CHI được.");
}

/** Load YC row for A4 print after issue (server action; QV gold OK). */
export async function loadBuyFundRequestForPrint(
  requestId: string,
): Promise<ActionResult<import("@/modules/fund-cash/types").CashRequestRow>> {
  return runAction(async () => {
    const { getCashRequest } = await import("@/modules/fund-cash/query");
    return getCashRequest(requestId);
  }, "Không tải phiếu YC để in được.");
}

/** Load YC-CHI theo phiếu mua (in lại từ list chờ). */
export async function loadBuyFundRequestForPrintByBuy(
  buyId: string,
): Promise<ActionResult<import("@/modules/fund-cash/types").CashRequestRow>> {
  return runAction(async () => {
    const { getCashRequestBySource } = await import("@/modules/fund-cash/query");
    return getCashRequestBySource({
      sourceType: "buy",
      sourceId: buyId,
      kind: "CHI",
    });
  }, "Không tải phiếu YC-CHI để in được.");
}

/** P10 Flag ON: poll YC-CHI — enable «Xác nhận HĐ → Phiếu 02» khi CONFIRMED. */
export async function checkBuyFundRequestStatus(buyId: string): Promise<
  ActionResult<{
    requestCode: string | null;
    requestStatus: string | null;
    canConfirmInvoice: boolean;
    fundFlagOn: boolean;
  }>
> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_buy_fund_request_status", {
      p_buy_id: buyId,
    });
    if (error) throw new Error(error.message);
    const row = (data ?? {}) as Record<string, unknown>;
    return {
      requestCode: row.requestCode ? String(row.requestCode) : null,
      requestStatus: row.requestStatus ? String(row.requestStatus) : null,
      canConfirmInvoice: Boolean(row.canConfirmInvoice),
      fundFlagOn: Boolean(row.fundFlagOn),
    };
  }, "Không kiểm tra trạng thái YC được.");
}

export async function confirmBuyInvoiceAndComplete(input: {
  buyId: string;
  idempotencyKey?: string;
}): Promise<ActionResult<BuyDetail>> {
  return runAction(async () => {
    const base = input.idempotencyKey || crypto.randomUUID();
    const supabase = await createServerSupabase();
    const { error: confirmError } = await supabase.rpc("pos_confirm_buy_invoice", {
      p_buy_id: input.buyId,
      p_idempotency_key: `${base}:form02`,
    });
    if (confirmError) throw new Error(confirmError.message);

    const { error: completeError } = await supabase.rpc("pos_complete_buy_melt", {
      p_buy_id: input.buyId,
      p_idempotency_key: `${base}:complete`,
    });
    if (completeError) {
      revalidatePath("/purchase");
      revalidatePath("/invoices");
      throw new Error(completeError.message);
    }

    revalidatePath("/inventory");
    revalidatePath("/customers");
    revalidatePath("/invoices");
    return getBuy(input.buyId);
  }, "Không xác nhận hóa đơn / hoàn tất phiếu mua được.");
}

const BUY_PDF_BUCKET = "buy-attachments";

const ALLOWED_UPLOAD_MIME = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "application/octet-stream",
]);

/**
 * Upload PDF (kept as PDF) or image (prefer WebP from client optimize).
 * Inserts a new attachment row — never deletes prior files on failure/replace.
 */
export async function uploadBuyFile(
  formData: FormData,
): Promise<ActionResult<BuyDetail>> {
  try {
    const buyId = String(formData.get("buyId") || "").trim();
    const docKindRaw = String(formData.get("docKind") || "RELATED").trim().toUpperCase();
    const docKind = docKindRaw as BuyAttachmentDocKind;
    const rawFile = formData.get("file");
    if (!buyId) return actionFail("Thiếu mã phiếu mua");
    if (!["PURITY_TEST", "RELATED", "SIGNED_PDF"].includes(docKind)) {
      return actionFail("Loại tài liệu không hợp lệ");
    }
    if (!rawFile || typeof rawFile === "string") {
      return actionFail("Không có file");
    }
    const file = rawFile as File;
    const fileSize = typeof file.size === "number" ? file.size : 0;
    if (fileSize <= 0) return actionFail("File trống");
    if (fileSize > 10 * 1024 * 1024) {
      return actionFail("File tối đa 10MB");
    }

    let mime = String(file.type || "").toLowerCase();
    const name = (file.name || "file").replace(/[^\w.\-() ]+/g, "_");
    const ext = (/\.([^.]+)$/.exec(name)?.[1] || "").toLowerCase();
    if (!mime || mime === "application/octet-stream") {
      if (ext === "pdf") mime = "application/pdf";
      else if (ext === "webp") mime = "image/webp";
      else if (ext === "png") mime = "image/png";
      else if (ext === "jpg" || ext === "jpeg") mime = "image/jpeg";
    }
    if (!ALLOWED_UPLOAD_MIME.has(mime)) {
      return actionFail("Chỉ chấp nhận PDF hoặc ảnh (JPEG/PNG/WebP)");
    }
    if (mime === "application/pdf" && ext !== "pdf") {
      return actionFail("Tên file PDF phải kết thúc bằng .pdf");
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const stamp = Date.now();
    const storagePath = `${buyId}/${stamp}-${name}`;

    const supabase = await createServerSupabase();
    const { error: uploadError } = await supabase.storage
      .from(BUY_PDF_BUCKET)
      .upload(storagePath, bytes, {
        contentType: mime === "application/octet-stream" ? "application/pdf" : mime,
        upsert: false,
      });
    if (uploadError) return actionFail(uploadError.message, "Không tải được file");

    const { error } = await supabase.rpc("pos_attach_buy_file", {
      p_buy_id: buyId,
      p_storage_path: storagePath,
      p_file_name: name,
      p_mime_type: mime === "application/octet-stream" ? "application/pdf" : mime,
      p_byte_size: bytes.byteLength,
      p_doc_kind: docKind,
      p_idempotency_key: crypto.randomUUID(),
    });
    if (error) {
      return actionFail(error.message, "Không đính kèm được file");
    }

    revalidatePath("/purchase");
    revalidatePath("/invoices");
    return { ok: true, data: await getBuy(buyId) };
  } catch (err) {
    return actionFail(formatActionError(err, "Không tải được file"));
  }
}

/** @deprecated Prefer uploadBuyFile with docKind=SIGNED_PDF */
export async function uploadBuyPdf(
  formData: FormData,
): Promise<ActionResult<BuyDetail>> {
  if (!formData.get("docKind")) formData.set("docKind", "SIGNED_PDF");
  return uploadBuyFile(formData);
}

export async function getBuyPdfSignedUrl(storagePath: string): Promise<string | null> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.storage
    .from(BUY_PDF_BUCKET)
    .createSignedUrl(storagePath, 60 * 10);
  if (error) return null;
  return data.signedUrl;
}

/**
 * Void a COMPLETED customer buy: compensating stock OUT + cash IN reclaim.
 * Actor allow-list enforced by BE (same as invoice void).
 */
export async function voidBuy(input: {
  buyId: string;
  reason: string;
  idempotencyKey?: string;
}): Promise<ActionResult<BuyDetail>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { error } = await supabase.rpc("pos_void_buy", {
      p_buy_id: input.buyId,
      p_reason: input.reason,
      p_idempotency_key: input.idempotencyKey || crypto.randomUUID(),
    });
    if (error) throw new Error(error.message);
    revalidatePath("/purchase");
    revalidatePath("/inventory");
    revalidatePath("/customers");
    revalidatePath("/invoices");
    return getBuy(input.buyId);
  }, "Không hủy được phiếu mua");
}

/** P10: QV hủy phiếu mua UNPAID / Chờ thanh toán (≡ Reject YC, A2; atomic vs QT confirm). */
export async function cancelBuyAwaitingPayment(input: {
  buyId: string;
  reason: string;
}): Promise<ActionResult<BuyDetail>> {
  const reason = input.reason.trim();
  if (reason.length < 3) {
    return actionFail("Phải nhập lý do hủy (tối thiểu 3 ký tự).");
  }
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { error } = await supabase.rpc("pos_buy_cancel_awaiting_payment", {
      p_buy_id: input.buyId,
      p_reason: reason,
    });
    if (error) throw new Error(error.message);
    revalidatePath("/purchase");
    revalidatePath("/invoices");
    revalidatePath("/fund-cash");
    return getBuy(input.buyId);
  }, "Không hủy được phiếu mua chờ thanh toán");
}

export async function collectBuyPayment(input: {
  buyId: string;
  amountDong: number;
  paymentMethod: PaymentMethod;
  note?: string | null;
  idempotencyKey?: string | null;
  dueDate?: string | null;
  receiveAccountKind?: "COMPANY" | "PERSONAL" | null;
  receiveAccountNote?: string | null;
}): Promise<ActionResult<CollectBuyPaymentResult>> {
  if (!Number.isInteger(input.amountDong) || input.amountDong <= 0) {
    return actionFail("Số tiền phải là số nguyên VND > 0");
  }
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_collect_buy_payment", {
      p_buy_id: input.buyId,
      p_amount_dong: input.amountDong,
      p_payment_method: input.paymentMethod,
      p_note: input.note || null,
      p_idempotency_key: input.idempotencyKey || null,
      p_due_date: input.dueDate || null,
      p_receive_account_kind: input.receiveAccountKind || null,
      p_receive_account_note: input.receiveAccountNote || null,
    });
    if (error) throw new Error(error.message);

    revalidatePath("/purchase");
    revalidatePath("/customers");

    const raw = data as Record<string, unknown>;
    return {
      buyId: String(raw.buyId ?? input.buyId),
      buyNo: String(raw.buyNo ?? ""),
      paidDong: asNumber(raw.paidDong),
      remainingDong: asNumber(raw.remainingDong),
      paymentStatus: String(raw.paymentStatus ?? ""),
      dueDate: (raw.dueDate as string | null) ?? null,
    };
  }, "Thu tiền phiếu mua thất bại.");
}

export async function listMarketGoldRefs(): Promise<MarketGoldRef[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_list_market_gold_refs");
  if (error) {
    throw new Error(error.message);
  }
  const rows = (data as Record<string, unknown>[] | null) ?? [];
  return rows.map((row) => ({
    id: String(row.id),
    brand: String(row.brand ?? ""),
    product: String(row.product ?? ""),
    purity: (row.purity as string | null) ?? null,
    buyDong: asNumber(row.buyDong),
    sellDong: asNumber(row.sellDong),
  }));
}

export async function listBuys(input?: {
  limit?: number;
  offset?: number;
  paymentStatus?: string | null;
  q?: string | null;
}): Promise<BuyListPage> {
  const limit = Math.min(Math.max(input?.limit ?? 10, 1), 50);
  const offset = Math.max(input?.offset ?? 0, 0);
  const q = input?.q?.trim() || null;
  const paymentStatus = input?.paymentStatus || null;
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_list_buys", {
    p_limit: limit,
    p_offset: offset,
    p_payment_status: paymentStatus,
    p_q: q,
  });
  if (error) {
    throw new Error(error.message);
  }
  const rows = (Array.isArray(data) ? data : []) as Record<string, unknown>[];
  let items = rows.map(mapBuyListRow);
  const totalRaw = rows[0]?.totalCount ?? rows[0]?.total_count;
  let total =
    totalRaw != null && Number.isFinite(Number(totalRaw))
      ? Number(totalRaw)
      : offset + items.length;

  // P7: OR MSP→SKU→buy_items (only real piece/unit links; no invented history MSP).
  if (q && q.length >= 2 && offset === 0) {
    try {
      const { findSkuIdsByMspQuery } = await import("@/modules/label-print/msp-search");
      const skuIds = await findSkuIdsByMspQuery(q);
      if (skuIds.length > 0) {
        const { data: buyItems, error: buyItemError } = await supabase
          .from("pos_buy_items")
          .select("buy_id")
          .in("sku_id", skuIds)
          .limit(100);
        if (buyItemError) throw new Error(buyItemError.message);
        const buyIds = Array.from(
          new Set((buyItems ?? []).map((row) => String(row.buy_id)).filter(Boolean)),
        );
        const existing = new Set(items.map((row) => row.id));
        const missing = buyIds.filter((id) => !existing.has(id));
        for (const buyId of missing.slice(0, limit)) {
          const detail = await getBuy(buyId);
          if (paymentStatus && detail.paymentStatus !== paymentStatus) continue;
          items = [
            {
              id: detail.id,
              buyNo: detail.buyNo,
              customerId: detail.customerId,
              customerName: detail.customerName,
              customerPhone: detail.customerPhone,
              totalDong: detail.totalDong,
              paidDong: detail.paidDong,
              remainingDong: detail.remainingDong,
              paymentStatus: detail.paymentStatus,
              paymentMethod: detail.paymentMethod,
              dueDate: detail.dueDate,
              actorEmail: detail.actorEmail,
              completedAt: detail.completedAt,
              note: detail.note,
              status: detail.status,
              workflowStatus: detail.workflowStatus,
              meltCommitmentNo: detail.meltCommitmentNo,
              form02No: detail.form02No,
              meltingStartedAt: detail.meltingStartedAt,
              attachmentPdfPath: detail.attachmentPdfPath,
            },
            ...items,
          ];
        }
        items = items.slice(0, limit);
        total = Math.max(total, items.length);
      }
    } catch {
      // Keep RPC results if MSP lookup fails.
    }
  }

  return { items, total, limit, offset };
}

export async function getBuy(buyId: string): Promise<BuyDetail> {
  const supabase = await createServerSupabase();
  const [{ data, error }, voidMetaResult] = await Promise.all([
    supabase.rpc("pos_get_buy", { p_buy_id: buyId }),
    supabase
      .from("pos_buys")
      .select("void_reason, voided_at, voided_by, exchange_group_id, branch_id")
      .eq("id", buyId)
      .maybeSingle(),
  ]);
  if (error) {
    throw new Error(error.message);
  }
  const raw = data as Record<string, unknown>;
  const items = ((raw.items as Record<string, unknown>[] | null) ?? []).map(mapBuyDetailItem);
  const [{ data: paymentRows }, { data: chargeRows }] = await Promise.all([
    supabase
      .from("pos_buy_payments")
      .select(
        "id, amount_dong, payment_method, paid_at, actor_email, note, receive_account_kind, receive_account_note",
      )
      .eq("buy_id", buyId)
      .order("paid_at", { ascending: true }),
    supabase
      .from("pos_buy_charges")
      .select("id, name, amount_dong, reason")
      .eq("buy_id", buyId)
      .order("created_at", { ascending: true }),
  ]);
  const payments: BuyPaymentRow[] =
    paymentRows && paymentRows.length > 0
      ? paymentRows.map((p) => ({
          id: String(p.id),
          amountDong: asNumber(p.amount_dong),
          paymentMethod: String(p.payment_method ?? "CASH"),
          paidAt: String(p.paid_at ?? ""),
          actorEmail: String(p.actor_email ?? ""),
          note: (p.note as string | null) ?? null,
          receiveAccountKind:
            p.receive_account_kind === "COMPANY" || p.receive_account_kind === "PERSONAL"
              ? p.receive_account_kind
              : null,
          receiveAccountNote: (p.receive_account_note as string | null) ?? null,
        }))
      : ((raw.payments as Record<string, unknown>[] | null) ?? []).map((p) => ({
          id: String(p.id),
          amountDong: asNumber(p.amountDong),
          paymentMethod: String(p.paymentMethod ?? "CASH"),
          paidAt: String(p.paidAt ?? ""),
          actorEmail: String(p.actorEmail ?? ""),
          note: (p.note as string | null) ?? null,
          receiveAccountKind: null,
          receiveAccountNote: null,
        }));

  const completedAt = (raw.completedAt as string | null) ?? null;
  const attachments = ((raw.attachments as Record<string, unknown>[] | null) ?? []).map(
    mapBuyAttachment,
  );
  const voidMeta = voidMetaResult.data;
  return {
    id: String(raw.id),
    buyNo: String(raw.buyNo ?? ""),
    customerId: String(raw.customerId ?? ""),
    customerName: String(raw.customerName ?? ""),
    customerPhone: String(raw.customerPhone ?? ""),
    customerNo: (raw.customerNo as string | null) ?? null,
    customerCitizenId: (raw.customerCitizenId as string | null) ?? null,
    customerAddress: (raw.customerAddress as string | null) ?? null,
    customerBankAccount: (raw.customerBankAccount as string | null) ?? null,
    customerBankHolder: (raw.customerBankHolder as string | null) ?? null,
    totalDong: asNumber(raw.totalDong),
    paidDong: asNumber(raw.paidDong),
    remainingDong: asNumber(raw.remainingDong),
    paymentStatus: String(raw.paymentStatus ?? "UNPAID"),
    paymentMethod: String(raw.paymentMethod ?? "CASH"),
    dueDate: (raw.dueDate as string | null) ?? null,
    actorEmail: String(raw.actorEmail ?? ""),
    completedAt,
    createdAt:
      (raw.createdAt as string | null) ?? (raw.created_at as string | null) ?? null,
    note: (raw.note as string | null) ?? null,
    ...mapWorkflowFields(raw, completedAt),
    intendedPaidDong:
      raw.intendedPaidDong != null || raw.intended_paid_dong != null
        ? asNumber(raw.intendedPaidDong ?? raw.intended_paid_dong)
        : null,
    skipMelt: Boolean(raw.skipMelt ?? raw.skip_melt),
    voidedAt:
      (raw.voidedAt as string | null) ??
      (raw.voided_at as string | null) ??
      (voidMeta?.voided_at as string | null) ??
      null,
    voidedBy:
      (raw.voidedBy as string | null) ??
      (raw.voided_by as string | null) ??
      (voidMeta?.voided_by as string | null) ??
      null,
    voidReason:
      (raw.voidReason as string | null) ??
      (raw.void_reason as string | null) ??
      (voidMeta?.void_reason as string | null) ??
      null,
    exchangeGroupId: (voidMeta?.exchange_group_id as string | null) ?? null,
    branchId: (voidMeta?.branch_id as string | null) ?? null,
    items,
    payments,
    charges: (chargeRows ?? []).map((row) => ({
      id: String(row.id),
      name: String(row.name ?? ""),
      amountDong: asNumber(row.amount_dong),
      reason: (row.reason as string | null) ?? null,
    })),
    attachments,
  };
}

export async function getCustomerDebtSummary(customerId: string): Promise<DebtSummary> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_customer_debt_summary", {
    p_customer_id: customerId,
  });
  if (error) {
    throw new Error(error.message);
  }
  const raw = data as Record<string, unknown>;
  return {
    receivableDong: asNumber(raw.receivableDong),
    payableDong: asNumber(raw.payableDong),
    buyCount: asNumber(raw.buyCount),
    saleCount: asNumber(raw.saleCount),
  };
}

/** P14: atomic mua đổi + bán đổi + YC |NET|. */
export async function completeExchange(input: {
  customerId: string;
  buyItems: ExchangeBuyLineInput[];
  sellItems: ExchangeSellLineInput[];
  paymentMethod?: PaymentMethod;
  note?: string | null;
  idempotencyKey?: string;
  approvePriceException?: boolean;
  priceExceptionReason?: string | null;
  receiveAccountKind?: "" | "COMPANY" | "PERSONAL";
  receiveAccountNote?: string | null;
  operatorStaffId?: string | null;
}): Promise<ActionResult<CompleteExchangeResult>> {
  if (!input.customerId) {
    return actionFail("Chọn khách hàng trước khi đổi hàng.");
  }
  if (!input.buyItems?.length) {
    return actionFail("Thêm ít nhất 1 dòng mua (hàng khách mang đến).");
  }
  if (!input.sellItems?.length) {
    return actionFail("Thêm ít nhất 1 dòng bán (hàng cửa hàng).");
  }
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_complete_exchange", {
      p_customer_id: input.customerId,
      p_buy_items: input.buyItems.map((row) => ({
        sku_id: row.skuId,
        quantity: row.quantity,
        weight_chi: row.weightChi,
        unit_price_dong: row.unitPriceDong,
      })),
      p_sell_items: input.sellItems.map((row) => ({
        sku_id: row.skuId,
        quantity: row.quantity,
        unit_price_dong: row.unitPriceDong,
      })),
      p_payment_method: input.paymentMethod ?? "CASH",
      p_note: input.note ?? null,
      p_idempotency_key: input.idempotencyKey || crypto.randomUUID(),
      p_approve_price_exception: Boolean(input.approvePriceException),
      p_price_exception_reason: input.priceExceptionReason ?? null,
      p_receive_account_kind: input.receiveAccountKind || null,
      p_receive_account_note: input.receiveAccountNote ?? null,
      p_operator_staff_id: input.operatorStaffId || null,
    });
    if (error) throw new Error(error.message);
    const raw = (data ?? {}) as Record<string, unknown>;
    const ycKindRaw = raw.ycKind ?? raw.yc_kind;
    const ycKind =
      ycKindRaw === "THU" || ycKindRaw === "CHI" ? (ycKindRaw as "THU" | "CHI") : null;
    revalidatePath("/purchase");
    revalidatePath("/pos");
    revalidatePath("/fund-cash");
    revalidatePath("/inventory");
    revalidatePath("/invoices");
    return {
      exchangeGroupId: String(raw.exchangeGroupId ?? raw.exchange_group_id ?? ""),
      exchangeNo: String(raw.exchangeNo ?? raw.exchange_no ?? ""),
      buyId: String(raw.buyId ?? raw.buy_id ?? ""),
      buyNo: String(raw.buyNo ?? raw.buy_no ?? ""),
      saleId: String(raw.saleId ?? raw.sale_id ?? ""),
      saleNo: String(raw.saleNo ?? raw.sale_no ?? ""),
      invoiceId: String(raw.invoiceId ?? raw.invoice_id ?? ""),
      invoiceNo: String(raw.invoiceNo ?? raw.invoice_no ?? ""),
      buyTotalDong: asNumber(raw.buyTotalDong ?? raw.buy_total_dong),
      sellTotalDong: asNumber(raw.sellTotalDong ?? raw.sell_total_dong),
      netDong: asNumber(raw.netDong ?? raw.net_dong),
      ycKind,
      ycCode: raw.ycCode != null || raw.yc_code != null ? String(raw.ycCode ?? raw.yc_code) : null,
      ycRequestId:
        raw.ycRequestId != null || raw.yc_request_id != null
          ? String(raw.ycRequestId ?? raw.yc_request_id)
          : null,
      alreadyExists: Boolean(raw.alreadyExists ?? raw.already_exists),
    };
  }, "Không hoàn tất được giao dịch đổi hàng");
}

export async function voidExchange(input: {
  exchangeGroupId: string;
  reason: string;
  idempotencyKey?: string;
}): Promise<ActionResult<{ exchangeNo: string }>> {
  const reason = input.reason.trim();
  if (reason.length < 3) {
    return actionFail("Phải nhập lý do hủy đổi (tối thiểu 3 ký tự).");
  }
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_void_exchange", {
      p_exchange_group_id: input.exchangeGroupId,
      p_reason: reason,
      p_idempotency_key: input.idempotencyKey || crypto.randomUUID(),
    });
    if (error) throw new Error(error.message);
    const raw = (data ?? {}) as Record<string, unknown>;
    revalidatePath("/purchase");
    revalidatePath("/pos");
    revalidatePath("/fund-cash");
    revalidatePath("/inventory");
    revalidatePath("/invoices");
    return { exchangeNo: String(raw.exchangeNo ?? raw.exchange_no ?? "") };
  }, "Không hủy được phiếu đổi");
}

export type BuybackVoucherOption = {
  id: string;
  code: string;
  name: string;
  discountValue: number;
  invoiceWindowMonths: number;
  buybackAmountDong: number;
};

export type BuybackInvoiceLine = {
  skuId: string;
  sku: string;
  name: string;
  quantity: number;
  weightChi: number;
  isMarketGold: boolean;
  jewelryBuyClass: string | null;
  marketClass: string | null;
  metalClass: string | null;
  goldAge: string | null;
  goldType: string | null;
  allowDirectBuy: boolean;
  stoneWeightChi: number;
  stoneQuantity: number;
  stoneUnitPriceDong: number;
  totalPriceDong: number;
};

export type BuybackInvoiceCheck = {
  ok: boolean;
  reason?: string;
  invoiceId?: string;
  invoiceNo?: string;
  issuedAt?: string;
  baseDong?: number;
  customerId?: string;
  customerNo?: string;
  customerName?: string;
  customerPhone?: string;
  customerWalkIn?: boolean;
  voucherEligible?: boolean;
  lines: BuybackInvoiceLine[];
  vouchers: BuybackVoucherOption[];
};

export async function checkBuybackInvoice(
  invoiceNo: string,
): Promise<ActionResult<BuybackInvoiceCheck>> {
  const no = invoiceNo.trim();
  if (!no) return actionFail("Nhập mã hóa đơn.");
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_check_buyback_invoice", {
      p_invoice_no: no,
    });
    if (error) throw new Error(error.message);
    const raw = (data ?? {}) as Record<string, unknown>;
    const vouchersRaw = Array.isArray(raw.vouchers) ? raw.vouchers : [];
    const linesRaw = Array.isArray(raw.lines) ? raw.lines : [];
    return {
      ok: Boolean(raw.ok),
      reason: raw.reason != null ? String(raw.reason) : undefined,
      invoiceId: raw.invoiceId != null ? String(raw.invoiceId) : undefined,
      invoiceNo: raw.invoiceNo != null ? String(raw.invoiceNo) : undefined,
      issuedAt: raw.issuedAt != null ? String(raw.issuedAt) : undefined,
      baseDong: raw.baseDong != null ? asNumber(raw.baseDong) : undefined,
      customerId: raw.customerId != null ? String(raw.customerId) : undefined,
      customerNo: raw.customerNo != null ? String(raw.customerNo) : undefined,
      customerName: raw.customerName != null ? String(raw.customerName) : undefined,
      customerPhone: raw.customerPhone != null ? String(raw.customerPhone) : undefined,
      customerWalkIn: Boolean(raw.customerWalkIn),
      voucherEligible: Boolean(raw.voucherEligible),
      lines: linesRaw.map((row) => {
        const item = row as Record<string, unknown>;
        return {
          skuId: String(item.skuId ?? ""),
          sku: String(item.sku ?? ""),
          name: String(item.name ?? ""),
          quantity: asNumber(item.quantity),
          weightChi: asNumber(item.weightChi),
          isMarketGold: Boolean(item.isMarketGold),
          jewelryBuyClass: item.jewelryBuyClass != null ? String(item.jewelryBuyClass) : null,
          marketClass: item.marketClass != null ? String(item.marketClass) : null,
          metalClass: item.metalClass != null ? String(item.metalClass) : null,
          goldAge: item.goldAge != null ? String(item.goldAge) : null,
          goldType: item.goldType != null ? String(item.goldType) : null,
          allowDirectBuy: Boolean(item.allowDirectBuy),
          stoneWeightChi: asNumber(item.stoneWeightChi),
          stoneQuantity: asNumber(item.stoneQuantity),
          stoneUnitPriceDong: asNumber(item.stoneUnitPriceDong),
          totalPriceDong: asNumber(item.totalPriceDong),
        };
      }),
      vouchers: vouchersRaw.map((row) => {
        const item = row as Record<string, unknown>;
        return {
          id: String(item.id ?? ""),
          code: String(item.code ?? ""),
          name: String(item.name ?? ""),
          discountValue: asNumber(item.discountValue),
          invoiceWindowMonths: asNumber(item.invoiceWindowMonths),
          buybackAmountDong: asNumber(item.buybackAmountDong),
        };
      }),
    };
  }, "Không kiểm tra được hóa đơn.");
}

export async function listJewelryBuyCardPrices(): Promise<
  ActionResult<import("./jewelry-buy-price").JewelryBuyCardPrices>
> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_list_jewelry_buy_card_prices");
    if (error) throw new Error(error.message);
    const raw = (data ?? {}) as Record<string, { priceRowId?: string; buyDong?: unknown }>;
    const mapPrice = (key: "9999" | "999") => {
      const row = raw[key];
      if (!row) return undefined;
      return {
        priceRowId: String(row.priceRowId ?? ""),
        buyDong: asNumber(row.buyDong),
      };
    };
    return {
      "9999": mapPrice("9999"),
      "999": mapPrice("999"),
    };
  }, "Không tải được giá card trang sức.");
}
