import { addVnCalendarDays, formatVnIsoDate } from "@/shared/lib/datetime";
import { formatGoldAgeInvoiceDisplay } from "@/shared/lib/gold-age";
import { loadMspBySkuIds } from "@/shared/lib/msp-by-sku";
import { withPerfSpan } from "@/shared/lib/perf-span";
import { isSilverDisplayMetal } from "@/shared/lib/weight-display"; // Cursor - silver-no-hl - 18/12/2026
import { formatTransferAccountTtLabel } from "@/shared/lib/transfer-personal-accounts";
import { pickStockEmbed, readCurrentBranchId } from "@/shared/lib/branch-stock";
import { getPosSession } from "@/shared/auth/session";
import { wantsAllBranches } from "@/modules/branch/scope";
import { loadFundAuditBySaleIds } from "@/modules/fund-cash/fund-audit-query";
import { emptyFundAuditTrail } from "@/modules/fund-cash/fund-audit-types";
import { createServerSupabase } from "@/shared/supabase/server";
import { listSaleVoucherSnapshotsBySaleIds } from "@/modules/voucher/query";
import { isEmployeeFundEnabled } from "@/modules/settings/query";
import { assertActorOwnsInvoice, canCashFundPrintInvoice, getInvoiceAccessScope } from "./access"; // ECO0692_ANHNT - P26 - 28/12/2026
import type {
  InvoiceDetail,
  InvoiceExportPage,
  InvoiceExportRow,
  InvoiceLine,
  InvoiceListFilter,
  InvoiceListPage,
  InvoiceListRow,
  PaymentStatus,
  SalePaymentRecord,
  DocumentType,
} from "./types";

function firstEmbed<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function sanitizeSearch(raw: string): string {
  return raw.replace(/[%_,()]/g, " ").replace(/\s+/g, " ").trim();
}

/** UI multi-select joins statuses as "PAID,PARTIALLY_PAID" (RPC parses CSV; listInvoices must too). */
// START - Cursor - invoice-filter-tt - 13/12/2026
type ParsedPaymentStatusFilter = {
  plain: Array<"UNPAID" | "PARTIALLY_PAID" | "PAID">;
  overdue: boolean;
  voided: boolean;
};

function parsePaymentStatusFilter(raw: string | null | undefined): ParsedPaymentStatusFilter {
  if (!raw || !String(raw).trim()) {
    return { plain: [], overdue: false, voided: false };
  }
  const parts = String(raw)
    .toUpperCase()
    .replace(/\s+/g, "")
    .split(",")
    .filter(Boolean);
  const plain: ParsedPaymentStatusFilter["plain"] = [];
  let overdue = false;
  let voided = false;
  for (const code of parts) {
    if (code === "VOIDED") voided = true;
    else if (code === "OVERDUE") overdue = true;
    else if (code === "UNPAID" || code === "PARTIALLY_PAID" || code === "PAID") {
      if (!plain.includes(code)) plain.push(code);
    }
  }
  return { plain, overdue, voided };
}
// END - Cursor - invoice-filter-tt - 13/12/2026


function asPaymentStatus(
  raw: string | null | undefined,
  paidDong: number,
  remainingDong: number,
  totalDong: number,
): PaymentStatus {
  if (raw === "OVERDUE") return "OVERDUE";
  if (remainingDong > 0 && paidDong <= 0) return "UNPAID";
  if (remainingDong > 0 && paidDong > 0) return "PARTIALLY_PAID";
  if (remainingDong <= 0 && totalDong >= 0) return "PAID";
  if (raw === "UNPAID" || raw === "PARTIALLY_PAID" || raw === "PAID") {
    return raw;
  }
  return remainingDong > 0 ? "PARTIALLY_PAID" : "PAID";
}

type SaleEmbed = {
  sale_no: string;
  payment_method: string;
  actor_email: string;
  status: string;
  payment_status: string | null;
  paid_dong: number | string | null;
  remaining_dong: number | string | null;
  due_date: string | null;
  transaction_type?: string | null;
  fulfillment_status?: string | null;
  pickup_due_at?: string | null;
  operator_staff_id?: string | null;
  note?: string | null;
};

function mapListRow(invoice: {
  id: string;
  invoice_no: string;
  status: string;
  total_dong: number | string;
  issued_at: string;
  actor_email: string;
  pos_customers:
    | { name: string; phone: string; customer_no: string | null; is_walk_in: boolean | null }
    | { name: string; phone: string; customer_no: string | null; is_walk_in: boolean | null }[]
    | null;
  pos_sales: SaleEmbed | SaleEmbed[] | null;
}): InvoiceListRow {
  const customer = firstEmbed(invoice.pos_customers);
  const sale = firstEmbed(invoice.pos_sales);
  const totalDong = Number(invoice.total_dong);
  const paidDong = Number(sale?.paid_dong ?? 0);
  const remainingDong = Number(
    sale?.remaining_dong ?? Math.max(0, totalDong - paidDong),
  );
  const noteRaw = sale?.note;
  const note =
    typeof noteRaw === "string" && noteRaw.trim().length > 0 ? noteRaw.trim() : null;
  return {
    id: invoice.id,
    invoiceNo: invoice.invoice_no,
    status: invoice.status,
    totalDong,
    paidDong,
    remainingDong,
    dueDate: sale?.due_date ?? null,
    paymentStatus: asPaymentStatus(sale?.payment_status, paidDong, remainingDong, totalDong),
    issuedAt: invoice.issued_at,
    actorEmail: invoice.actor_email,
    customerName: customer?.name ?? "Khách lẻ",
    customerPhone: customer?.phone ?? "",
    customerNo: customer?.customer_no ?? null,
    isWalkIn: Boolean(customer?.is_walk_in),
    paymentMethod: sale?.payment_method ?? "",
    saleNo: sale?.sale_no ?? "",
    saleStatus: sale?.status ?? "",
    transactionType: asSaleTransactionType(sale?.transaction_type),
    fulfillmentStatus: asFulfillmentStatus(
      asSaleTransactionType(sale?.transaction_type),
      sale?.fulfillment_status,
    ),
    documentType: "SALE_TO_CUSTOMER",
    note,
    branchName: "",
  };
}

const SALE_COLS =
  "sale_no, payment_method, actor_email, status, payment_status, paid_dong, remaining_dong, due_date, transaction_type, fulfillment_status, pickup_due_at, operator_staff_id, deposit_workflow_status, deposit_agreement_no, deposit_slip_no, delivery_receipt_no, note, exchange_group_id";

