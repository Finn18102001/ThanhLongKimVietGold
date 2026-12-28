# P18 — Quản lý chương trình giảm giá / Voucher (TLKV POS)

**Trạng thái:** Đã apply Production 2026-12-22, đã hard-test POS → hóa đơn → Excel (chưa deploy app).  
**Phạm vi:** Quản lý voucher (Admin) + áp dụng voucher trên Bán hàng POS (`pos_complete_sale`) + hiển thị trên Hóa đơn (chi tiết, in, Excel) & Báo cáo Excel.

---

## 1. Quyết định nghiệp vụ đã chốt với PO (2026-12-22)

1. **Mapping 2 nhóm voucher ↔ `products.metal_class`:**
   - **Trang sức (`JEWELRY`):** `GOLD_JEWELRY` + `SILVER_JEWELRY`.
   - **Vàng tích trữ (`GOLD_INVESTMENT`):** chỉ `GOLD_INVESTMENT` (không gồm `SILVER_INVESTMENT`, `ACCESSORY`, `NULL`).
2. **Option 3 khi dòng sản phẩm có `quantity > 1`** (Option 2 đã đổi theo SRS Type 2 / Type 4 ngày 2026-12-24, xem §1A):
   - Nhân viên chỉ chọn **đúng 1 dòng sản phẩm**, mức giảm áp dụng cho **toàn bộ số lượng của dòng đó**:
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

## 1A. SRS Type 2 / Type 4 (PO chốt 2026-12-24)

- **Chung Type 2 (`ITEM_UNIT_PRICE`) & Type 4 (`ITEM_PIECE_DISCOUNT`, «Giảm giá sản phẩm»):**
  - 1 voucher áp được **nhiều sản phẩm khác nhau (SKU khác nhau)** trên cùng hóa đơn; mỗi sản phẩm tính **độc lập**.
  - **PO 2026-12-27:** mức giảm **nhân số lượng** của dòng. Ví dụ 1 chiếc giảm 3.000đ thì mua 5 chiếc cùng SKU giảm 15.000đ. Hóa đơn đã chốt giữ snapshot cũ.
  - Trần `max_discount_amount_dong` (PERCENT) áp **riêng từng sản phẩm**, nhân số lượng của dòng (`trần × SL`). Tổng giảm voucher = tổng giảm các sản phẩm đã chọn.
  - Tự điền mức tối đa từng sản phẩm; nhân viên sửa được. Nhập vượt tối đa → giữ số đã nhập, cảnh báo «Số tiền giảm vượt quá số tiền giảm tối đa của voucher. Vui lòng chọn voucher khác.», chặn F9 (FE + BE), giữ giỏ.
- **Type 2 + checkbox «GIẢM % CHÊNH LỆCH BÁN RA - MUA VÀO»** (`pos_vouchers.discount_on_spread`, chỉ PERCENT):
  - Giá mua 1 chiếc = `weight_chi × gold_price_rows.buy / board_unit_chi` của bảng giá liên kết (`pos_skus.price_row_id`), **không** dùng giá vốn bình quân.
  - Giảm tối đa = `Math.round(((giá bán 1 chiếc − giá mua 1 chiếc) × % / 100) × SL)`, chặn ở chênh lệch cả dòng (`Math.round((bán − mua) × SL)`) và trần × SL.
  - POS hiện cùng 1 dòng: «Chênh lệch {chênh lệch 1 sản phẩm = giá bán − giá mua} · Tối đa {mức giảm cả dòng}». Tăng SL thì chênh lệch giữ nguyên, mức tối đa tăng theo SL.
  - SP không liên kết bảng giá, giá mua ≤ 0 hoặc giá bán ≤ giá mua → không chọn được.
  - Snapshot lưu `discount_on_spread`, `buy_amount_dong` (giá mua 1 chiếc), `base_amount_dong` = chênh lệch cả dòng.
