import { readCurrentBranchId } from "@/shared/lib/branch-stock";
import { createServerSupabase } from "@/shared/supabase/server";
import { voucherFormLabel } from "./line-allocation"; // ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
import type {
  SaleVoucherSnapshot,
  VoucherApplyGroup,
  VoucherDiscountScope,
  VoucherDiscountType,
  VoucherRecord,
} from "./types";

/** Giới hạn phần tử cho bộ lọc `.in()` để URL PostgREST không quá dài. */
const IN_FILTER_CHUNK = 150;

type VoucherRow = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  apply_group: string;
  discount_scope: string;
  discount_type: string;
  discount_value: number | string;
  usage_scope: string | null;
  invoice_window_months: number | null;
  min_order_amount_dong: number | string | null; // Cursor - p18-voucher-amount-range - 23/12/2026
  max_order_amount_dong: number | string | null; // Cursor - p18-voucher-amount-range - 23/12/2026
  max_discount_amount_dong: number | string | null; // Cursor - p18-voucher-max-discount-cap - 23/12/2026
  discount_on_spread: boolean | null; // Cursor - p18-voucher-type2-type4 - 24/12/2026
  starts_at: string;
  ends_at: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  updated_by: string | null;
};

function mapVoucherRow(row: VoucherRow): VoucherRecord {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    applyGroup: row.apply_group as VoucherApplyGroup,
    discountScope: row.discount_scope as VoucherDiscountScope,
    discountType: row.discount_type as VoucherDiscountType,
    discountValue: Number(row.discount_value),
    usageScope: row.usage_scope === "BUY" ? "BUY" : "SALE",
    invoiceWindowMonths:
      row.invoice_window_months === 1 ||
      row.invoice_window_months === 2 ||
      row.invoice_window_months === 3
        ? row.invoice_window_months
        : null,
    // START - Cursor - p18-voucher-amount-range - 23/12/2026
    minOrderAmountDong:
      row.min_order_amount_dong == null ? null : Number(row.min_order_amount_dong),
    maxOrderAmountDong:
      row.max_order_amount_dong == null ? null : Number(row.max_order_amount_dong),
    maxDiscountAmountDong:
      row.max_discount_amount_dong == null ? null : Number(row.max_discount_amount_dong), // Cursor - p18-voucher-max-discount-cap - 23/12/2026
    // END - Cursor - p18-voucher-amount-range - 23/12/2026
    discountOnSpread: Boolean(row.discount_on_spread), // Cursor - p18-voucher-type2-type4 - 24/12/2026
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    createdBy: row.created_by,
    updatedBy: row.updated_by,
  };
}

/** Danh sách toàn bộ voucher cho Admin. Trả [] nếu bảng chưa migrate. */
export async function listVouchers(): Promise<VoucherRecord[]> {
  const supabase = await createServerSupabase();
  const branchId = await readCurrentBranchId(supabase);
  const { data, error } = await supabase
    .from("pos_vouchers")
    .select(
      "id, code, name, description, apply_group, discount_scope, discount_type, discount_value, usage_scope, invoice_window_months, min_order_amount_dong, max_order_amount_dong, max_discount_amount_dong, discount_on_spread, starts_at, ends_at, is_active, created_at, updated_at, created_by, updated_by", // Cursor - p18-voucher-type2-type4 - 24/12/2026
    )
    .eq("branch_id", branchId)
    .order("created_at", { ascending: false });

  if (error) {
    if (error.code === "42P01" || error.code === "PGRST205") return [];
    throw new Error(error.message);
  }
  return ((data ?? []) as VoucherRow[]).map(mapVoucherRow);
}

/**
 * Published contract cho POS: chỉ trả các voucher đang hoạt động và trong thời gian hiệu lực
 * theo giờ server.
 */