export async function listInvoices(filter: InvoiceListFilter = {}): Promise<InvoiceListPage> {
  const scope = await getInvoiceAccessScope();
  const supabase = await createServerSupabase();
  const session = await getPosSession();
  const allBranches = wantsAllBranches(filter.allBranches, session?.role);
  const currentBranchId = allBranches ? null : await readCurrentBranchId(supabase);
  const limit = Math.min(Math.max(filter.limit ?? 5, 1), 50);
  const offset = Math.max(filter.offset ?? 0, 0);
  const query = sanitizeSearch(filter.query ?? "");
  const paymentMethod = filter.paymentMethod ?? null;
  const receiveAccountKind = filter.receiveAccountKind ?? null;
  const paymentStatus = filter.paymentStatus ?? null;
  const transactionType = filter.transactionType ?? null;
  const fulfillment = filter.fulfillment ?? null;
  const from = filter.from || null;
  const to = filter.to || null;

  // FR-06: filter by actual payment rows (MIXED can match CASH and TRANSFER).
  // PERF-010: always narrow payment scan to invoice sale_ids in a date window
  // (explicit from/to, else last 90 VN calendar days — avoids unbounded 5000 payment scan).
  let paymentSaleIds: string[] | null = null;
  if (paymentMethod || receiveAccountKind) {
    paymentSaleIds = await withPerfSpan("invoice.paymentSaleIds", async () => {
      const windowTo = to || formatVnIsoDate(new Date());
      const windowFrom = from || addVnCalendarDays(windowTo, -90);
      let invBuilder = supabase.from("pos_invoices").select("sale_id");
      if (!scope.seeAll) invBuilder = invBuilder.eq("actor_email", scope.email);
      if (currentBranchId) invBuilder = invBuilder.eq("branch_id", currentBranchId);
      invBuilder = invBuilder
        .gte("issued_at", `${windowFrom}T00:00:00+07:00`)
        .lte("issued_at", `${windowTo}T23:59:59.999+07:00`);
      const { data: invRows, error: invError } = await invBuilder.limit(5000);
      if (invError) throw new Error(invError.message);
      const candidateSaleIds = Array.from(
        new Set((invRows ?? []).map((row) => String(row.sale_id ?? "")).filter(Boolean)),
      );
      if (candidateSaleIds.length === 0) return [];

      let payBuilder = supabase.from("pos_sale_payments").select("sale_id");
      if (paymentMethod) payBuilder = payBuilder.eq("payment_method", paymentMethod);
      if (receiveAccountKind) {
        payBuilder = payBuilder
          .eq("payment_method", "TRANSFER")
          .eq("receive_account_kind", receiveAccountKind);
      }
      payBuilder = payBuilder.in("sale_id", candidateSaleIds);
      const { data: payRows, error: payError } = await payBuilder.limit(5000);
      if (payError) throw new Error(payError.message);
      return Array.from(
        new Set((payRows ?? []).map((row) => String(row.sale_id)).filter(Boolean)),
      );
    });
    if (paymentSaleIds.length === 0) {
      return { items: [], total: 0, limit, offset };
    }
  }

  // Inner-join sales; VOIDED included when filter is Tất cả / VOIDED.
  const saleSelect = `pos_sales!inner(${SALE_COLS})`;
  // START - Cursor - invoice-filter-tt - 13/12/2026
  const payFilter = parsePaymentStatusFilter(paymentStatus);
  const voidedOnly =
    payFilter.voided && payFilter.plain.length === 0 && !payFilter.overdue;
  // END - Cursor - invoice-filter-tt - 13/12/2026

  let builder = supabase
    .from("pos_invoices")
    .select(
      `id, invoice_no, total_dong, issued_at, status, actor_email, customer_id, voided_at, branch_id, ${saleSelect}, pos_customers(name, phone, customer_no, is_walk_in)`,
      { count: "exact" },
    )
    .in("pos_sales.status", voidedOnly ? ["VOIDED"] : ["COMPLETED", "VOIDED"])
    .order("issued_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (!scope.seeAll) {
    builder = builder.eq("actor_email", scope.email);
  }
  if (currentBranchId) {
    builder = builder.eq("branch_id", currentBranchId);
  }

  if (from) builder = builder.gte("issued_at", `${from}T00:00:00+07:00`);
  if (to) builder = builder.lte("issued_at", `${to}T23:59:59.999+07:00`);
  if (paymentSaleIds) builder = builder.in("sale_id", paymentSaleIds);

  // START - Cursor - invoice-filter-tt - 13/12/2026
  // Multi-select TT sends CSV (e.g. PAID,PARTIALLY_PAID). Never .eq the whole string —
  // that path runs when goldDelivery forces listInvoices instead of pos_list_documents.
  const todayIso = new Date().toISOString().slice(0, 10);
  if (payFilter.voided && payFilter.plain.length === 0 && !payFilter.overdue) {
    builder = builder.or("status.eq.VOIDED,voided_at.not.is.null,pos_sales.status.eq.VOIDED");
  } else if (payFilter.overdue && payFilter.plain.length === 0 && !payFilter.voided) {
    builder = builder
      .neq("status", "VOIDED")
      .is("voided_at", null)
      .eq("pos_sales.status", "COMPLETED")
      .gt("pos_sales.remaining_dong", 0)
      .not("pos_sales.due_date", "is", null)
      .lt("pos_sales.due_date", todayIso);
  } else if (payFilter.plain.length > 0 && !payFilter.voided && !payFilter.overdue) {
    builder = builder
      .neq("status", "VOIDED")
      .is("voided_at", null)
      .eq("pos_sales.status", "COMPLETED")
      .in("pos_sales.payment_status", payFilter.plain);
  } else if (payFilter.plain.length > 0 || payFilter.overdue || payFilter.voided) {
    // Mixed TT (plain ∪ OVERDUE ∪ VOIDED). Quote in.() values — bare commas inside
    // root .or() → PostgREST "failed to parse logic tree".
    const quotedIn =
      payFilter.plain.length > 0
        ? payFilter.plain.map((c) => `"${c}"`).join(",")
        : "";
    if (!payFilter.voided) {
      // plain ∪ OVERDUE (user error case): or on embedded sale columns only.
      builder = builder
        .neq("status", "VOIDED")
        .is("voided_at", null)
        .eq("pos_sales.status", "COMPLETED");
      const saleOr: string[] = [];
      if (quotedIn) saleOr.push(`payment_status.in.(${quotedIn})`);
      if (payFilter.overdue) {
        saleOr.push(
          `and(remaining_dong.gt.0,due_date.not.is.null,due_date.lt."${todayIso}")`,
        );
      }
      builder = builder.or(saleOr.join(","), { foreignTable: "pos_sales" });
    } else {
      const rootOr: string[] = [
        "status.eq.VOIDED",
        "voided_at.not.is.null",
        "pos_sales.status.eq.VOIDED",
      ];
      if (quotedIn) {
        rootOr.push(
          `and(status.neq.VOIDED,voided_at.is.null,pos_sales.status.eq.COMPLETED,pos_sales.payment_status.in.(${quotedIn}))`,
        );
      }
      if (payFilter.overdue) {
        rootOr.push(
          `and(status.neq.VOIDED,voided_at.is.null,pos_sales.status.eq.COMPLETED,pos_sales.remaining_dong.gt.0,pos_sales.due_date.not.is.null,pos_sales.due_date.lt."${todayIso}")`,
        );
      }
      builder = builder.or(rootOr.join(","));
    }
  }
  // END - Cursor - invoice-filter-tt - 13/12/2026

  if (transactionType) {
    builder = builder.eq("pos_sales.transaction_type", transactionType);
  }
  if (fulfillment === "UNFULFILLED") {
    builder = builder.in("pos_sales.fulfillment_status", ["UNFULFILLED", "READY", "PARTIAL"]);
  } else if (fulfillment === "FULFILLED") {
    builder = builder.in("pos_sales.fulfillment_status", ["FULFILLED", "DELIVERED"]);
  }

  // Đặt hàng / đặt cọc: đã trả vàng | chưa trả vàng (kèm HĐ đã giao nhưng chưa đủ tiền khi chọn đã trả).
  // START - Cursor - invoice-filter-tt - 13/12/2026
  if (filter.goldDelivery === "UNFULFILLED") {
    builder = builder
      .in("pos_sales.transaction_type", ["PREORDER", "DEPOSIT"])
      .in("pos_sales.fulfillment_status", ["UNFULFILLED", "READY", "PARTIAL"]);
  } else if (filter.goldDelivery === "DELIVERED") {
    builder = builder
      .in("pos_sales.transaction_type", ["PREORDER", "DEPOSIT"])
      .eq("pos_sales.fulfillment_status", "FULFILLED");
  }
  // END - Cursor - invoice-filter-tt - 13/12/2026


  if (query) {
    const looksLikeDocNo = /^[0-9a-z\-]+$/i.test(query) && /\d/.test(query);
    // P7: MSP → SKU via piece/unit only (no invented history links).
    let mspSaleIds: string[] = [];
    try {
      const { findSkuIdsByMspQuery } = await import("@/modules/label-print/msp-search");
      const skuIds = await findSkuIdsByMspQuery(query);
      if (skuIds.length > 0) {
        const { data: saleItems, error: saleItemError } = await supabase
          .from("pos_sale_items")
          .select("sale_id")
          .in("sku_id", skuIds)
          .limit(200);
        if (saleItemError) throw new Error(saleItemError.message);
        mspSaleIds = Array.from(
          new Set((saleItems ?? []).map((row) => String(row.sale_id)).filter(Boolean)),
        );
      }
    } catch {
      mspSaleIds = [];
    }

    if (looksLikeDocNo) {
      // Prefer indexed document/phone match; skip broad customer-name scan.
      const { data: customers, error: customerError } = await supabase
        .from("pos_customers")
        .select("id")
        .ilike("phone", `%${query}%`)
        .limit(30);
      if (customerError) throw new Error(customerError.message);
      const ids = (customers ?? []).map((row) => row.id);
      const parts = [`invoice_no.ilike.%${query}%`];
      if (ids.length > 0) parts.push(`customer_id.in.(${ids.join(",")})`);
      if (mspSaleIds.length > 0) parts.push(`sale_id.in.(${mspSaleIds.join(",")})`);
      builder = builder.or(parts.join(","));
    } else {
      const { data: customers, error: customerError } = await supabase
        .from("pos_customers")
        .select("id")
        .or(`name.ilike.%${query}%,phone.ilike.%${query}%,customer_no.ilike.%${query}%`)
        .limit(50);
      if (customerError) throw new Error(customerError.message);
      const ids = (customers ?? []).map((row) => row.id);
      const parts = [`invoice_no.ilike.%${query}%`];
      if (ids.length > 0) parts.push(`customer_id.in.(${ids.join(",")})`);
      if (mspSaleIds.length > 0) parts.push(`sale_id.in.(${mspSaleIds.join(",")})`);
      builder = builder.or(parts.join(","));
    }
  }

  const { data, error, count } = await builder;
  if (error) throw new Error(error.message);

  const branchIds = Array.from(
    new Set(
      (data ?? [])
        .map((row) => String((row as { branch_id?: string | null }).branch_id ?? ""))
        .filter(Boolean),
    ),
  );
  const branchNameById = new Map<string, string>();
  if (branchIds.length > 0) {
    const { data: branches, error: branchError } = await supabase
      .from("pos_branches")
      .select("id, name")
      .in("id", branchIds);
    if (branchError) throw new Error(branchError.message);
    for (const branch of branches ?? []) {
      branchNameById.set(String(branch.id), String(branch.name ?? ""));
    }
  }

  const items = (data ?? []).map((row) => {
    const mapped = mapListRow(row);
    const isVoided =
      mapped.status === "VOIDED" ||
      mapped.saleStatus === "VOIDED" ||
      Boolean((row as { voided_at?: string | null }).voided_at);
    const branchId = String((row as { branch_id?: string | null }).branch_id ?? "");
    return { ...mapped, isVoided, branchName: branchNameById.get(branchId) ?? "" };
  });

  return {
    items,
    total: count ?? 0,
    limit,
    offset,
  };
}