- **Type 2 không chênh lệch:** % → `Math.round((giá bán 1 chiếc × SL × % ) / 100)`; VNĐ cố định → `min(giá trị × SL, giá bán × SL)`.
- **Type 4:** chỉ SP hiển thị đơn vị **MÓN** (cùng `displayAsPiece` của card POS / hóa đơn; DB: `pos_private.voucher_is_piece_display`). % → `Math.round((giá bán 1 chiếc × SL × %) / 100)`; VNĐ cố định → `min(giá trị × SL, giá bán × SL)`.
- **Type 1 / Type 3 giữ nguyên** (Type 3 vẫn nhân số lượng theo quyết định 2026-12-22). Yêu cầu Type 3 chỉ giảm 1 chiếc (2026-12-27) chưa đổi rule này.
- Snapshot: 1 dòng mỗi sản phẩm; unique `(sale_id, apply_group, discount_scope, target_sku_id)`. Phôi in gộp 1 dòng / mã voucher.
- **PO 2026-12-26:** một hóa đơn được áp **nhiều voucher** khi khác **hình thức giảm** (`discount_scope`: Tổng hóa đơn / Đơn giá sản phẩm / Giá công bán / Giảm giá sản phẩm). Trùng khi **cùng nhóm áp dụng và cùng hình thức giảm** thì không áp cùng lúc; chọn mã mới cùng hình thức thì thay mã đang áp. Hai nhóm khác nhau (Trang sức và Vàng tích trữ) vẫn áp được cùng hình thức. Mỗi voucher tính trên giá gốc của phạm vi đó; tổng giảm = cộng các voucher; server chặn nếu tổng giảm vượt tổng hóa đơn. Type 3 xem trước và chọn mặc định dòng có tiền công > 0, không lấy dòng đầu nhóm khi dòng đó công = 0.
- Migration: `20261223183332_p18_voucher_type2_spread_type4_piece.sql` (backup `tlkv_backup_20261110._routines__p18_voucher_type2_type4`, `pos_vouchers__p18_type2_type4`).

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
  - **Thay đổi 2026-12-24 (P20):** Excel Báo cáo tiền giảm **theo dòng** (Type 1 gộp ô theo nhóm), «Mã voucher» chỉ gộp khi cùng mã; thêm cột «Hình thức giảm» ở cả Hóa đơn + Báo cáo. Xem `P20-00-LABEL-AUDIT-PERSIST-VOUCHER-EXCEL.md`.
- Giới hạn đã biết: bảng top sản phẩm trong báo cáo dùng doanh thu dòng trước giảm; dòng quỹ YC hiển thị số trước giảm.
- Bảng mới (có explicit `GRANT` cho `authenticated` & `service_role` + RLS theo §32.1, không grant `anon`):
  - `public.pos_vouchers`
  - `public.pos_sale_voucher_snapshots`
- Mở rộng `public.pos_sales`: `subtotal_before_discount_dong`, `voucher_discount_dong`.
- Mở rộng `public.pos_complete_sale` & `pos_private.complete_sale`: thêm tham số `p_vouchers jsonb default '[]'::jsonb`, tự validate toàn bộ 9 điều kiện §10 SRS trên server.
- **2026-12-26:** nhiều voucher / hóa đơn nếu khác hình thức giảm trong cùng nhóm. Backup `tlkv_backup_20261110._routines__p18_voucher_stack` + `pos_sale_voucher_snapshots__p18_stack`.
- **2026-12-27:** Type 2 / Type 4 nhân số lượng; POS hiện chênh lệch cùng dòng mức tối đa. Migration `20261227091404_p18_voucher_type2_qty.sql`; backup `tlkv_backup_20261110._routines__p18_voucher_type2_qty`. Type 3 giữ nguyên.
- **2026-12-27:** «Chênh lệch» trên POS là giá bán − giá mua của **1 sản phẩm** (vd. 1.224.000 − 1.209.000 = 15.000), không cộng theo SL. «Tối đa» vẫn nhân SL.
