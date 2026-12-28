"use server";

import { addVnCalendarDays, formatVnIsoDate } from "@/shared/lib/datetime";
import { readCurrentBranchId } from "@/shared/lib/branch-stock";
import { getPosSession } from "@/shared/auth/session";
import { wantsAllBranches } from "@/modules/branch/scope";
import { createServerSupabase } from "@/shared/supabase/server";
import type {
  PurchaseReportFilters,
  PurchaseReportSnapshot,
  ReportingSnapshot,
  StaffSalesRow,
  TransactionExportRow,
} from "./types";

function fillDailyRange(
  from: string,
  to: string,
  daily: ReportingSnapshot["daily"],
): ReportingSnapshot["daily"] {
  const map = new Map(daily.map((row) => [row.date, row]));
  const filled: ReportingSnapshot["daily"] = [];
  let cursor = from;
  while (cursor <= to) {
    filled.push(
      map.get(cursor) ?? {
        date: cursor,
        revenueDong: 0,
        invoiceCount: 0,
      },
    );
    cursor = addVnCalendarDays(cursor, 1);
  }
  return filled;
}

function mapSnapshot(raw: Record<string, unknown>): ReportingSnapshot {
  const from = String(raw.from);
  const to = String(raw.to);
  const daily = ((raw.daily ?? []) as Array<Record<string, unknown>>).map((row) => ({
    date: String(row.date),
    revenueDong: Number(row.revenue_dong),
    invoiceCount: Number(row.invoice_count),
  }));

  return {
    from,
    to,
    totalRevenueDong: Number(raw.total_revenue_dong),
    invoiceCount: Number(raw.invoice_count),
    avgInvoiceDong: Number(raw.avg_invoice_dong),
    returnsTotalDong: Number(raw.returns_total_dong),
    netRevenueDong: Number(raw.net_revenue_dong),
    daily: fillDailyRange(from, to, daily),
    topProducts: ((raw.top_products ?? []) as Array<Record<string, unknown>>).map((row) => ({
      sku: String(row.sku),
      name: String(row.name),
      quantitySold: Number(row.quantity_sold),
      weightChiSold: Number(row.weight_chi_sold ?? 0),
      revenueDong: Number(row.revenue_dong),
    })),
  };
}

/** Total weight (chi) sold per SKU from sale-item snapshots in range. */
async function loadTopProductWeights(
  from: string,
  to: string,
  skus: string[],
  allBranches = false,
): Promise<Map<string, number>> {
  const weights = new Map<string, number>();
  if (skus.length === 0) return weights;

  const supabase = await createServerSupabase();
  let builder = supabase
    .from("pos_sale_items")
    .select(
      "quantity, weight_chi, pos_skus!inner(sku), pos_sales!inner(status, completed_at, branch_id)",
    )
    .eq("pos_sales.status", "COMPLETED")
    .gte("pos_sales.completed_at", `${from}T00:00:00+07:00`)
    .lte("pos_sales.completed_at", `${to}T23:59:59.999+07:00`)
    .in("pos_skus.sku", skus);
  if (!allBranches) {
    builder = builder.eq("pos_sales.branch_id", await readCurrentBranchId(supabase));
  }
  const { data, error } = await builder;

  if (error) throw new Error(error.message);

  for (const row of data ?? []) {
    const skuEmbed = row.pos_skus as { sku: string } | { sku: string }[] | null;
    const sku = Array.isArray(skuEmbed) ? skuEmbed[0]?.sku : skuEmbed?.sku;
    if (!sku) continue;
    const add = Number(row.quantity) * Number(row.weight_chi);
    weights.set(sku, (weights.get(sku) ?? 0) + add);
  }
  return weights;
}

export async function getReportingSnapshot(
  from: string,
  to: string,
  allBranches = false,
): Promise<ReportingSnapshot> {
  const supabase = await createServerSupabase();
  const session = await getPosSession();
  const scopedAll = wantsAllBranches(allBranches, session?.role);
  const { data, error } = await supabase.rpc("pos_get_reporting", {
    p_from: from,
    p_to: to,
    p_actor_email: null,
    p_all_branches: scopedAll,
  });
  if (error) throw new Error(error.message);
  const snapshot = mapSnapshot(data as Record<string, unknown>);
  const weightBySku = await loadTopProductWeights(
    snapshot.from,
    snapshot.to,
    snapshot.topProducts.map((row) => row.sku),
    scopedAll,
  );
  return {
    ...snapshot,
    topProducts: snapshot.topProducts.map((row) => ({
      ...row,
      weightChiSold: weightBySku.get(row.sku) ?? row.weightChiSold,
    })),
  };
}

