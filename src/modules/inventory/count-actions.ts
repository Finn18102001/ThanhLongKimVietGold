"use server";

import { revalidatePath } from "next/cache";
import { assertAdminWrite } from "@/shared/auth/assert";
import {
  actionFail,
  actionOk,
  formatActionError,
  type ActionResult,
} from "@/shared/lib/action-result";
import { formatVnIsoDate } from "@/shared/lib/datetime";
import { readCurrentBranchId } from "@/shared/lib/branch-stock";
import { createServerSupabase } from "@/shared/supabase/server";
import type { StockCountListRow, StockCountSession } from "./count-types";
import { fetchSkuPurityMap, listStock } from "./query";

function revalidateCount() {
  revalidatePath("/inventory/count");
  revalidatePath("/inventory");
  revalidatePath("/audit");
}

/** PostgREST `.in()` via GET blows past URL limits → TypeError: fetch failed. */
const IN_CHUNK = 80; // TLKV - stock count batch - 01/12/2026

function chunkIds(ids: string[], size = IN_CHUNK): string[][] {
  const out: string[][] = [];
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size));
  return out;
}

function mapSession(raw: Record<string, unknown>): StockCountSession {
  const summary = (raw.summary ?? {}) as Record<string, number>;
  return {
    id: String(raw.id),
    countNo: String(raw.count_no),
    warehouse: String(raw.warehouse),
    scopeType: raw.scope_type as StockCountSession["scopeType"],
    scopeValue: raw.scope_value ? String(raw.scope_value) : null,
    status: raw.status as StockCountSession["status"],
    note: raw.note ? String(raw.note) : null,
    actorEmail: String(raw.actor_email),
    approvedBy: raw.approved_by ? String(raw.approved_by) : null,
    rejectedReason: raw.rejected_reason ? String(raw.rejected_reason) : null,
    createdAt: String(raw.created_at),
    submittedAt: raw.submitted_at ? String(raw.submitted_at) : null,
    approvedAt: raw.approved_at ? String(raw.approved_at) : null,
    completedAt: raw.completed_at ? String(raw.completed_at) : null,
    summary: {
      totalLines: Number(summary.total_lines ?? 0),
      matchCount: Number(summary.match_count ?? 0),
      excessCount: Number(summary.excess_count ?? 0),
      lackCount: Number(summary.lack_count ?? 0),
      pendingCount: Number(summary.pending_count ?? 0),
    },
    items: ((raw.items ?? []) as Array<Record<string, unknown>>).map((item) => ({
      id: String(item.id),
      skuId: String(item.sku_id),
      sku: String(item.sku),
      name: String(item.name),
      brandName: item.brand_name == null ? null : String(item.brand_name),
      weightChi: Number(item.weight_chi ?? 0),
      openingQty: Number(item.opening_qty ?? item.openingQty ?? 0),
      qtyIn: Number(item.qty_in ?? item.qtyIn ?? 0),
      qtyOut: Number(item.qty_out ?? item.qtyOut ?? 0),
      lastReceivedAt: null,
      systemQty: Number(item.system_qty),
      actualQty: item.actual_qty === null ? null : Number(item.actual_qty),
      difference: item.difference === null ? null : Number(item.difference),
      lineStatus: item.line_status as StockCountSession["items"][number]["lineStatus"],
    })),
  };
}

