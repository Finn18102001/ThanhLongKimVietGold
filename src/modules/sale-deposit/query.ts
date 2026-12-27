import { formatGoldAgeSellDisplay } from "@/shared/lib/gold-age";
import { displayAsPiece, isSilverDisplayMetal } from "@/shared/lib/weight-display"; // Cursor - silver-chi-by-weight - 18/12/2026
import { readCurrentBranchId } from "@/shared/lib/branch-stock";
import { createServerSupabase } from "@/shared/supabase/server";
import { DEPOSIT_COMPANY } from "./company";
import type {
  DepositDocPayload,
  DepositLine,
  DepositSaleBundle,
  DepositWorkflowStatus,
  SaleItemFulfillStatus,
} from "./types";

function firstEmbed<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function asDong(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value === "string" && value !== "") return Math.trunc(Number(value));
  return 0;
}

function asItemStatus(raw: string | null | undefined): SaleItemFulfillStatus {
  if (
    raw === "IN_STOCK" ||
    raw === "BACKORDER" ||
    raw === "READY" ||
    raw === "PARTIAL" ||
    raw === "DELIVERED"
  ) {
    return raw;
  }
  return "IN_STOCK";
}

function asWorkflow(raw: string | null | undefined): DepositWorkflowStatus | null {
  if (
    raw === "AWAITING_AGREEMENT" ||
    raw === "AGREEMENT_CONFIRMED" ||
    raw === "SLIP_ISSUED" ||
    raw === "AWAITING_DELIVERY" ||
    raw === "COMPLETED" ||
    raw === "CANCELLED"
  ) {
    return raw;
  }
  return null;
}

function asPayload(raw: unknown): DepositDocPayload {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return raw as DepositDocPayload;
}