/** Backend gate: STAFF may only mutate sales they created; Admin may mutate all. */
export async function assertCanMutateSale(saleId: string): Promise<void> {
  const scope = await getInvoiceAccessScope();
  if (scope.seeAll) return;
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("pos_sales")
    .select("actor_email")
    .eq("id", saleId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Không tìm thấy đơn bán.");
  assertActorOwnsInvoice(scope, data.actor_email);
}

export async function assertCanMutateInvoice(invoiceId: string): Promise<void> {
  const scope = await getInvoiceAccessScope();
  if (scope.seeAll) return;
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("pos_invoices")
    .select("actor_email")
    .eq("id", invoiceId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Không tìm thấy hóa đơn.");
  assertActorOwnsInvoice(scope, data.actor_email);
}

export async function getInvoiceByNo(invoiceNo: string): Promise<InvoiceDetail | null> {
  const scope = await getInvoiceAccessScope();
  const supabase = await createServerSupabase();
  const { data: invoice, error } = await supabase
    .from("pos_invoices")
    .select(
      `id, invoice_no, total_dong, issued_at, status, actor_email, sale_id, branch_id, voided_at, voided_by, void_reason, pos_customers(name, phone, address, customer_no, is_walk_in, citizen_id, date_of_birth), pos_sales(${SALE_COLS})`,
    )
    .eq("invoice_no", invoiceNo)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!invoice) return null;

  try {
    assertActorOwnsInvoice(scope, String(invoice.actor_email ?? ""));
  } catch {
    if (!(await canCashFundPrintInvoice(invoiceNo))) return null; // ECO0692_ANHNT - P26 - 28/12/2026
  }

  type InvoiceCustomerEmbed = {
    name: string;
    phone: string;
    address: string | null;
    customer_no: string | null;
    is_walk_in: boolean | null;
    citizen_id: string | null;
    date_of_birth: string | null;
  };
  const customer = firstEmbed(
    invoice.pos_customers as InvoiceCustomerEmbed | InvoiceCustomerEmbed[] | null,
  );
  const sale = firstEmbed(invoice.pos_sales as SaleEmbed & { note: string | null } | (SaleEmbed & { note: string | null })[] | null);
  const totalDong = Number(invoice.total_dong);

  const operatorPromise = sale?.operator_staff_id
    ? supabase
        .from("pos_staff")
        .select("full_name")
        .eq("id", sale.operator_staff_id)
        .maybeSingle()
        .then(({ data }) => data?.full_name ?? null)
    : Promise.resolve(null);

  const [itemResult, chargeResult, payments, operatorName, voucherMap, employeeFundEnabled, cashFundConfirmed] =
    await Promise.all([
    supabase
      .from("pos_sale_items")
      .select(
        "sku_id, quantity, qty_delivered, item_status, unit_price_dong, total_price_dong, weight_chi, product_name_snapshot, sku_snapshot, reference_unit_price_dong, price_adjustment_per_chi, gold_amount_dong, stone_weight_chi, stone_quantity, stone_unit_price_dong, stone_price_dong, labor_final_dong, invoice_show_labor_line, pos_skus(sku, name, receive_metal_kind, products!pos_skus_catalog_product_id_fkey(image, metal_class, weight, invoice_show_gold_certificate), gold_price_rows!pos_skus_price_row_id_fkey(purity), pos_inventory_stock(quantity, branch_id))",
      )
      .eq("sale_id", invoice.sale_id),
    supabase
      .from("pos_sale_charges")
      .select("id, name, amount_dong, reason")
      .eq("sale_id", invoice.sale_id)
      .order("created_at", { ascending: true }),
    listSalePayments(String(invoice.sale_id)),
    operatorPromise,
    listSaleVoucherSnapshotsBySaleIds([String(invoice.sale_id)]),
    // START - Cursor - invoice-print-after-cash-confirm - 26/12/2026
    isEmployeeFundEnabled(),
    supabase
      .rpc("pos_sale_cash_fund_confirmed", { p_sale_id: invoice.sale_id })
      .then(({ data, error }) => (error ? false : data === true)),
    // END - Cursor - invoice-print-after-cash-confirm - 26/12/2026
  ]);
  if (itemResult.error) throw new Error(itemResult.error.message);
  const items = itemResult.data;
  const chargeRows = chargeResult.data;
  // START - Cursor - HL-display-420-10k - 03/12/2026
  // Display HL: sku_purity = gold_age → MG buy age → board chỉ khi món chưa nhập HL.
  const skuIdsForPurity = [...new Set((items ?? []).map((item) => String(item.sku_id)).filter(Boolean))];
  const [skuPurityMap, mspMap] = await Promise.all([
    skuIdsForPurity.length > 0
      ? supabase
          .rpc("pos_list_sku_purity", { p_sku_ids: skuIdsForPurity })
          .then(({ data, error }) => (error || !data ? {} : (data as Record<string, string>)))
      : Promise.resolve({} as Record<string, string>),
    loadMspBySkuIds(skuIdsForPurity, invoice.branch_id ? String(invoice.branch_id) : null),
  ]);
  // END - Cursor - HL-display-420-10k - 03/12/2026

  const branchId = await readCurrentBranchId(supabase);
  const lines: InvoiceLine[] = (items ?? []).map((item) => {
    const sku = firstEmbed(item.pos_skus);
    const product = firstEmbed(
      sku && "products" in sku
        ? (sku.products as
            | {
                image: string | null;
                metal_class?: string | null;
                weight?: number | string | null;
                invoice_show_gold_certificate?: boolean | null;
              }
            | {
                image: string | null;
                metal_class?: string | null;
                weight?: number | string | null;
                invoice_show_gold_certificate?: boolean | null;
              }[]
            | null)
        : null,
    );
    const stock = pickStockEmbed<{ quantity: number | null; branch_id?: string | null }>(
      sku && "pos_inventory_stock" in sku ? sku.pos_inventory_stock : null,
      branchId,
    );
    return {
      skuId: item.sku_id,
      sku:
        (item as { sku_snapshot?: string }).sku_snapshot ||
        (sku && "sku" in sku ? String(sku.sku) : ""),
      name:
        (item as { product_name_snapshot?: string }).product_name_snapshot ||
        (sku && "name" in sku ? String(sku.name) : ""),
      quantity: Number(item.quantity),
      qtyDelivered: Number((item as { qty_delivered?: number | null }).qty_delivered ?? 0),
      itemStatus: (item as { item_status?: string | null }).item_status ?? null,
      stockQty: Number(stock?.quantity ?? 0),
      unitPriceDong: Number(item.unit_price_dong),
      totalPriceDong: Number(item.total_price_dong),
      weightChi: Number(item.weight_chi),
      // START - Cursor - HL-display-420-10k - 03/12/2026
      purity: (() => {
        const raw = skuPurityMap[String(item.sku_id)] ?? null;
        // START - Cursor - silver-no-hl - 18/12/2026
        if (raw == null || raw === "") return null;
        const isSilver = isSilverDisplayMetal({
          metalClass: product?.metal_class != null ? String(product.metal_class) : null,
          receiveMetalKind:
            sku && "receive_metal_kind" in sku && sku.receive_metal_kind != null
              ? String(sku.receive_metal_kind)
              : null,
        });
        return isSilver ? null : formatGoldAgeInvoiceDisplay(raw);
        // END - Cursor - silver-no-hl - 18/12/2026
      })(),
      // START - Cursor - silver-chi-by-weight - 18/12/2026
      measuredWeightChi: (() => {
        if (!product) return undefined;
        const w = Number(product.weight);
        return product.weight != null && Number.isFinite(w) && w > 0 ? w : null;
      })(),
      // END - Cursor - silver-chi-by-weight - 18/12/2026
      purityRaw: skuPurityMap[String(item.sku_id)] ?? null,
      msp: mspMap.get(String(item.sku_id)) ?? null,
      // END - Cursor - HL-display-420-10k - 03/12/2026
      // START - Cursor - silver-only-piece-display - 16/12/2026
      metalClass: product?.metal_class != null ? String(product.metal_class) : null,
      invoiceShowGoldCertificate: product?.invoice_show_gold_certificate === true,
      receiveMetalKind:
        sku && "receive_metal_kind" in sku && sku.receive_metal_kind != null
          ? String(sku.receive_metal_kind)
          : null,
      // END - Cursor - silver-only-piece-display - 16/12/2026
      imageUrl: product?.image || null,
      goldAmountDong: item.gold_amount_dong == null ? null : Number(item.gold_amount_dong),
      stoneWeightChi: Number(item.stone_weight_chi ?? 0),
      stoneQuantity: Number(item.stone_quantity ?? 0),
      stoneUnitPriceDong: Number(item.stone_unit_price_dong ?? 0),
      stonePriceDong: Number(item.stone_price_dong ?? 0),
      laborFinalDong: item.labor_final_dong == null ? null : Number(item.labor_final_dong),
      invoiceShowLaborLine:
        item.invoice_show_labor_line == null ? null : Boolean(item.invoice_show_labor_line),
    };
  });

  const paidDong = Number(sale?.paid_dong ?? 0);
  const remainingDong = Number(sale?.remaining_dong ?? Math.max(0, totalDong - paidDong));

  const fundAuditMap = await loadFundAuditBySaleIds([String(invoice.sale_id)]);
  const fundAudit = fundAuditMap.get(String(invoice.sale_id)) ?? emptyFundAuditTrail();

  return {
    id: invoice.id,
    invoiceNo: invoice.invoice_no,
    saleId: String(invoice.sale_id),
    status: invoice.status,
    totalDong,
    paidDong,
    remainingDong,
    dueDate: sale?.due_date ?? null,
    paymentStatus: asPaymentStatus(sale?.payment_status, paidDong, remainingDong, totalDong),
    issuedAt: invoice.issued_at,
    actorEmail: invoice.actor_email,
    saleNo: sale?.sale_no ?? "",
    saleStatus: sale?.status ?? "",
    paymentMethod: sale?.payment_method ?? "",
    note: sale && "note" in sale ? (sale.note as string | null) : null,
    customerName: customer?.name ?? "Khách lẻ",
    customerPhone: customer?.phone ?? "",
    customerAddress: customer?.address ?? null,
    customerCitizenId: customer?.citizen_id ?? null,
    customerDateOfBirth: customer?.date_of_birth ?? null,
    customerNo: customer?.customer_no ?? null,
    isWalkIn: Boolean(customer?.is_walk_in),
    lines,
    charges: (chargeRows ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      amountDong: Number(row.amount_dong),
      reason: row.reason,
    })),
    vouchers: (voucherMap.get(String(invoice.sale_id)) ?? []).map((snap) => ({
      code: snap.voucherCode,
      name: snap.voucherName,
      targetSku: snap.targetSkuSnapshot,
      targetName: snap.targetProductNameSnapshot,
      discountDong: snap.actualDiscountDong,
    })),
    payments,
    transactionType: asSaleTransactionType(sale?.transaction_type),
    fulfillmentStatus: asFulfillmentStatus(
      asSaleTransactionType(sale?.transaction_type),
      sale?.fulfillment_status,
    ),
    pickupDueAt: sale?.pickup_due_at ?? null,
    operatorStaffId: sale?.operator_staff_id ?? null,
    operatorName,
    depositWorkflowStatus: (sale as { deposit_workflow_status?: string | null })?.deposit_workflow_status ?? null,
    depositAgreementNo: (sale as { deposit_agreement_no?: string | null })?.deposit_agreement_no ?? null,
    depositSlipNo: (sale as { deposit_slip_no?: string | null })?.deposit_slip_no ?? null,
    deliveryReceiptNo: (sale as { delivery_receipt_no?: string | null })?.delivery_receipt_no ?? null,
    voidedAt: (invoice as { voided_at?: string | null }).voided_at ?? null,
    voidedBy: (invoice as { voided_by?: string | null }).voided_by ?? null,
    voidReason: (invoice as { void_reason?: string | null }).void_reason ?? null,
    exchangeGroupId:
      (sale as { exchange_group_id?: string | null } | null)?.exchange_group_id ?? null,
    employeeFundEnabled,
    cashFundConfirmed,
    branchId: (invoice as { branch_id?: string | null }).branch_id ?? null,
    fundAudit,
  };
}