export async function listActiveVouchersForPos(): Promise<VoucherRecord[]> {
  const supabase = await createServerSupabase();
  const branchId = await readCurrentBranchId(supabase);
  const nowIso = new Date().toISOString();
  const { data, error } = await supabase
    .from("pos_vouchers")
    .select(
      "id, code, name, description, apply_group, discount_scope, discount_type, discount_value, usage_scope, invoice_window_months, min_order_amount_dong, max_order_amount_dong, max_discount_amount_dong, discount_on_spread, starts_at, ends_at, is_active, created_at, updated_at, created_by, updated_by", // Cursor - p18-voucher-type2-type4 - 24/12/2026
    )
    .eq("branch_id", branchId)
    .eq("is_active", true)
    .eq("usage_scope", "SALE")
    .lte("starts_at", nowIso)
    .gte("ends_at", nowIso)
    .order("code", { ascending: true });

  if (error) {
    if (error.code === "42P01" || error.code === "PGRST205") return [];
    throw new Error(error.message);
  }
  return ((data ?? []) as VoucherRow[]).map(mapVoucherRow);
}

type SnapshotRow = {
  id: string;
  sale_id: string;
  voucher_id: string;
  voucher_code: string;
  voucher_name: string;
  apply_group: string;
  discount_scope: string;
  discount_type: string;
  discount_value: number | string;
  target_sale_item_id: string | null;
  target_sku_id: string | null;
  target_sku_snapshot: string | null;
  target_product_name_snapshot: string | null;
  base_amount_dong: number | string;
  max_discount_dong: number | string;
  actual_discount_dong: number | string;
  order_total_before_dong: number | string;
  order_total_after_dong: number | string;
  applied_at: string;
  discount_on_spread: boolean | null; // Cursor - p18-voucher-type2-type4 - 24/12/2026
  buy_amount_dong: number | string | null; // Cursor - p18-voucher-type2-type4 - 24/12/2026
};

/** Published contract cho Hóa đơn / Báo cáo: đọc snapshot voucher theo danh sách sale_id. */
export async function listSaleVoucherSnapshotsBySaleIds(
  saleIds: string[],
): Promise<Map<string, SaleVoucherSnapshot[]>> {
  const map = new Map<string, SaleVoucherSnapshot[]>();
  const unique = [...new Set(saleIds.filter(Boolean))];
  if (unique.length === 0) return map;

  const supabase = await createServerSupabase();
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += IN_FILTER_CHUNK) {
    chunks.push(unique.slice(i, i + IN_FILTER_CHUNK));
  }
  const results = await Promise.all(
    chunks.map((chunk) =>
      supabase
        .from("pos_sale_voucher_snapshots")
        .select(
          "id, sale_id, voucher_id, voucher_code, voucher_name, apply_group, discount_scope, discount_type, discount_value, target_sale_item_id, target_sku_id, target_sku_snapshot, target_product_name_snapshot, base_amount_dong, max_discount_dong, actual_discount_dong, order_total_before_dong, order_total_after_dong, applied_at, discount_on_spread, buy_amount_dong", // Cursor - p18-voucher-type2-type4 - 24/12/2026
        )
        .in("sale_id", chunk)
        .order("applied_at", { ascending: true }),
    ),
  );

  const rows: SnapshotRow[] = [];
  for (const { data, error } of results) {
    if (error) {
      if (error.code === "42P01" || error.code === "PGRST205") return map;
      throw new Error(error.message);
    }
    rows.push(...((data ?? []) as SnapshotRow[]));
  }

  for (const row of rows) {
    const snap: SaleVoucherSnapshot = {
      id: row.id,
      saleId: row.sale_id,
      voucherId: row.voucher_id,
      voucherCode: row.voucher_code,
      voucherName: row.voucher_name,
      applyGroup: row.apply_group as VoucherApplyGroup,
      discountScope: row.discount_scope as VoucherDiscountScope,
      discountType: row.discount_type as VoucherDiscountType,
      discountValue: Number(row.discount_value),
      targetSaleItemId: row.target_sale_item_id,
      targetSkuId: row.target_sku_id,
      targetSkuSnapshot: row.target_sku_snapshot,
      targetProductNameSnapshot: row.target_product_name_snapshot,
      baseAmountDong: Number(row.base_amount_dong),
      maxDiscountDong: Number(row.max_discount_dong),
      actualDiscountDong: Number(row.actual_discount_dong),
      orderTotalBeforeDong: Number(row.order_total_before_dong),
      orderTotalAfterDong: Number(row.order_total_after_dong),
      appliedAt: row.applied_at,
      // START - Cursor - p18-voucher-type2-type4 - 24/12/2026
      discountOnSpread: Boolean(row.discount_on_spread),
      buyAmountDong: row.buy_amount_dong == null ? null : Number(row.buy_amount_dong),
      // END - Cursor - p18-voucher-type2-type4 - 24/12/2026
    };
    const list = map.get(row.sale_id) ?? [];
    list.push(snap);
    map.set(row.sale_id, list);
  }
  return map;
}