async function withSkuMeta(session: StockCountSession): Promise<StockCountSession> {
  if (session.items.length === 0) return session;
  const supabase = await createServerSupabase();
  const skuIds = session.items.map((item) => item.skuId);
  // START - TLKV - batch SKU meta (avoid fetch failed) - 01/12/2026
  type ProductEmbed = { category: string | null; product_type_id: string | null };
  type SkuMetaRow = {
    id: string;
    weight_chi: number | string | null;
    labor_fee_dong?: number | string | null;
    brands?: { name: string } | { name: string }[] | null;
    products?: ProductEmbed | ProductEmbed[] | null;
  };
  const metaRows: SkuMetaRow[] = [];
  for (const part of chunkIds(skuIds)) {
    const { data, error } = await supabase
      .from("pos_skus")
      .select(
        "id, weight_chi, labor_fee_dong, brands(name), products!pos_skus_catalog_product_id_fkey(category, product_type_id)",
      )
      .in("id", part);
    if (error) {
      // Enrichment optional — still open the session after create.
      return withDayMovements(session);
    }
    metaRows.push(...((data as SkuMetaRow[] | null) ?? []));
  }
  const purityBySku = await fetchSkuPurityMap(skuIds);
  // END - TLKV - batch SKU meta (avoid fetch failed) - 01/12/2026

  const metaBySku = new Map<
    string,
    {
      brandName: string | null;
      weightChi: number;
      category: string | null;
      productTypeId: string | null;
      sellLaborDong: number | null;
    }
  >();
  for (const row of metaRows) {
    const brand = Array.isArray(row.brands) ? row.brands[0] : row.brands;
    const product = Array.isArray(row.products) ? row.products[0] : row.products;
    const labor = Number(row.labor_fee_dong);
    metaBySku.set(row.id, {
      brandName: brand?.name ?? null,
      weightChi: Number(row.weight_chi ?? 0),
      category: product?.category ?? null,
      productTypeId: product?.product_type_id ?? null,
      sellLaborDong: Number.isFinite(labor) ? labor : null,
    });
  }

  const stockRows = await listStock({ includeMarketGold: true });
  const sellBySku = new Map(stockRows.map((row) => [row.skuId, row.unitPriceDong]));

  return withDayMovements({
    ...session,
    items: session.items.map((item) => {
      const meta = metaBySku.get(item.skuId);
      return {
        ...item,
        brandName: meta?.brandName ?? item.brandName ?? null,
        weightChi: meta?.weightChi ?? item.weightChi,
        category: meta?.category ?? item.category ?? null,
        productTypeId: meta?.productTypeId ?? item.productTypeId ?? null,
        purity: purityBySku[item.skuId] ?? null,
        sellPriceDong: sellBySku.get(item.skuId) ?? null,
        sellLaborDong: meta?.sellLaborDong ?? item.sellLaborDong ?? null,
      };
    }),
  });
}

type DayMovementRow = {
  skuId: string;
  openingQty: number;
  qtyIn: number;
  qtyOut: number;
};

async function withLastReceivedDates(
  session: StockCountSession,
): Promise<StockCountSession> {
  if (session.items.length === 0) return session;
  const supabase = await createServerSupabase();
  const branchId = await readCurrentBranchId(supabase);
  const skuIds = session.items.map((item) => item.skuId);
  const receivedBySku = new Map<string, string>();

  // START - TLKV - batch last-received lookup - 01/12/2026
  for (const part of chunkIds(skuIds)) {
    const { data: txRows, error: txErr } = await supabase
      .from("pos_inventory_transactions")
      .select("sku_id, created_at")
      .eq("branch_id", branchId)
      .in("sku_id", part)
      .in("type", ["PURCHASE_RECEIVED", "STOCK_ADJUSTMENT_IN", "PREORDER_FULFILL"])
      .order("created_at", { ascending: false })
      .limit(Math.min(part.length * 20, 2000));
    if (txErr) throw new Error(txErr.message);
    for (const row of txRows ?? []) {
      const skuId = String((row as { sku_id: string }).sku_id);
      if (!skuId || receivedBySku.has(skuId)) continue;
      receivedBySku.set(skuId, formatVnIsoDate(String((row as { created_at: string }).created_at)));
    }
  }

  const missing = skuIds.filter((id) => !receivedBySku.has(id));
  for (const part of chunkIds(missing)) {
    const { data: unitRows, error: unitErr } = await supabase
      .from("pos_inventory_units")
      .select("sku_id, created_at")
      .eq("branch_id", branchId)
      .in("sku_id", part)
      .is("voided_at", null)
      .order("created_at", { ascending: false })
      .limit(Math.min(part.length * 20, 2000));
    if (unitErr) throw new Error(unitErr.message);
    for (const row of unitRows ?? []) {
      const skuId = String((row as { sku_id: string }).sku_id);
      if (!skuId || receivedBySku.has(skuId)) continue;
      receivedBySku.set(
        skuId,
        formatVnIsoDate(String((row as { created_at: string }).created_at)),
      );
    }
  }
  // END - TLKV - batch last-received lookup - 01/12/2026

  return {
    ...session,
    items: session.items.map((item) => ({
      ...item,
      lastReceivedAt: receivedBySku.get(item.skuId) ?? item.lastReceivedAt ?? null,
    })),
  };
}