export async function listSalePayments(saleId: string): Promise<SalePaymentRecord[]> {
  if (!saleId) return [];
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_list_sale_payments", {
    p_sale_id: saleId,
  });
  if (error) {
    // Fallback direct read when RPC not yet deployed on an env.
    const { data: rows, error: rowError } = await supabase
      .from("pos_sale_payments")
      .select(
        "id, sale_id, amount_dong, payment_method, paid_at, actor_email, note, receive_account_kind, receive_account_note",
      )
      .eq("sale_id", saleId)
      .order("paid_at", { ascending: true });
    if (rowError) throw new Error(error.message);
    return (rows ?? []).map((row) => ({
      id: row.id,
      saleId: row.sale_id,
      amountDong: Number(row.amount_dong),
      paymentMethod: row.payment_method,
      paidAt: row.paid_at,
      actorEmail: row.actor_email,
      note: row.note,
      receivedByName: row.actor_email.split("@")[0] ?? row.actor_email,
      receiveAccountKind:
        row.receive_account_kind === "COMPANY" || row.receive_account_kind === "PERSONAL"
          ? row.receive_account_kind
          : null,
      receiveAccountNote: (row.receive_account_note as string | null) ?? null,
    }));
  }
  const items = (
    data as {
      items?: Array<{
        id: string;
        sale_id: string;
        amount_dong: number | string;
        payment_method: string;
        paid_at: string;
        actor_email: string;
        note: string | null;
        received_by_name?: string | null;
        receive_account_kind?: string | null;
        receive_account_note?: string | null;
      }>;
    } | null
  )?.items;
  return (items ?? []).map((row) => ({
    id: row.id,
    saleId: row.sale_id,
    amountDong: Number(row.amount_dong),
    paymentMethod: row.payment_method,
    paidAt: row.paid_at,
    actorEmail: row.actor_email,
    note: row.note,
    receivedByName: row.received_by_name ?? row.actor_email.split("@")[0] ?? row.actor_email,
    receiveAccountKind:
      row.receive_account_kind === "COMPANY" || row.receive_account_kind === "PERSONAL"
        ? row.receive_account_kind
        : null,
    receiveAccountNote: row.receive_account_note ?? null,
  }));
}

