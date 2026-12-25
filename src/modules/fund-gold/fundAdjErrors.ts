// START - Cursor - P10-04 - 04/12/2026
/** Map RPC codes → tiếng Việt rõ (client + server; không đặt trong actions.ts "use server"). */
export function mapGoldFundAdjError(raw: string | null | undefined): string {
  const msg = String(raw ?? "").trim();
  if (!msg) return "Không xác nhận được yêu cầu +/-.";
  if (/EMP_GOLD_STORE_INSUFFICIENT/i.test(msg)) {
    // START - Cursor - fund-gold-batch-yc - 26/12/2026
    const detail = msg.replace(/^.*EMP_GOLD_STORE_INSUFFICIENT:\s*/i, "").trim();
    if (detail && detail !== msg) return detail;
    // END - Cursor - fund-gold-batch-yc - 26/12/2026
    return "Kho cửa hàng không đủ tồn SKU để cấp. Giảm số lượng hoặc nhập kho trước.";
  }
  if (/EMP_GOLD_INSUFFICIENT_QTY/i.test(msg)) {
    return "Không đủ tồn custody để ghi sổ (kiểm tra thu hồi / chuyển CTCV).";
  }

  if (/FUND_ADJ_FORBIDDEN|42501/i.test(msg)) {
    return "Không có quyền xác nhận yêu cầu này (chỉ chủ tài khoản Quỹ vàng / Admin pool).";
  }
  if (/FUND_ADJ_STAFF_INVALID/i.test(msg)) {
    return "Tài khoản nhân viên trên yêu cầu không hợp lệ hoặc đã tắt.";
  }
  if (/FUND_ADJ_QTY_INVALID/i.test(msg)) {
    return "Số lượng trên yêu cầu không hợp lệ.";
  }
  if (/FUND_ADJ_NOT_FOUND/i.test(msg)) {
    return "Không tìm thấy yêu cầu +/-.";
  }
  if (/Feature Flag|đang TẮT/i.test(msg)) {
    return "Feature Flag Quỹ nhân viên đang TẮT — không ghi sổ được.";
  }
  return msg;
}
// END - Cursor - P10-04 - 04/12/2026