export type InvoiceVoucherSummary = {
  /** Mã voucher, cách nhau bằng dấu phẩy. */
  codes: string;
  discountDong: number;
  formLabels: string; // ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
};

// START - ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
/**
 * Published contract cho Excel Hóa đơn / Báo cáo: tổng giảm voucher theo số hóa đơn.
 * Chỉ trả hóa đơn có giảm giá; hóa đơn không có voucher không nằm trong Map.
 */
export async function listVoucherSummariesByInvoiceNos(
  invoiceNos: string[],
): Promise<Map<string, InvoiceVoucherSummary>> {
  const out = new Map<string, InvoiceVoucherSummary>();
  const snapshots = await listSaleVoucherSnapshotsByInvoiceNos(invoiceNos);
  for (const [invoiceNo, list] of snapshots) {
    out.set(invoiceNo, {
      codes: [...new Set(list.map((snap) => snap.voucherCode))].join(", "),
      discountDong: list.reduce((sum, snap) => sum + snap.actualDiscountDong, 0),
      formLabels: [...new Set(list.map((snap) => voucherFormLabel(snap)))].join(", "),
    });
  }
  return out;
}

/**
 * Published contract cho Excel Báo cáo: snapshot voucher theo số hóa đơn (để gán theo dòng).
 * Chỉ trả hóa đơn có giảm giá voucher.
 */
export async function listSaleVoucherSnapshotsByInvoiceNos(
  invoiceNos: string[],
): Promise<Map<string, SaleVoucherSnapshot[]>> {
  const out = new Map<string, SaleVoucherSnapshot[]>();
  const unique = [...new Set(invoiceNos.filter(Boolean))];
// END - ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
  if (unique.length === 0) return out;

  const supabase = await createServerSupabase();
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += IN_FILTER_CHUNK) {
    chunks.push(unique.slice(i, i + IN_FILTER_CHUNK));
  }
  const results = await Promise.all(
    chunks.map((chunk) =>
      supabase
        .from("pos_invoices")
        .select("invoice_no, sale_id, pos_sales!inner(voucher_discount_dong)")
        .in("invoice_no", chunk)
        .gt("pos_sales.voucher_discount_dong", 0),
    ),
  );

  const saleToInvoice = new Map<string, string>();
  for (const { data, error } of results) {
    if (error) {
      if (error.code === "42P01" || error.code === "PGRST205" || error.code === "42703") return out;
      throw new Error(error.message);
    }
    for (const row of (data ?? []) as Array<{ invoice_no: string; sale_id: string }>) {
      saleToInvoice.set(row.sale_id, row.invoice_no);
    }
  }
  if (saleToInvoice.size === 0) return out;

  const snapshots = await listSaleVoucherSnapshotsBySaleIds([...saleToInvoice.keys()]);
  for (const [saleId, list] of snapshots) {
    const invoiceNo = saleToInvoice.get(saleId);
    if (!invoiceNo || list.length === 0) continue;
    out.set(invoiceNo, list); // ECO0692_ANHNT - P20 voucher excel per line - 24/12/2026
  }
  return out;
}