function asDocumentType(raw: string): DocumentType {
  if (raw === "PURCHASE_FROM_CUSTOMER" || raw === "STOCK_RECEIPT" || raw === "SALE_TO_CUSTOMER") {
    return raw;
  }
  return "SALE_TO_CUSTOMER";
}

function asSaleTransactionType(raw: unknown): "SALE" | "PREORDER" | "DEPOSIT" {
  if (raw === "PREORDER") return "PREORDER";
  if (raw === "DEPOSIT") return "DEPOSIT";
  return "SALE";
}

function asFulfillmentStatus(
  transactionType: "SALE" | "PREORDER" | "DEPOSIT",
  raw: unknown,
): string {
  const value = typeof raw === "string" && raw.length > 0 ? raw : "";
  if (value) return value;
  return transactionType === "PREORDER" || transactionType === "DEPOSIT" ? "UNFULFILLED" : "DELIVERED";
}

function goldReturnStatusLabel(
  transactionType: "SALE" | "PREORDER" | "DEPOSIT",
  fulfillmentStatus: string,
): string {
  if (transactionType === "PREORDER" || transactionType === "DEPOSIT") {
    if (fulfillmentStatus === "FULFILLED") return "Đã trả vàng";
    if (fulfillmentStatus === "CANCELLED") return "Đã hủy";
    if (fulfillmentStatus === "READY") return "Sẵn sàng giao";
    return "Chưa trả vàng";
  }
  // START - Cursor - sale-fulfillment-label - 26/12/2026
  if (fulfillmentStatus === "CANCELLED") return "Đã hủy";
  if (!fulfillmentStatus || fulfillmentStatus === "DELIVERED" || fulfillmentStatus === "FULFILLED") {
    return "Đã giao";
  }
  return "Chưa giao";
  // END - Cursor - sale-fulfillment-label - 26/12/2026
}

export async function listDocuments(filter: InvoiceListFilter = {}): Promise<InvoiceListPage> {
  const supabase = await createServerSupabase();
  const session = await getPosSession();
  const allBranches = wantsAllBranches(filter.allBranches, session?.role);
  const limit = Math.min(Math.max(filter.limit ?? 5, 1), 50);
  const offset = Math.max(filter.offset ?? 0, 0);
  const { data, error } = await supabase.rpc("pos_list_documents", {
    p_document_type: filter.documentType ?? null,
    p_payment_status: filter.paymentStatus ?? null,
    p_from: filter.from || null,
    p_to: filter.to || null,
    p_q: sanitizeSearch(filter.query ?? "") || null,
    p_limit: limit,
    p_offset: offset,
    p_payment_method: filter.paymentMethod ?? null,
    p_receive_account_kind: filter.receiveAccountKind ?? null,
    p_all_branches: allBranches,
  });
  if (error) throw new Error(error.message);
  const raw = data as {
    items?: Array<Record<string, unknown>>;
    total?: number;
    limit?: number;
    offset?: number;
  } | null;
  return {
    items: (raw?.items ?? []).map((row) => {
      const documentType = asDocumentType(String(row.documentType ?? "SALE_TO_CUSTOMER"));
      const totalDong = Number(row.totalDong ?? 0);
      const paidDong = Number(row.paidDong ?? 0);
      const remainingDong = Number(row.remainingDong ?? 0);
      const isVoided = Boolean(row.isVoided);
      return {
        id: String(row.id),
        invoiceNo: String(row.documentNo ?? ""),
        status: isVoided ? "VOIDED" : "ISSUED",
        totalDong,
        paidDong,
        remainingDong,
        dueDate: null,
        paymentStatus: asPaymentStatus(
          String(row.paymentStatus ?? ""),
          paidDong,
          remainingDong,
          totalDong,
        ),
        issuedAt: String(row.issuedAt ?? ""),
        actorEmail: "",
        customerName: String(row.partyName ?? ""),
        customerPhone: String(row.partyPhone ?? ""),
        customerNo: null,
        isWalkIn: false,
        paymentMethod: String(row.paymentMethod ?? ""),
        saleNo: String(row.refNo ?? ""),
        saleStatus: isVoided ? "VOIDED" : "COMPLETED",
        transactionType: asSaleTransactionType(row.transactionType),
        fulfillmentStatus: asFulfillmentStatus(
          asSaleTransactionType(row.transactionType),
          row.fulfillmentStatus,
        ),
        documentType,
        isVoided,
        note: (() => {
          const rawNote = row.note;
          if (typeof rawNote !== "string") return null;
          const trimmed = rawNote.trim();
          return trimmed.length > 0 ? trimmed : null;
        })(),
        branchName: String(row.branchName ?? ""),
      };
    }),
    total: Number(raw?.total ?? 0),
    limit: Number(raw?.limit ?? limit),
    offset: Number(raw?.offset ?? offset),
  };
}