export async function getDepositSaleBundle(saleId: string): Promise<DepositSaleBundle | null> {
  const supabase = await createServerSupabase();
  const { data: sale, error } = await supabase
    .from("pos_sales")
    .select(
      `id, sale_no, status, payment_method, total_dong, paid_dong, remaining_dong, due_date,
       payment_status, transaction_type, fulfillment_status, pickup_due_at, note, actor_email,
       completed_at, created_at, operator_staff_id, customer_id,
       deposit_workflow_status, deposit_agreement_no, deposit_slip_no, delivery_receipt_no,
       deposit_delivery_place, deposit_price_locked, deposit_doc_payload, branch_id,
       pos_customers(name, phone, address, citizen_id, tax_code)`,
    )
    .eq("id", saleId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!sale) return null;

  const { data: invoice } = await supabase
    .from("pos_invoices")
    .select("id, invoice_no, issued_at")
    .eq("sale_id", saleId)
    .maybeSingle();

  const { data: items, error: itemError } = await supabase
    .from("pos_sale_items")
    .select(
      `id, sku_id, quantity, unit_price_dong, total_price_dong, weight_chi,
       gold_amount_dong, stone_weight_chi, stone_quantity, stone_unit_price_dong, stone_price_dong, labor_final_dong,
       product_name_snapshot, sku_snapshot, item_status, qty_available_at_order, qty_delivered,
       pos_skus(sku, name, receive_metal_kind, products!pos_skus_catalog_product_id_fkey(metal_class, weight))`,
    )
    .eq("sale_id", saleId)
    .order("id", { ascending: true });
  if (itemError) throw new Error(itemError.message);

  const skuIds = (items ?? []).map((row) => String(row.sku_id));
  const stockMap: Record<string, number> = {};
  if (skuIds.length > 0) {
    const branchId = await readCurrentBranchId(supabase);
    const { data: stocks } = await supabase
      .from("pos_inventory_stock")
      .select("sku_id, quantity")
      .eq("branch_id", branchId)
      .in("sku_id", skuIds);
    for (const row of stocks ?? []) {
      stockMap[String(row.sku_id)] = Number(row.quantity ?? 0);
    }
  }
  // START - Cursor - HL-display-420-10k - 03/12/2026
  const skuPurityMap: Record<string, string> =
    skuIds.length > 0
      ? await supabase
          .rpc("pos_list_sku_purity", { p_sku_ids: skuIds })
          .then(({ data, error }) => (error || !data ? {} : (data as Record<string, string>)))
      : {};
  // END - Cursor - HL-display-420-10k - 03/12/2026

  const { data: chargeRows, error: chargeError } = await supabase
    .from("pos_sale_charges")
    .select("id, name, amount_dong")
    .eq("sale_id", saleId)
    .order("created_at", { ascending: true });
  if (chargeError) throw new Error(chargeError.message);

  const { data: payRows } = await supabase
    .from("pos_sale_payments")
    .select("id, amount_dong, payment_method, paid_at, note")
    .eq("sale_id", saleId)
    .order("paid_at", { ascending: true });

  let operatorName: string | null = null;
  if (sale.operator_staff_id) {
    const { data: operator } = await supabase
      .from("pos_staff")
      .select("full_name")
      .eq("id", sale.operator_staff_id)
      .maybeSingle();
    operatorName = operator?.full_name ?? null;
  }

  type Cust = {
    name: string;
    phone: string;
    address: string | null;
    citizen_id: string | null;
    tax_code: string | null;
  };
  const customer = firstEmbed(sale.pos_customers as Cust | Cust[] | null);

  const lines: DepositLine[] = (items ?? []).map((item) => {
    // START - Cursor - silver-chi-by-weight - 18/12/2026
    type SkuEmbed = {
      sku: string;
      name: string;
      receive_metal_kind?: string | null;
      products?:
        | { metal_class: string | null; weight: number | string | null }
        | { metal_class: string | null; weight: number | string | null }[]
        | null;
    };
    const sku = firstEmbed(item.pos_skus as SkuEmbed | SkuEmbed[] | null);
    const skuProduct = firstEmbed(sku?.products ?? null);
    const isSilver = isSilverDisplayMetal({
      metalClass: skuProduct?.metal_class ?? null,
      receiveMetalKind: sku?.receive_metal_kind ?? null,
    });
    const silverNoWeight =
      isSilver && skuProduct != null && displayAsPiece(Number(item.weight_chi), null, {
        isSilver: true,
        measuredWeightChi: skuProduct.weight == null ? null : Number(skuProduct.weight),
      });
    // END - Cursor - silver-chi-by-weight - 18/12/2026
    const qty = Number(item.quantity);
    const weight = Number(item.weight_chi);
    return {
      id: String(item.id),
      skuId: String(item.sku_id),
      sku: String(item.sku_snapshot || sku?.sku || ""),
      name: String(item.product_name_snapshot || sku?.name || ""),
      quantity: qty,
      unitPriceDong: asDong(item.unit_price_dong),
      totalPriceDong: asDong(item.total_price_dong),
      weightChi: weight,
      totalWeightChi: weight * qty,
      // START - Cursor - HL-display-420-10k - 03/12/2026
      purity: (() => {
        const raw = skuPurityMap[String(item.sku_id)] ?? null;
        if (isSilver) return null; // Cursor - silver-no-hl - 18/12/2026
        return raw == null || raw === "" ? null : formatGoldAgeSellDisplay(raw);
      })(),
      // END - Cursor - HL-display-420-10k - 03/12/2026
      silverNoWeight, // Cursor - silver-chi-by-weight - 18/12/2026
      itemStatus: asItemStatus(item.item_status),
      qtyAvailableAtOrder: Number(item.qty_available_at_order ?? 0),
      qtyDelivered: Number(item.qty_delivered ?? 0),
      currentStock: stockMap[String(item.sku_id)] ?? 0,
      goldAmountDong: item.gold_amount_dong == null ? null : asDong(item.gold_amount_dong),
      stoneWeightChi: Number(item.stone_weight_chi ?? 0),
      stoneQuantity: Number(item.stone_quantity ?? 0),
      stoneUnitPriceDong: asDong(item.stone_unit_price_dong),
      stonePriceDong: asDong(item.stone_price_dong),
      laborFinalDong: item.labor_final_dong == null ? null : asDong(item.labor_final_dong),
    };
  });

  const tx = String(sale.transaction_type ?? "SALE");
  return {
    saleId: String(sale.id),
    saleNo: String(sale.sale_no),
    invoiceId: invoice?.id ? String(invoice.id) : null,
    invoiceNo: invoice?.invoice_no ? String(invoice.invoice_no) : null,
    issuedAt: String(invoice?.issued_at || sale.completed_at || sale.created_at),
    actorEmail: String(sale.actor_email ?? ""),
    operatorName,
    transactionType: tx === "PREORDER" || tx === "DEPOSIT" ? tx : "SALE",
    fulfillmentStatus: String(sale.fulfillment_status ?? ""),
    paymentStatus: String(sale.payment_status ?? ""),
    paymentMethod: String(sale.payment_method ?? "CASH"),
    totalDong: asDong(sale.total_dong),
    paidDong: asDong(sale.paid_dong),
    remainingDong: asDong(sale.remaining_dong),
    dueDate: sale.due_date ?? null,
    pickupDueAt: sale.pickup_due_at ?? null,
    note: sale.note ?? null,
    customerName: customer?.name ?? "",
    customerPhone: customer?.phone ?? "",
    customerAddress: customer?.address ?? null,
    customerCitizenId: customer?.citizen_id ?? null,
    customerTaxCode: customer?.tax_code ?? null,
    depositWorkflowStatus: asWorkflow(sale.deposit_workflow_status),
    depositAgreementNo: sale.deposit_agreement_no ?? null,
    depositSlipNo: sale.deposit_slip_no ?? null,
    deliveryReceiptNo: sale.delivery_receipt_no ?? null,
    depositDeliveryPlace: sale.deposit_delivery_place ?? DEPOSIT_COMPANY.place,
    depositPriceLocked: sale.deposit_price_locked !== false,
    payload: asPayload(sale.deposit_doc_payload),
    branchId: sale.branch_id ? String(sale.branch_id) : null,
    lines,
    charges: (chargeRows ?? []).map((row) => ({
      id: String(row.id),
      name: String(row.name ?? ""),
      amountDong: asDong(row.amount_dong),
    })),
    payments: (payRows ?? []).map((row) => ({
      id: String(row.id),
      amountDong: asDong(row.amount_dong),
      paymentMethod: String(row.payment_method),
      paidAt: String(row.paid_at),
      note: row.note ?? null,
    })),
  };
}