function mapStaffSalesRow(raw: Record<string, unknown>): StaffSalesRow {
  return {
    actorEmail: String(raw.actorEmail ?? ""),
    invoiceCount: Number(raw.invoiceCount ?? 0),
    grossDong: Number(raw.grossDong ?? 0),
    collectedDong: Number(raw.collectedDong ?? 0),
    remainingDong: Number(raw.remainingDong ?? 0),
  };
}

function mapTransactionExportRow(raw: Record<string, unknown>): TransactionExportRow {
  const type = String(raw.type ?? "") === "BUY" ? "BUY" : "SELL";
  return {
    type,
    code: String(raw.code ?? ""),
    invoiceNo: raw.invoiceNo == null || raw.invoiceNo === "" ? null : String(raw.invoiceNo),
    customerName: String(raw.customerName ?? ""),
    customerPhone: String(raw.customerPhone ?? ""),
    totalDong: Number(raw.totalDong ?? 0),
    lineTotalDong: Number(
      raw.lineTotalDong ?? raw.totalDong ?? 0,
    ),
    paidDong: Number(raw.paidDong ?? 0),
    remainingDong: Number(
      raw.remainingDong ??
        Number(raw.totalDong ?? 0) - Number(raw.paidDong ?? 0),
    ),
    paymentStatus: String(raw.paymentStatus ?? ""),
    paymentMethod:
      raw.paymentMethod == null || raw.paymentMethod === ""
        ? null
        : String(raw.paymentMethod),
    dueDate: raw.dueDate == null || raw.dueDate === "" ? null : String(raw.dueDate),
    lastPaidAt:
      raw.lastPaidAt == null || raw.lastPaidAt === "" ? null : String(raw.lastPaidAt),
    actorEmail: String(raw.actorEmail ?? ""),
    completedAt: String(raw.completedAt ?? ""),
    quantitySold: Number(raw.quantitySold ?? 0),
    weightChiSold: Number(raw.weightChiSold ?? 0),
    sku: String(raw.sku ?? ""),
    brandName: String(raw.brandName ?? ""),
    productName: String(raw.productName ?? ""),
    purity: raw.purity == null ? "" : String(raw.purity),
    realPurity: raw.realPurity == null ? "" : String(raw.realPurity),
    unitPriceDong: Number(raw.unitPriceDong ?? 0),
    currentUnitPriceDong:
      raw.currentUnitPriceDong == null || raw.currentUnitPriceDong === ""
        ? null
        : Number(raw.currentUnitPriceDong),
    referenceUnitPriceDong:
      raw.referenceUnitPriceDong == null || raw.referenceUnitPriceDong === ""
        ? null
        : Number(raw.referenceUnitPriceDong),
    costUnitPriceDong:
      raw.costUnitPriceDong == null || raw.costUnitPriceDong === ""
        ? null
        : Number(raw.costUnitPriceDong),
    customerCccd: String(raw.customerCccd ?? ""),
    note: String(raw.note ?? ""),
    goldReturnStatus: String(raw.goldReturnStatus ?? ""),
    goldReturnDueAt:
      raw.goldReturnDueAt == null || raw.goldReturnDueAt === ""
        ? null
        : String(raw.goldReturnDueAt),
    goldReturnedAt:
      raw.goldReturnedAt == null || raw.goldReturnedAt === ""
        ? null
        : String(raw.goldReturnedAt),
    laborFinalDong: Number(raw.laborFinalDong ?? 0),
    extraChargesDong: Number(raw.extraChargesDong ?? 0),
    voucherCodes: "",
    voucherDiscountDong: 0,
    voucherFormLabel: "", // ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
    voucherOrderMergeKey: null, // ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
    isVoided: raw.isVoided === true, // Cursor - report-excel-void-metal - 22/12/2026
    metalClass: String(raw.metalClass ?? ""), // Cursor - report-excel-void-metal - 22/12/2026
    branchName: String(raw.branchName ?? ""),
  };
}

