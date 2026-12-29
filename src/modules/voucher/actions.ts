"use server";

import { revalidatePath } from "next/cache";
import { assertAdminWrite } from "@/shared/auth/assert";
import {
  actionFail,
  runAction,
  type ActionResult,
} from "@/shared/lib/action-result";
import { createServerSupabase } from "@/shared/supabase/server";
import {
  BUY_VOUCHER_WINDOW_MONTHS,
  VOUCHER_APPLY_GROUPS,
  VOUCHER_DISCOUNT_SCOPES,
  VOUCHER_DISCOUNT_TYPES,
  VOUCHER_USAGE_SCOPES,
  type VoucherRecord,
  type VoucherUpsertInput,
} from "./types";

function validateVoucherInput(input: VoucherUpsertInput): string | null {
  const code = input.code.trim().toUpperCase();
  if (!code || code.length < 2 || code.length > 40) {
    return "Mã voucher phải từ 2 đến 40 ký tự.";
  }
  if (!/^[A-Z0-9_-]+$/.test(code)) {
    return "Mã voucher chỉ gồm chữ không dấu, số, dấu gạch ngang (-) hoặc gạch dưới (_).";
  }
  if (!input.name.trim()) {
    return "Tên chương trình là bắt buộc.";
  }
  if (!VOUCHER_APPLY_GROUPS.includes(input.applyGroup)) {
    return "Nhóm áp dụng không hợp lệ (chỉ Trang sức hoặc Vàng tích trữ).";
  }
  if (!VOUCHER_DISCOUNT_SCOPES.includes(input.discountScope)) {
    return "Hình thức giảm giá không hợp lệ.";
  }
  if (!VOUCHER_DISCOUNT_TYPES.includes(input.discountType)) {
    return "Phương thức giảm giá không hợp lệ.";
  }
  if (!VOUCHER_USAGE_SCOPES.includes(input.usageScope)) {
    return "Phạm vi voucher không hợp lệ.";
  }
  if (input.usageScope === "BUY") {
    if (input.discountType !== "PERCENT") {
      return "Voucher mua hàng chỉ dùng phương thức phần trăm.";
    }
    if (
      input.invoiceWindowMonths == null ||
      !BUY_VOUCHER_WINDOW_MONTHS.includes(input.invoiceWindowMonths)
    ) {
      return "Thời hạn hóa đơn phải là 1, 2 hoặc 3 tháng.";
    }
  }
  if (!Number.isFinite(input.discountValue) || input.discountValue <= 0) {
    return "Giá trị giảm phải lớn hơn 0.";
  }
  if (input.discountType === "PERCENT" && input.discountValue > 100) {
    return "Tỷ lệ giảm (%) không được vượt quá 100%.";
  }
  if (
    input.discountType === "FIXED_AMOUNT" &&
    !Number.isInteger(input.discountValue)
  ) {
    return "Số tiền giảm cố định phải là số nguyên VNĐ.";
  }
  const startMs = Date.parse(input.startsAt);
  const endMs = Date.parse(input.endsAt);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
    return "Thời gian bắt đầu và kết thúc không hợp lệ.";
  }
  if (endMs <= startMs) {
    return "Thời gian kết thúc phải sau thời gian bắt đầu.";
  }
  // START - Cursor - p18-voucher-amount-range - 23/12/2026
  const minAmt = input.minOrderAmountDong;
  const maxAmt = input.maxOrderAmountDong;
  if (minAmt != null && (!Number.isInteger(minAmt) || minAmt < 0)) {
    return "Giá trị đơn tối thiểu phải là số nguyên VNĐ không âm.";
  }
  if (maxAmt != null && (!Number.isInteger(maxAmt) || maxAmt < 0)) {
    return "Giá trị đơn tối đa phải là số nguyên VNĐ không âm.";
  }
  if (minAmt != null && maxAmt != null && maxAmt < minAmt) {
    return "Giá trị tối đa phải lớn hơn hoặc bằng giá trị tối thiểu.";
  }
  // START - Cursor - p18-voucher-max-discount-cap - 23/12/2026
  const maxDiscountCap = input.maxDiscountAmountDong;
  if (
    input.discountType === "PERCENT" &&
    maxDiscountCap != null &&
    (!Number.isInteger(maxDiscountCap) || maxDiscountCap <= 0)
  ) {
    return "Mức giảm tối đa phải là số nguyên VNĐ lớn hơn 0.";
  }
  // END - Cursor - p18-voucher-max-discount-cap - 23/12/2026
  // END - Cursor - p18-voucher-amount-range - 23/12/2026
  // START - Cursor - p18-voucher-type2-type4 - 24/12/2026
  if (
    input.discountOnSpread &&
    !(input.discountScope === "ITEM_UNIT_PRICE" && input.discountType === "PERCENT")
  ) {
    return "Giảm % chênh lệch bán ra - mua vào chỉ áp dụng cho hình thức Đơn giá sản phẩm, phương thức Phần trăm.";
  }
  // END - Cursor - p18-voucher-type2-type4 - 24/12/2026
  return null;
}

