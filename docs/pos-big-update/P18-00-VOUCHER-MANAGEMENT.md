# P18 — Quản lý chương trình giảm giá / Voucher (TLKV POS)

**Trạng thái:** Đã apply Production 2026-12-22, đã hard-test POS → hóa đơn → Excel (chưa deploy app).  
**Phạm vi:** Quản lý voucher (Admin) + áp dụng voucher trên Bán hàng POS (`pos_complete_sale`) + hiển thị trên Hóa đơn (chi tiết, in, Excel) & Báo cáo Excel.

---

## 1. Quyết định nghiệp vụ đã chốt với PO (2026-12-22)

1. **Mapping 2 nhóm voucher ↔ `products.metal_class`:**
   - **Trang sức (`JEWELRY`):** `GOLD_JEWELRY` + `SILVER_JEWELRY`.
   - **Vàng tích trữ (`GOLD_INVESTMENT`):** chỉ `GOLD_INVESTMENT` (không gồm `SILVER_INVESTMENT`, `ACCESSORY`, `NULL`).
2. **Option 2 & Option 3 khi dòng sản phẩm có `quantity > 1`:**
   - Nhân viên vẫn chỉ chọn **đúng 1 dòng sản phẩm**, nhưng mức giảm áp dụng cho **toàn bộ số lượng của dòng đó**:
     - **Option 2 (%):** `Math.round((unit_price_dong × qty) × discount_value / 100)`, chặn tối đa ở `unit_price_dong × qty`.
     - **Option 2 (VNĐ cố định):** `min(discount_value × qty, unit_price_dong × qty)`.
     - **Option 3 (%):** `Math.round((labor_final_dong × qty) × discount_value / 100)`, chặn tối đa ở `labor_final_dong × qty`.
     - **Option 3 (VNĐ cố định):** `min(discount_value × qty, labor_final_dong × qty)`.
   - **Option 1 (Tổng hóa đơn nhóm):**
     - **(%):** `Math.round(group_subtotal_dong × discount_value / 100)`, chặn tối đa ở `group_subtotal_dong`.
     - **(VNĐ cố định):** `min(discount_value, group_subtotal_dong)`.
     - Không phân bổ hay sửa `unit_price_dong` từng SKU.
   - **Rule 7.1 (Làm tròn):** Không `Math.round` trung gian; chỉ `Math.round` một lần duy nhất ở kết quả tiền cuối cùng (integer VND).
3. **Phạm vi giao dịch POS:** Chỉ áp dụng cho **Bán hàng thông thường qua POS (`pos_complete_sale`)**. Không áp dụng cho Bán đổi (`pos_complete_exchange`), Đặt cọc (`sale-deposit`) hay Mua vào (`purchase`).
4. **Hiển thị & Export:**
   - Hiển thị giảm giá voucher trên chi tiết hóa đơn bán và mẫu in hóa đơn bán.
   - Bổ sung cột giảm giá voucher vào **Hóa đơn Excel** và **Báo cáo Excel** với logic gộp ô (merge) tương tự cột tổng tiền.

---

## 2. Logic cũ phải giữ nguyên

- Công thức định giá vàng/bạc/công bán/đá hiện tại trên POS và `pos_private.complete_sale`.
- Mọi giao dịch POS không gửi `p_vouchers` (hoặc `[]`) giữ nguyên 100% hành vi, `total_dong`, dòng tiền và hóa đơn.
- Hóa đơn lịch sử đọc từ `pos_sale_voucher_snapshots` (bất biến khi Admin sửa hoặc tắt voucher).
- Không xóa vật lý voucher hay hóa đơn; hủy hóa đơn (`void_sale`) hoàn theo `total_dong` / `paid_dong` thực thu.

---

## 3. DB & Migration

- Migration (đã apply Production 2026-12-22, backup routine ở `tlkv_backup_20261110._routines_p18_voucher_sale`):
  - `20261222160000_p18_voucher_management.sql` — bảng voucher + snapshot, cột giảm giá trên `pos_sales`.
  - `20261222170000_p18_voucher_complete_sale.sql` — `pos_complete_sale` nhận `p_vouchers`.
  - `20261222180000_p18_voucher_order_total_fix.sql` — sửa lỗi voucher «Tổng hóa đơn» (`record "v_target_item" is not assigned yet`).
- Hard-test: `_HARDTEST-P18-VOID-LIST-2026-12-22.md` (HD006039, HD006050 — chờ hủy).
- Hiển thị: POS (chọn voucher theo nhóm có trong giỏ, sửa «Giảm thực tế» ≤ mức tối đa), hóa đơn in / chi tiết / drawer (dòng «Giảm giá voucher»), Excel hóa đơn + báo cáo (cột «Mã voucher», «Giảm giá voucher» merge như «Tổng tiền»).
- Giới hạn đã biết: bảng top sản phẩm trong báo cáo dùng doanh thu dòng trước giảm; dòng quỹ YC hiển thị số trước giảm.
- Bảng mới (có explicit `GRANT` cho `authenticated` & `service_role` + RLS theo §32.1, không grant `anon`):
  - `public.pos_vouchers`
  - `public.pos_sale_voucher_snapshots`
- Mở rộng `public.pos_sales`: `subtotal_before_discount_dong`, `voucher_discount_dong`.
- Mở rộng `public.pos_complete_sale` & `pos_private.complete_sale`: thêm tham số `p_vouchers jsonb default '[]'::jsonb`, tự validate toàn bộ 9 điều kiện §10 SRS trên server.