export async function getStaffSalesReport(
  from: string,
  to: string,
  allBranches = false,
): Promise<StaffSalesRow[]> {
  const supabase = await createServerSupabase();
  const session = await getPosSession();
  const { data, error } = await supabase.rpc("pos_report_staff_sales", {
    p_from: from,
    p_to: to,
    p_all_branches: wantsAllBranches(allBranches, session?.role),
  });
  if (error) throw new Error(error.message);
  const rows = Array.isArray(data) ? data : [];
  return rows.map((row) => mapStaffSalesRow(row as Record<string, unknown>));
}

export async function getTransactionExport(
  from: string,
  to: string,
  mspQuery?: string | null,
  allBranches = false,
): Promise<TransactionExportRow[]> {
  const { EXPORT_MAX_ROWS, limitExportRows } = await import("@/shared/lib/csv");
  const supabase = await createServerSupabase();
  const session = await getPosSession();
  const { data, error } = await supabase.rpc("pos_export_transactions", {
    p_from: from,
    p_to: to,
    p_all_branches: wantsAllBranches(allBranches, session?.role),
  });
  if (error) throw new Error(error.message);
  let rows = Array.isArray(data)
    ? data.map((row) => mapTransactionExportRow(row as Record<string, unknown>))
    : [];

  // P7: filter by MSP→SKU only when a real piece/unit link exists (no invented history MSP).
  const msp = String(mspQuery || "").trim();
  if (msp.length >= 2) {
    try {
      const { findSkuIdsByMspQuery } = await import("@/modules/label-print/msp-search");
      const skuIds = await findSkuIdsByMspQuery(msp);
      if (skuIds.length === 0) {
        rows = [];
      } else {
        const { data: skus, error: skuError } = await supabase
          .from("pos_skus")
          .select("sku")
          .in("id", skuIds);
        if (skuError) throw new Error(skuError.message);
        const skuCodes = new Set(
          (skus ?? []).map((row) => String(row.sku || "").toLowerCase()).filter(Boolean),
        );
        rows = rows.filter((row) => skuCodes.has(String(row.sku || "").toLowerCase()));
      }
    } catch {
      // Keep unfiltered export if MSP lookup fails.
    }
  }

  // PERF-014: hard cap server-side even if RPC returns more
  const capped = limitExportRows(rows, EXPORT_MAX_ROWS);
  // START - ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
  const { listSaleVoucherSnapshotsByInvoiceNos } = await import("@/modules/voucher/query");
  const { allocateSaleVouchersToLines } = await import("@/modules/voucher/line-allocation");
  const isSellWithInvoice = (row: TransactionExportRow) => row.type === "SELL" && Boolean(row.invoiceNo);
  const snapshotsByInvoice = await listSaleVoucherSnapshotsByInvoiceNos(
    capped.filter(isSellWithInvoice).map((row) => row.invoiceNo as string),
  );
  if (snapshotsByInvoice.size === 0) return capped;

  const out = [...capped];
  const lineIndexesByInvoice = new Map<string, number[]>();
  out.forEach((row, index) => {
    if (!isSellWithInvoice(row) || !snapshotsByInvoice.has(row.invoiceNo as string)) return;
    const key = `${row.code}|${row.invoiceNo}`;
    const list = lineIndexesByInvoice.get(key) ?? [];
    list.push(index);
    lineIndexesByInvoice.set(key, list);
  });
  for (const [key, indexes] of lineIndexesByInvoice) {
    const invoiceNo = key.slice(key.indexOf("|") + 1);
    const allocations = allocateSaleVouchersToLines(
      indexes.map((i) => ({ sku: out[i].sku, metalClass: out[i].metalClass })),
      snapshotsByInvoice.get(invoiceNo) ?? [],
    );
    indexes.forEach((rowIndex, position) => {
      const allocation = allocations[position];
      if (!allocation) return;
      out[rowIndex] = {
        ...out[rowIndex],
        voucherCodes: allocation.code,
        voucherDiscountDong: allocation.discountDong,
        voucherFormLabel: allocation.formLabel,
        voucherOrderMergeKey: allocation.orderMergeKey,
      };
    });
  }
  return out;
  // END - ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
}