export async function upsertVoucher(
  input: VoucherUpsertInput,
): Promise<ActionResult<{ id: string; code: string }>> {
  const err = validateVoucherInput(input);
  if (err) return actionFail(err);

  return runAction(async () => {
    const actor = await assertAdminWrite();
    const supabase = await createServerSupabase();
    const code = input.code.trim().toUpperCase();
    const payload = {
      code,
      name: input.name.trim(),
      description: input.description?.trim() || null,
      apply_group: input.applyGroup,
      discount_scope: input.discountScope,
      discount_type: input.discountType,
      discount_value: input.discountValue,
      usage_scope: input.usageScope,
      invoice_window_months: input.usageScope === "BUY" ? input.invoiceWindowMonths : null,
      min_order_amount_dong: input.minOrderAmountDong ?? null, // Cursor - p18-voucher-amount-range - 23/12/2026
      max_order_amount_dong: input.maxOrderAmountDong ?? null, // Cursor - p18-voucher-amount-range - 23/12/2026
      max_discount_amount_dong:
        input.discountType === "PERCENT" ? (input.maxDiscountAmountDong ?? null) : null, // Cursor - p18-voucher-max-discount-cap - 23/12/2026
      discount_on_spread:
        input.discountScope === "ITEM_UNIT_PRICE" && input.discountType === "PERCENT" && Boolean(input.discountOnSpread), // Cursor - p18-voucher-type2-type4 - 24/12/2026
      starts_at: new Date(input.startsAt).toISOString(),
      ends_at: new Date(input.endsAt).toISOString(),
      is_active: Boolean(input.isActive),
      updated_by: actor.email,
      updated_at: new Date().toISOString(),
    };

    if (input.id) {
      const { data, error } = await supabase
        .from("pos_vouchers")
        .update(payload)
        .eq("id", input.id)
        .select("id, code")
        .single();
      if (error) {
        if (error.code === "23505") {
          throw new Error(`Mã voucher "${code}" đã tồn tại.`);
        }
        throw new Error(error.message);
      }
      revalidatePath("/vouchers");
      revalidatePath("/pos");
      return { id: data.id as string, code: data.code as string };
    }

    const { data, error } = await supabase
      .from("pos_vouchers")
      .insert({ ...payload, created_by: actor.email })
      .select("id, code")
      .single();
    if (error) {
      if (error.code === "23505") {
        throw new Error(`Mã voucher "${code}" đã tồn tại.`);
      }
      throw new Error(error.message);
    }
    revalidatePath("/vouchers");
    revalidatePath("/pos");
    return { id: data.id as string, code: data.code as string };
  }, "Không lưu được voucher.");
}

export async function toggleVoucherActive(
  id: string,
  isActive: boolean,
): Promise<ActionResult<{ id: string; isActive: boolean }>> {
  if (!id) return actionFail("Thiếu mã định danh voucher.");
  return runAction(async () => {
    const actor = await assertAdminWrite();
    const supabase = await createServerSupabase();
    const { data, error } = await supabase
      .from("pos_vouchers")
      .update({
        is_active: isActive,
        updated_by: actor.email,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .select("id, is_active")
      .single();
    if (error) throw new Error(error.message);
    revalidatePath("/vouchers");
    revalidatePath("/pos");
    return { id: data.id as string, isActive: Boolean(data.is_active) };
  }, "Không cập nhật được trạng thái voucher.");
}

/** POS: voucher đang hoạt động và trong thời gian hiệu lực (giờ server). */
export async function loadActiveVouchersForPosAction(): Promise<ActionResult<VoucherRecord[]>> {
  return runAction(async () => {
    const { listActiveVouchersForPos } = await import("./query");
    return listActiveVouchersForPos();
  }, "Không tải được danh sách voucher.");
}