/** Attach dueDate / lastPaidAt / isVoided for Excel «Ngày hẹn trả tiền» / «Ngày trả tiền» / void TT. */
async function enrichExportDuePaidVoid(
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  items: InvoiceExportRow[],
): Promise<InvoiceExportRow[]> {
  if (items.length === 0) return items;

  const saleNos = [
    ...new Set(
      items
        .filter((row) => row.documentType === "SALE_TO_CUSTOMER" && row.saleNo)
        .map((row) => row.saleNo),
    ),
  ];
  const buyIds = [
    ...new Set(
      items.filter((row) => row.documentType === "PURCHASE_FROM_CUSTOMER").map((row) => row.id),
    ),
  ];
  const receiptIds = [
    ...new Set(
      items.filter((row) => row.documentType === "STOCK_RECEIPT").map((row) => row.id),
    ),
  ];

  const dueBySaleNo = new Map<string, string | null>();
  const voidBySaleNo = new Map<string, boolean>();
  const saleIdByNo = new Map<string, string>();
  const lastPaidBySaleId = new Map<string, string | null>();
  const dueByBuyId = new Map<string, string | null>();
  const voidByBuyId = new Map<string, boolean>();
  const lastPaidByBuyId = new Map<string, string | null>();
  const voidByReceiptId = new Map<string, boolean>();
  // START - Cursor - invoice-staff-display - 24/12/2026
  const saleOperatorIdByNo = new Map<string, string | null>();
  const saleActorByNo = new Map<string, string>();
  const buyActorById = new Map<string, string>();
  const receiptActorById = new Map<string, string>();
  // END - Cursor - invoice-staff-display - 24/12/2026

  for (let i = 0; i < saleNos.length; i += 200) {
    const chunk = saleNos.slice(i, i + 200);
    const { data: sales, error: saleError } = await supabase
      .from("pos_sales")
      .select("id, sale_no, due_date, status, voided_at, operator_staff_id, actor_email, pos_invoices(status, voided_at)") // Cursor - invoice-staff-display - 24/12/2026
      .in("sale_no", chunk);
    if (saleError) throw new Error(saleError.message);
    for (const sale of sales ?? []) {
      const saleNo = String(sale.sale_no);
      const saleId = String(sale.id);
      saleIdByNo.set(saleNo, saleId);
      dueBySaleNo.set(saleNo, sale.due_date ? String(sale.due_date) : null);
      // START - Cursor - invoice-staff-display - 24/12/2026
      saleOperatorIdByNo.set(saleNo, sale.operator_staff_id ? String(sale.operator_staff_id) : null);
      saleActorByNo.set(saleNo, String(sale.actor_email ?? ""));
      // END - Cursor - invoice-staff-display - 24/12/2026
      const inv = firstEmbed(
        sale.pos_invoices as
          | { status: string | null; voided_at: string | null }
          | { status: string | null; voided_at: string | null }[]
          | null,
      );
      const isVoided =
        String(sale.status ?? "") === "VOIDED" ||
        sale.voided_at != null ||
        String(inv?.status ?? "") === "VOIDED" ||
        inv?.voided_at != null;
      voidBySaleNo.set(saleNo, isVoided);
    }
  }

  const saleIds = [...saleIdByNo.values()];
  for (let i = 0; i < saleIds.length; i += 200) {
    const chunk = saleIds.slice(i, i + 200);
    const { data: pays, error: payError } = await supabase
      .from("pos_sale_payments")
      .select("sale_id, paid_at")
      .in("sale_id", chunk)
      .order("paid_at", { ascending: false });
    if (payError) throw new Error(payError.message);
    for (const pay of pays ?? []) {
      const sid = String(pay.sale_id);
      if (lastPaidBySaleId.has(sid)) continue;
      lastPaidBySaleId.set(sid, pay.paid_at ? String(pay.paid_at) : null);
    }
  }

  for (let i = 0; i < buyIds.length; i += 200) {
    const chunk = buyIds.slice(i, i + 200);
    const { data: buys, error: buyError } = await supabase
      .from("pos_buys")
      .select("id, due_date, status, voided_at, actor_email") // Cursor - invoice-staff-display - 24/12/2026
      .in("id", chunk);
    if (buyError) throw new Error(buyError.message);
    for (const buy of buys ?? []) {
      const bid = String(buy.id);
      dueByBuyId.set(bid, buy.due_date ? String(buy.due_date) : null);
      voidByBuyId.set(
        bid,
        String(buy.status ?? "") === "VOIDED" || buy.voided_at != null,
      );
      buyActorById.set(bid, String(buy.actor_email ?? "")); // Cursor - invoice-staff-display - 24/12/2026
    }
    const { data: buyPays, error: buyPayError } = await supabase
      .from("pos_buy_payments")
      .select("buy_id, paid_at")
      .in("buy_id", chunk)
      .order("paid_at", { ascending: false });
    if (buyPayError) throw new Error(buyPayError.message);
    for (const pay of buyPays ?? []) {
      const bid = String(pay.buy_id);
      if (lastPaidByBuyId.has(bid)) continue;
      lastPaidByBuyId.set(bid, pay.paid_at ? String(pay.paid_at) : null);
    }
  }

  for (let i = 0; i < receiptIds.length; i += 200) {
    const chunk = receiptIds.slice(i, i + 200);
    const { data: receipts, error: receiptError } = await supabase
      .from("pos_purchase_receipts")
      .select("id, document_status, status, voided_at, actor_email") // Cursor - invoice-staff-display - 24/12/2026
      .in("id", chunk);
    if (receiptError) throw new Error(receiptError.message);
    for (const receipt of receipts ?? []) {
      const rid = String(receipt.id);
      voidByReceiptId.set(
        rid,
        String(receipt.document_status ?? "") === "CANCELLED" ||
          String(receipt.status ?? "") === "CANCELLED" ||
          receipt.voided_at != null,
      );
      receiptActorById.set(rid, String(receipt.actor_email ?? "")); // Cursor - invoice-staff-display - 24/12/2026
    }
  }

  // START - Cursor - invoice-staff-display - 24/12/2026
  const operatorIds = [
    ...new Set([...saleOperatorIdByNo.values()].filter((id): id is string => Boolean(id))),
  ];
  const staffNameById = new Map<string, string>();
  for (let i = 0; i < operatorIds.length; i += 200) {
    const chunk = operatorIds.slice(i, i + 200);
    const { data: staffs } = await supabase
      .from("pos_staff")
      .select("id, full_name")
      .in("id", chunk);
    for (const s of staffs ?? []) {
      staffNameById.set(String(s.id), String(s.full_name ?? ""));
    }
  }
  const actorShort = (email: string): string => (email ? (email.split("@")[0] ?? email) : "");
  // END - Cursor - invoice-staff-display - 24/12/2026

  return items.map((row) => {
    if (row.documentType === "SALE_TO_CUSTOMER") {
      const saleId = saleIdByNo.get(row.saleNo);
      const isVoided = voidBySaleNo.get(row.saleNo) === true;
      // START - Cursor - invoice-staff-display - 24/12/2026
      const opId = saleOperatorIdByNo.get(row.saleNo) ?? null;
      const opName =
        (opId ? staffNameById.get(opId) : null) || actorShort(saleActorByNo.get(row.saleNo) ?? "");
      // END - Cursor - invoice-staff-display - 24/12/2026
      return {
        ...row,
        dueDate: dueBySaleNo.get(row.saleNo) ?? row.dueDate ?? null,
        lastPaidAt: (saleId ? lastPaidBySaleId.get(saleId) : null) ?? null,
        isVoided,
        status: isVoided ? "VOIDED" : row.status,
        saleStatus: isVoided ? "VOIDED" : row.saleStatus,
        operatorName: opName, // Cursor - invoice-staff-display - 24/12/2026
      };
    }
    if (row.documentType === "PURCHASE_FROM_CUSTOMER") {
      const isVoided = voidByBuyId.get(row.id) === true;
      return {
        ...row,
        dueDate: dueByBuyId.get(row.id) ?? row.dueDate ?? null,
        lastPaidAt: lastPaidByBuyId.get(row.id) ?? null,
        isVoided,
        status: isVoided ? "VOIDED" : row.status,
        saleStatus: isVoided ? "VOIDED" : row.saleStatus,
        operatorName: actorShort(buyActorById.get(row.id) ?? ""), // Cursor - invoice-staff-display - 24/12/2026
      };
    }
    if (row.documentType === "STOCK_RECEIPT") {
      const isVoided = voidByReceiptId.get(row.id) === true;
      return {
        ...row,
        dueDate: null,
        lastPaidAt: null,
        isVoided,
        status: isVoided ? "VOIDED" : row.status,
        saleStatus: isVoided ? "VOIDED" : row.saleStatus,
        operatorName: actorShort(receiptActorById.get(row.id) ?? ""), // Cursor - invoice-staff-display - 24/12/2026
      };
    }
    return row;
  });
}