function fillPurchaseDaily(
  from: string,
  to: string,
  daily: PurchaseReportSnapshot["daily"],
): PurchaseReportSnapshot["daily"] {
  const map = new Map(daily.map((row) => [row.date, row]));
  const filled: PurchaseReportSnapshot["daily"] = [];
  let cursor = from;
  while (cursor <= to) {
    filled.push(
      map.get(cursor) ?? {
        date: cursor,
        purchaseDong: 0,
        sellDong: 0,
        voucherCount: 0,
      },
    );
    cursor = addVnCalendarDays(cursor, 1);
  }
  return filled;
}

export async function getPurchaseReportSnapshot(
  filters: PurchaseReportFilters,
): Promise<PurchaseReportSnapshot> {
  const { from, to } = filters;
  const brandId = filters.brandId?.trim() || null;
  const skuId = filters.skuId?.trim() || null;
  const actorEmail = filters.actorEmail?.trim() || null;
  const mspQuery = filters.mspQuery?.trim() || null;

  const supabase = await createServerSupabase();
  const session = await getPosSession();
  const scopedAll = wantsAllBranches(filters.allBranches, session?.role);
  const branchId = scopedAll ? null : await readCurrentBranchId(supabase);
  const fromIso = `${from}T00:00:00+07:00`;
  const toIso = `${to}T23:59:59.999+07:00`;

  let mspSkuIds = new Set<string>();
  if (mspQuery && mspQuery.length >= 2) {
    try {
      const { findSkuIdsByMspQuery } = await import("@/modules/label-print/msp-search");
      mspSkuIds = new Set(await findSkuIdsByMspQuery(mspQuery));
    } catch {
      mspSkuIds = new Set();
    }
  }

  let buysQ = supabase
    .from("pos_buys")
    .select(
      "id, buy_no, total_dong, completed_at, actor_email, customer_name_snapshot, pos_buy_items(quantity, total_price_dong, sku_id, brand_id, brand_name, product_name_snapshot, pos_skus(sku, name))",
    )
    .eq("status", "COMPLETED")
    .gte("completed_at", fromIso)
    .lte("completed_at", toIso)
    .order("completed_at", { ascending: false });
  let salesQ = supabase
    .from("pos_sales")
    .select("total_dong, completed_at, pos_sale_items(quantity)")
    .eq("status", "COMPLETED")
    .gte("completed_at", fromIso)
    .lte("completed_at", toIso);
  if (branchId) {
    buysQ = buysQ.eq("branch_id", branchId);
    salesQ = salesQ.eq("branch_id", branchId);
  }
  const [{ data: buys, error: buyError }, { data: sales, error: saleError }, brandsRpc, skusRes] =
    await Promise.all([
      buysQ,
      salesQ,
      supabase.rpc("pos_list_brands"),
      supabase
        .from("pos_skus")
        .select("id, sku, name")
        .eq("is_active", true)
        .order("name", { ascending: true })
        .limit(500),
    ]);

  if (buyError) throw new Error(buyError.message);
  if (saleError) throw new Error(saleError.message);

  type BuyItem = {
    quantity: number;
    total_price_dong: number;
    sku_id: string | null;
    brand_id: string | null;
    brand_name: string | null;
    product_name_snapshot: string | null;
    pos_skus: { sku: string; name: string } | { sku: string; name: string }[] | null;
  };

  const matchItemSku = (item: BuyItem) => {
    if (skuId && item.sku_id !== skuId) return false;
    if (mspQuery && mspQuery.length >= 2) {
      if (mspSkuIds.size === 0) return false;
      return item.sku_id != null && mspSkuIds.has(item.sku_id);
    }
    return true;
  };

  const filteredBuys = (buys ?? []).filter((buy) => {
    if (actorEmail && String(buy.actor_email ?? "") !== actorEmail) return false;
    const items = (buy.pos_buy_items ?? []) as BuyItem[];
    if (!brandId && !skuId && !(mspQuery && mspQuery.length >= 2)) return true;
    return items.some((item) => {
      const matchBrand = !brandId || item.brand_id === brandId;
      return matchBrand && matchItemSku(item);
    });
  });

  const dailyMap = new Map<string, { purchaseDong: number; sellDong: number; voucherCount: number }>();
  const productMap = new Map<
    string,
    { skuId: string; sku: string; name: string; quantity: number; totalDong: number }
  >();
  const brandMap = new Map<
    string,
    { brandId: string | null; brandName: string; quantity: number; totalDong: number }
  >();
  const staffSet = new Set<string>();
  const history: PurchaseReportSnapshot["history"] = [];

  let totalPurchaseDong = 0;
  let quantityPurchased = 0;
  let voucherCount = 0;

  for (const buy of filteredBuys) {
    const day = formatVnIsoDate(String(buy.completed_at));
    const items = ((buy.pos_buy_items ?? []) as BuyItem[]).filter((item) => {
      const matchBrand = !brandId || item.brand_id === brandId;
      return matchBrand && matchItemSku(item);
    });
    if (items.length === 0) continue;

    const buyTotal =
      brandId || skuId || (mspQuery && mspQuery.length >= 2)
        ? items.reduce((sum, item) => sum + Number(item.total_price_dong), 0)
        : Number(buy.total_dong);
    const buyQty = items.reduce((sum, item) => sum + Number(item.quantity), 0);

    totalPurchaseDong += buyTotal;
    quantityPurchased += buyQty;
    voucherCount += 1;

    const dayRow = dailyMap.get(day) ?? { purchaseDong: 0, sellDong: 0, voucherCount: 0 };
    dayRow.purchaseDong += buyTotal;
    dayRow.voucherCount += 1;
    dailyMap.set(day, dayRow);

    if (buy.actor_email) staffSet.add(String(buy.actor_email));

    history.push({
      buyNo: String(buy.buy_no),
      completedAt: String(buy.completed_at),
      actorEmail: String(buy.actor_email ?? ""),
      customerName: String(buy.customer_name_snapshot ?? "Khách"),
      totalDong: buyTotal,
      quantity: buyQty,
    });

    for (const item of items) {
      const skuEmbed = Array.isArray(item.pos_skus) ? item.pos_skus[0] : item.pos_skus;
      const key = item.sku_id ?? skuEmbed?.sku ?? item.product_name_snapshot ?? "unknown";
      const current = productMap.get(key) ?? {
        skuId: item.sku_id ?? key,
        sku: skuEmbed?.sku ?? "",
        name: skuEmbed?.name ?? item.product_name_snapshot ?? "Sản phẩm",
        quantity: 0,
        totalDong: 0,
      };
      current.quantity += Number(item.quantity);
      current.totalDong += Number(item.total_price_dong);
      productMap.set(key, current);

      const brandKey = item.brand_id ?? item.brand_name ?? "none";
      const brandRow = brandMap.get(brandKey) ?? {
        brandId: item.brand_id,
        brandName: item.brand_name?.trim() || "Không thương hiệu",
        quantity: 0,
        totalDong: 0,
      };
      brandRow.quantity += Number(item.quantity);
      brandRow.totalDong += Number(item.total_price_dong);
      brandMap.set(brandKey, brandRow);
    }
  }

  let totalSellDong = 0;
  let quantitySold = 0;
  for (const sale of sales ?? []) {
    const day = formatVnIsoDate(String(sale.completed_at));
    const sellTotal = Number(sale.total_dong);
    totalSellDong += sellTotal;
    const items = (sale.pos_sale_items ?? []) as Array<{ quantity: number }>;
    for (const item of items) quantitySold += Number(item.quantity);
    const dayRow = dailyMap.get(day) ?? { purchaseDong: 0, sellDong: 0, voucherCount: 0 };
    dayRow.sellDong += sellTotal;
    dailyMap.set(day, dayRow);
  }

  const brandOptions = Array.isArray(brandsRpc.data)
    ? (brandsRpc.data as Array<{ id: string; name: string }>).map((b) => ({
        id: String(b.id),
        label: String(b.name),
      }))
    : [];

  const productOptions = (skusRes.data ?? []).map((row) => ({
    id: String(row.id),
    label: `${row.sku} - ${row.name}`,
  }));

  return {
    from,
    to,
    totalPurchaseDong,
    quantityPurchased,
    voucherCount,
    totalSellDong,
    quantitySold,
    daily: fillPurchaseDaily(from, to, [...dailyMap.entries()].map(([date, row]) => ({ date, ...row }))),
    topProducts: [...productMap.values()]
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 10),
    topBrands: [...brandMap.values()]
      .sort((a, b) => b.totalDong - a.totalDong)
      .slice(0, 10),
    history: history.slice(0, 50),
    filterOptions: {
      brands: brandOptions,
      products: productOptions,
      staff: [...staffSet].sort().map((email) => ({ id: email, label: email })),
    },
  };
}