async function withDayMovements(session: StockCountSession): Promise<StockCountSession> {
  if (session.items.length === 0) return session;
  const supabase = await createServerSupabase();
  const countDate = formatVnIsoDate(session.createdAt);
  const skuIds = session.items.map((item) => item.skuId);
  const { data, error } = await supabase.rpc("pos_stock_day_movements", {
    p_sku_ids: skuIds,
    p_on: countDate,
  });
  // Movements / last-received are display-only; never block opening the count.
  let moved: StockCountSession = session;
  if (!error) {
    const parsed = typeof data === "string" ? JSON.parse(data) : data;
    const rows = Array.isArray(parsed) ? parsed : [];
    const bySku = new Map<string, DayMovementRow>();
    for (const raw of rows as Array<Record<string, unknown>>) {
      const skuId = String(raw.skuId ?? raw.sku_id ?? "");
      if (!skuId) continue;
      bySku.set(skuId, {
        skuId,
        openingQty: Number(raw.openingQty ?? raw.opening_qty ?? 0),
        qtyIn: Number(raw.qtyIn ?? raw.qty_in ?? 0),
        qtyOut: Number(raw.qtyOut ?? raw.qty_out ?? 0),
      });
    }
    moved = {
      ...session,
      items: session.items.map((item) => {
        const movement = bySku.get(item.skuId);
        return {
          ...item,
          openingQty: movement?.openingQty ?? 0,
          qtyIn: movement?.qtyIn ?? 0,
          qtyOut: movement?.qtyOut ?? 0,
        };
      }),
    };
  }
  try {
    return await withLastReceivedDates(moved);
  } catch {
    return moved; // TLKV - soft-fail last-received - 01/12/2026
  }
}

export async function listStockCounts(limit = 10, offset = 0) {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_list_stock_counts", { p_limit: limit, p_offset: offset });
  if (error) throw new Error(error.message);
  const payload = data as {
    items: Array<Record<string, unknown>>;
    total: number;
    limit: number;
    offset: number;
  };
  return {
    items: payload.items.map((row) => ({
      id: String(row.id),
      countNo: String(row.count_no),
      warehouse: String(row.warehouse),
      scopeType: String(row.scope_type) as StockCountListRow["scopeType"],
      scopeValue: row.scope_value ? String(row.scope_value) : null,
      status: row.status as StockCountListRow["status"],
      actorEmail: String(row.actor_email),
      createdAt: String(row.created_at),
      completedAt: row.completed_at ? String(row.completed_at) : null,
    })),
    total: payload.total,
    limit: payload.limit,
    offset: payload.offset,
  };
}

export async function getStockCount(id: string): Promise<StockCountSession> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_get_stock_count", { p_id: id });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Không tìm thấy phiên kiểm kê.");
  return withSkuMeta(mapSession(data as Record<string, unknown>));
}

export async function createStockCount(input: {
  warehouse?: string;
  scopeType: "ALL" | "CATEGORY";
  scopeValue?: string | null;
  note?: string;
}): Promise<ActionResult<StockCountSession>> {
  // START - TLKV - ActionResult create count - 01/12/2026
  try {
    await assertAdminWrite();
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_create_stock_count", {
      p_warehouse: input.warehouse ?? "MAIN",
      p_scope_type: input.scopeType,
      p_scope_value: input.scopeValue ?? null,
      p_note: input.note ?? null,
    });
    if (error) return actionFail(error.message || "Không tạo được phiên kiểm kê.");
    if (!data) return actionFail("Không tạo được phiên kiểm kê.");
    revalidateCount();
    const session = await withSkuMeta(mapSession(data as Record<string, unknown>));
    return actionOk(session);
  } catch (err) {
    return actionFail(formatActionError(err, "Không tạo được phiên kiểm kê."));
  }
  // END - TLKV - ActionResult create count - 01/12/2026
}

export async function updateStockCountItem(countId: string, skuId: string, actualQty: number) {
  await assertAdminWrite();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_update_stock_count_item", {
    p_count_id: countId,
    p_sku_id: skuId,
    p_actual_qty: actualQty,
  });
  if (error) throw new Error(error.message);
  revalidateCount();
  return withSkuMeta(mapSession(data as Record<string, unknown>));
}

export async function submitStockCount(countId: string) {
  await assertAdminWrite();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_submit_stock_count", { p_count_id: countId });
  if (error) throw new Error(error.message);
  revalidateCount();
  return withSkuMeta(mapSession(data as Record<string, unknown>));
}

export async function approveStockCount(countId: string) {
  await assertAdminWrite();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_approve_stock_count", { p_count_id: countId });
  if (error) throw new Error(error.message);
  revalidateCount();
  revalidatePath("/inventory/history");
  return withSkuMeta(mapSession(data as Record<string, unknown>));
}

export async function rejectStockCount(countId: string, reason: string) {
  await assertAdminWrite();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_reject_stock_count", {
    p_count_id: countId,
    p_reason: reason,
  });
  if (error) throw new Error(error.message);
  revalidateCount();
  return withSkuMeta(mapSession(data as Record<string, unknown>));
}