export async function exportDocuments(filter: InvoiceListFilter = {}): Promise<InvoiceExportPage> {
  const supabase = await createServerSupabase();
  // Chunk callers pass 1..5000; «Tất cả» (0) still allowed for a single RPC (prefer batching in action).
  const exportLimit =
    filter.limit == null || filter.limit <= 0
      ? 5000
      : Math.min(Math.max(filter.limit, 1), 5000);
  const exportOffset = Math.max(filter.offset ?? 0, 0);
  const session = await getPosSession();
  const allBranches = wantsAllBranches(filter.allBranches, session?.role);
  const { data, error } = await supabase.rpc("pos_export_documents", {
    p_document_type: filter.documentType ?? null,
    p_payment_status: filter.paymentStatus ?? null,
    p_from: filter.from || null,
    p_to: filter.to || null,
    p_q: sanitizeSearch(filter.query ?? "") || null,
    p_limit: exportLimit,
    p_payment_method: filter.paymentMethod ?? null,
    p_receive_account_kind: filter.receiveAccountKind ?? null,
    p_offset: exportOffset,
    // START - Cursor - invoice-export-gold - 22/12/2026
    p_transaction_type: filter.transactionType ?? null,
    p_fulfillment: filter.fulfillment ?? null,
    p_gold_delivery: filter.goldDelivery ?? null,
    // END - Cursor - invoice-export-gold - 22/12/2026
    p_all_branches: allBranches,
  });
  if (error) {
    const raw = error.message || "";
    if (/statement timeout|canceling statement/i.test(raw)) {
      throw new Error(
        "Xuất CSV quá lâu (timeout DB). Thu hẹp khoảng ngày hoặc chọn giới hạn nhỏ hơn (500/200).",
      );
    }
    throw new Error(raw || "Không xuất được chứng từ (RPC pos_export_documents).");
  }
  const raw = data as {
    items?: Array<Record<string, unknown>>;
    total?: number;
    limit?: number;
    offset?: number;
    exportedDocuments?: number;
  } | null;
  const items = (raw?.items ?? []).map((row) => {
      const documentType = asDocumentType(String(row.documentType ?? "SALE_TO_CUSTOMER"));
      const totalDong = Number(row.totalDong ?? 0);
      const paidDong = Number(row.paidDong ?? 0);
      const remainingDong = Number(row.remainingDong ?? 0);
      const quantityRaw = row.quantity;
      const weightRaw = row.weightChi;
      return {
        id: String(row.id),
        invoiceNo: String(row.documentNo ?? ""),
        status: "ISSUED",
        totalDong,
        paidDong,
        remainingDong,
        dueDate: null,
        paymentStatus: asPaymentStatus(
          String(row.paymentStatus ?? ""),
          paidDong,
          remainingDong,
          totalDong,
        ),
        issuedAt: String(row.issuedAt ?? ""),
        actorEmail: "",
        customerName: String(row.partyName ?? ""),
        customerPhone: String(row.partyPhone ?? ""),
        customerNo: null,
        isWalkIn: false,
        paymentMethod: String(row.paymentMethod ?? ""),
        saleNo: String(row.refNo ?? ""),
        saleStatus: "COMPLETED",
        transactionType: asSaleTransactionType(row.transactionType),
        fulfillmentStatus: asFulfillmentStatus(
          asSaleTransactionType(row.transactionType),
          row.fulfillmentStatus,
        ),
        documentType,
        productName: String(row.productName ?? ""),
        quantity: quantityRaw == null || quantityRaw === "" ? null : Number(quantityRaw),
        weightChi: weightRaw == null || weightRaw === "" ? null : Number(weightRaw),
        brandName: String(row.brandName ?? ""),
        purity:
          row.purity == null || row.isSilver === true
            ? ""
            : formatGoldAgeInvoiceDisplay(String(row.purity)), // Cursor - silver-no-hl - 18/12/2026
        unitPriceDong:
          row.unitPriceDong == null || row.unitPriceDong === ""
            ? null
            : Number(row.unitPriceDong),
        // START - ECO0692_ANHNT - invoice-export-perf - 14/12/2026
        // RPC trả referenceUnitPriceDong (raw); không round-trip attach sale_items.
        referenceUnitPriceDong:
          row.referenceUnitPriceDong == null || row.referenceUnitPriceDong === ""
            ? null
            : Number(row.referenceUnitPriceDong),
        // END - ECO0692_ANHNT - invoice-export-perf - 14/12/2026
        // START - ECO0692_ANHNT - invoice-excel-cost-preadj - 14/12/2026
        costUnitPriceDong:
          row.costUnitPriceDong == null || row.costUnitPriceDong === ""
            ? null
            : Number(row.costUnitPriceDong),
        // END - ECO0692_ANHNT - invoice-excel-cost-preadj - 14/12/2026
        note: String(row.note ?? ""),
        branchName: String(row.branchName ?? ""),
        pickupDueAt: row.pickupDueAt ? String(row.pickupDueAt) : null,
        goldDeliveredAt: row.goldDeliveredAt ? String(row.goldDeliveredAt) : null,
        // START - Cursor - invoice-export-gold - 22/12/2026
        goldReturnStatus:
          documentType === "SALE_TO_CUSTOMER"
            ? goldReturnStatusLabel(
                asSaleTransactionType(row.transactionType),
                asFulfillmentStatus(asSaleTransactionType(row.transactionType), row.fulfillmentStatus),
              )
            : "",
        // END - Cursor - invoice-export-gold - 22/12/2026
        firstPaidDong:
          row.firstPaidDong == null || row.firstPaidDong === ""
            ? null
            : Number(row.firstPaidDong),
        secondPaidDong:
          row.secondPaidDong == null || row.secondPaidDong === ""
            ? null
            : Number(row.secondPaidDong),
        transferAccountTt: "",
      };
    });

  // START - ECO0692_ANHNT - invoice-export-perf - 14/12/2026
  // Fast path: skip secondary enrichment (gold TT / receive-account lookups).
  // Core RPC already carries payment splits + referenceUnitPriceDong.
  // Still attach due/paid/void for Excel columns (light lookups).
  if (filter.skipExportEnrichment) {
    const enriched = await enrichExportDuePaidVoid(
      supabase,
      items.map((row) => ({
        ...row,
        goldReturnStatus: row.goldReturnStatus || "",
        transferAccountTt: row.transferAccountTt || "",
      })),
    );
    return {
      items: enriched,
      total: Number(raw?.total ?? 0),
      limit: Number(raw?.limit ?? exportLimit),
      offset: Number(raw?.offset ?? exportOffset),
      exportedDocuments: Number(raw?.exportedDocuments ?? 0),
    };
  }
  // END - ECO0692_ANHNT - invoice-export-perf - 14/12/2026

  const saleNos = [
    ...new Set(
      items
        .filter((row) => row.documentType === "SALE_TO_CUSTOMER" && row.saleNo)
        .map((row) => row.saleNo),
    ),
  ];
  const goldBySale = new Map<string, { transactionType: string; fulfillmentStatus: string }>();
  const saleIdByNo = new Map<string, string>();
  for (let i = 0; i < saleNos.length; i += 200) {
    const chunk = saleNos.slice(i, i + 200);
    const { data: sales, error: saleError } = await supabase
      .from("pos_sales")
      .select("id, sale_no, transaction_type, fulfillment_status")
      .in("sale_no", chunk);
    if (saleError) throw new Error(saleError.message);
    for (const sale of sales ?? []) {
      const saleNo = String(sale.sale_no);
      saleIdByNo.set(saleNo, String(sale.id));
      goldBySale.set(saleNo, {
        transactionType: String(sale.transaction_type ?? "SALE"),
        fulfillmentStatus: String(sale.fulfillment_status ?? ""),
      });
    }
  }

  type TtMeta = { kind: string | null; note: string | null };
  const ttBySaleId = new Map<string, TtMeta>();
  const saleIds = [...saleIdByNo.values()];
  for (let i = 0; i < saleIds.length; i += 200) {
    const chunk = saleIds.slice(i, i + 200);
    const { data: pays, error: payError } = await supabase
      .from("pos_sale_payments")
      .select("sale_id, receive_account_kind, receive_account_note, paid_at, id")
      .in("sale_id", chunk)
      .eq("payment_method", "TRANSFER")
      .order("paid_at", { ascending: true });
    if (payError) throw new Error(payError.message);
    for (const pay of pays ?? []) {
      const sid = String(pay.sale_id);
      if (ttBySaleId.has(sid)) continue;
      ttBySaleId.set(sid, {
        kind:
          pay.receive_account_kind === "COMPANY" || pay.receive_account_kind === "PERSONAL"
            ? String(pay.receive_account_kind)
            : null,
        note: (pay.receive_account_note as string | null) ?? null,
      });
    }
    const missing = chunk.filter((id) => !ttBySaleId.has(id));
    if (missing.length === 0) continue;
    const { data: ycs, error: ycError } = await supabase
      .from("pos_employee_cash_requests")
      .select("source_id, receive_account_kind, receive_account_note, created_at")
      .eq("source_type", "sale")
      .in("source_id", missing)
      .eq("payment_method", "TRANSFER")
      .neq("status", "REJECTED")
      .order("created_at", { ascending: true });
    if (ycError) throw new Error(ycError.message);
    for (const yc of ycs ?? []) {
      const sid = String(yc.source_id);
      if (ttBySaleId.has(sid)) continue;
      ttBySaleId.set(sid, {
        kind:
          yc.receive_account_kind === "COMPANY" || yc.receive_account_kind === "PERSONAL"
            ? String(yc.receive_account_kind)
            : null,
        note: (yc.receive_account_note as string | null) ?? null,
      });
    }
  }

  const buyIds = [
    ...new Set(
      items
        .filter((row) => row.documentType === "PURCHASE_FROM_CUSTOMER")
        .map((row) => row.id),
    ),
  ];
  const ttByBuyId = new Map<string, TtMeta>();
  for (let i = 0; i < buyIds.length; i += 200) {
    const chunk = buyIds.slice(i, i + 200);
    const { data: buys, error: buyError } = await supabase
      .from("pos_buys")
      .select("id, receive_account_kind, receive_account_note")
      .in("id", chunk);
    if (buyError) throw new Error(buyError.message);
    for (const buy of buys ?? []) {
      ttByBuyId.set(String(buy.id), {
        kind:
          buy.receive_account_kind === "COMPANY" || buy.receive_account_kind === "PERSONAL"
            ? String(buy.receive_account_kind)
            : null,
        note: (buy.receive_account_note as string | null) ?? null,
      });
    }
    const { data: buyPays, error: buyPayError } = await supabase
      .from("pos_buy_payments")
      .select("buy_id, receive_account_kind, receive_account_note, paid_at")
      .in("buy_id", chunk)
      .eq("payment_method", "TRANSFER")
      .order("paid_at", { ascending: true });
    if (buyPayError) throw new Error(buyPayError.message);
    for (const pay of buyPays ?? []) {
      const bid = String(pay.buy_id);
      const kind =
        pay.receive_account_kind === "COMPANY" || pay.receive_account_kind === "PERSONAL"
          ? String(pay.receive_account_kind)
          : null;
      if (!kind) continue;
      ttByBuyId.set(bid, {
        kind,
        note: (pay.receive_account_note as string | null) ?? null,
      });
    }
  }

  const withTt = items.map((row) => {
    let next = row;
    let ttMeta: TtMeta | undefined;
    if (row.documentType === "SALE_TO_CUSTOMER") {
      const gold = goldBySale.get(row.saleNo);
      if (gold) {
        const transactionType = asSaleTransactionType(gold.transactionType);
        const fulfillmentStatus = asFulfillmentStatus(
          transactionType,
          gold.fulfillmentStatus,
        );
        next = {
          ...row,
          transactionType,
          fulfillmentStatus,
          goldReturnStatus: goldReturnStatusLabel(transactionType, fulfillmentStatus),
        };
      }
      const saleId = saleIdByNo.get(row.saleNo);
      ttMeta = saleId ? ttBySaleId.get(saleId) : undefined;
    } else if (row.documentType === "PURCHASE_FROM_CUSTOMER") {
      ttMeta = ttByBuyId.get(row.id);
    }

    return {
      ...next,
      transferAccountTt: formatTransferAccountTtLabel({
        paymentMethod: next.paymentMethod,
        receiveAccountKind: ttMeta?.kind,
        receiveAccountNote: ttMeta?.note,
      }),
    };
  });

  const enriched = await enrichExportDuePaidVoid(supabase, withTt);
  return {
    items: enriched,
    total: Number(raw?.total ?? 0),
    limit: Number(raw?.limit ?? exportLimit),
    offset: Number(raw?.offset ?? exportOffset),
    exportedDocuments: Number(raw?.exportedDocuments ?? 0),
  };
}
