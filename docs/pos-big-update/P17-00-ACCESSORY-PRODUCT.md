# P17 — Sản phẩm phụ (túi, hộp, khăn, quà tặng, phụ kiện)

> Chốt yêu cầu: 2026-12-22 · Nguồn: SRS "Bổ sung loại sản phẩm phụ (quà tặng / sản phẩm đi kèm)" + quyết định PO ngày 2026-12-22
> Trạng thái: **Phase 0 (sổ)** — chưa migration, chưa code, chưa ghi DB.

## 1. Yêu cầu đã chốt

| # | Quyết định |
|---|------------|
| Q1 | Nhận diện bằng `products.metal_class = 'ACCESSORY'` và `pos_skus.receive_metal_kind = 'ACCESSORY'`. Không thêm cột mới. |
| Q2 | Sản phẩm phụ chỉ hiển thị: **Tên, mã SKU, MSP (nếu có), Giá bán, Số lượng**. Không hiện / không nhập: tuổi vàng, hàm lượng, khối lượng, LINK giá, hệ số, công. |
| Q3 | `pos_skus.weight_chi` bắt buộc > 0 (ràng buộc DB). Sản phẩm phụ lưu giá trị nội bộ `1`; giá trị này không hiển thị và bị loại khỏi mọi phép cộng trọng lượng vàng/bạc. |
| Q4 | Được sửa RPC và bộ lọc của `pos`, `purchase`, `fund-gold`, `reporting` **chỉ để** nhận diện và loại ACCESSORY khỏi Bán, Mua vàng/bạc, Quỹ vàng, tổng trọng lượng vàng/bạc. |
| Q5 | Sản phẩm phụ vẫn hiện đầy đủ ở: quản lý sản phẩm, Kho, Nhập kho, Tồn kho, Kiểm kê, Lịch sử, In tem. |
| Q6 | Tab **"In tem trước nhập kho" KHÔNG thêm** lựa chọn sản phẩm phụ. Chỉ thêm vào **"In tem kiêm nhập kho"** và tab Kho "Nhập sản phẩm phụ". |
| Q7 | Mỗi chiếc nhập kho có 1 MSP riêng, như vàng/bạc (`pos_mint_label_piece`). |
| Q8 | Không dùng mã ticket trong chú thích code (dự án không phải POEMS). |

## 2. Business rule

| # | Rule | Kiểm chứng |
|---|------|-----------|
| R1 | Sản phẩm phụ là hàng tồn kho thực tế; nhập kho đi qua `pos_private.receive_purchase` + ledger `PURCHASE_RECEIVED`. | T8, T9 |
| R2 | Không tự gắn LINK bảng giá (kể cả khi tên trùng "nhẫn tròn", "bông lúa"). | T2 |
| R3 | Giá bán lưu ở `pos_skus.manual_sell_dong`; `labor_fee_dong = 0`; `sell_pricing_mode = null`. | T1 |
| R4 | Sản phẩm phụ **không** bán được qua POS: backend chặn, không chỉ ẩn UI. | T15, T16 |
| R5 | Sản phẩm phụ **không** mua vào, không đổi (Mua đổi / Bán đổi), không gắn Quỹ vàng. | T17, T18 |
| R6 | Sản phẩm phụ không cộng vào tổng trọng lượng vàng/bạc trên báo cáo. | T19 |
| R7 | `products.is_active = false` để không hiện trên Website. | T5 |
| R8 | SKU cũ có `receive_metal_kind = null` vẫn hiện bình thường ở Bán/Mua (không dùng `.neq` trần vì loại mất `null`). | T22 |
| R9 | Không sửa dữ liệu sản phẩm hiện hữu. | T24 |

## 3. Module boundary

| Allowed | Module |
|---------|--------|
| `supabase/migrations/*accessory*` | migration |
| `src/shared/lib/metal-class.ts` | shared (chỉ hằng số phân loại) |
| `src/modules/product/**`, `src/app/(admin)/products/**` | product |
| `src/modules/inventory/**`, `src/app/(admin)/inventory/**` | inventory |
| `src/modules/label-print/components/CombinedReceivePrintPanel.tsx`, `LabelPreview`, `print.ts` | label-print |
| Bộ lọc catalog Bán/Mua/Quỹ vàng/Excel (chỉ điều kiện loại trừ) | pos, purchase, fund-gold, reporting |

| Forbidden | Lý do |
|-----------|-------|
| `DraftLabelPanel`, `pos_receive_label_draft` | Q6 |
| `receive_purchase`, `apply_stock_change`, `pos_list_product_admin` | Dùng lại nguyên trạng |
| Website `js/**`, `admin/**`, `routes/**` | Q7 P5-01 + không thuộc phạm vi |
| Bảng mới / CRUD riêng | SRS §4 |

## 4. DB impact

- Không tạo bảng mới → §32.1 không phát sinh GRANT bảng mới; chỉ `create or replace` hàm, giữ nguyên grant hiện có (kiểm tra lại `_routine_grants` sau migration).
- Ràng buộc:
  - `products_metal_class_check`: thêm `'ACCESSORY'`.
  - `pos_skus_receive_metal_kind_chk`: thêm `'ACCESSORY'`.
- Hàm sẽ thay đổi (expand, không drop):
  - `pos_private.create_order_jewelry_sku` — nhánh ACCESSORY.
  - `public.tlkv_sync_pos_sku_from_product` — bỏ qua gắn bảng giá khi ACCESSORY.
  - `pos_private.require_saleable_sku` — chặn ACCESSORY (P0001).
  - `pos_private.compute_gold_unit` — không chạm nhánh vàng/bạc.
  - `pos_private.sku_is_silver` — không đổi kết quả cho vàng/bạc.
  - RPC bán / mua / đổi / quỹ vàng / báo cáo tổng trọng lượng — chặn ACCESSORY (liệt kê đầy đủ trong Phase 1, sau khi đọc định nghĩa).
- Snapshot trước migration (theo `00-BACKUP-ROLLBACK.md` §3): bảng `pos_skus`, `products`; `pg_get_functiondef` của từng hàm ở trên. **Chưa thực hiện** — cần xác nhận trước khi ghi DB.
- Rollback: `create or replace` về định nghĩa đã snapshot; không xóa dữ liệu.

## 5. API / RPC contract

- Không đổi chữ ký hàm công khai.
- `pos_list_product_admin`: giữ nguyên; `p_metal_class = 'ACCESSORY'` lọc được nhờ CHECK mới.
- `pos_receive_order_purchase`: giữ nguyên; `order_product.metal_class = 'ACCESSORY'` đi qua `create_order_jewelry_sku`.
- Lỗi mới: `P0001` "Sản phẩm phụ chưa mở bán" khi bán; `22023` "Sản phẩm phụ không mua vào / không đổi" khi mua/đổi.

## 6. Logic cũ phải giữ nguyên (regression)

- P5-01: 4 giá trị vàng/bạc, filter Bán/Mua/Kho/In tem/list SP, Excel cột loại.
- P9: nhập vàng (TL × HL × spot + công nhập), heso `(TL×HL×board_sell + công bán) × hệ số`, bạc manual, không autofill bảng giá cho bạc.
- P9.4: vàng không link `manual_sell`.
- P7: Draft nhận qty=1, mint MSP, in tem — không đổi.
- P14: Mua đổi / Bán đổi, void cặp.
- Rounding (Rule 7.1): `Math.round` một lần ở kết quả cuối.

## 7. Hard-test checklist (DevTools, port 3000, đăng nhập trước)

Chi tiết test case: T1–T25 trong báo cáo phân tích ngày 2026-12-22.
Mã phiếu PN và SKU test phải ghi lại để void / ẩn sau test (Rule P10 / P9 hard-test).

## 8. Thiết kế đã chốt khi viết migration (2026-12-22)

- **Không** đặt `pos_skus.is_active = false` để chặn bán: Kho lọc `is_active = true` (`inventory/query.ts`), nên sẽ làm mất SKU phụ khỏi Kho (vi phạm Q5).
- SKU phụ: `is_active = true`, `receive_metal_kind = 'ACCESSORY'`, `products.is_active = false` (không lên Website), `is_order_jewelry = true` (trigger sync bỏ qua, không tự gắn bảng giá theo tên).
- Chặn ở backend bằng **trigger** `BEFORE INSERT/UPDATE` trên `pos_sale_items`, `pos_buy_items`, `pos_held_order_items`, `pos_employee_gold_stock`. Lỗi `P0001` làm rollback cả giao dịch (không có outcome một nửa). Không viết lại `complete_sale`, `complete_exchange`, `create_buy_intake`, `complete_buy`.
- Trigger `guard_accessory_kind_change` trên `pos_skus`: không chuyển SKU ACCESSORY sang GOLD/SILVER và ngược lại.
- Hàm mới: `pos_private.create_accessory_sku`, `public.pos_set_accessory_sku_price`. `pos_receive_order_purchase` có nhánh ACCESSORY (bỏ `weight_chi`, `gold_age`); luồng vàng/bạc giữ nguyên. Tab "In tem kiêm nhập kho" đi qua `pos_receive_label_order_purchase` → `pos_receive_order_purchase`, nên một chỗ rẽ nhánh là đủ.
- `pos_employee_gold_search_skus`: loại ACCESSORY.
- UI: `pos/query.ts` `applySkuFilter` loại ACCESSORY (dùng `receive_metal_kind.is.null` để giữ SKU cũ).
- Migration nháp: `supabase/migrations/20261222120000_p17_accessory_product.sql` — **chưa chạy** ở đâu.
- Chưa xử lý (còn Phase sau): `pos_list_assignable_skus` (chỉ chặn ở trigger, UI picker còn hiện), báo cáo `pos_export_*` (kiểm tra lại), các form UI (product, inventory, label-print).

## 9. Lịch sử thay đổi

| Ngày | Nội dung |
|------|----------|
| 2026-12-22 | Tạo sổ từ SRS + audit DB production (chỉ đọc). Chốt Q1–Q8. Phase 0 (sổ + README). |
| 2026-12-22 | Snapshot pre-migration vào `tlkv_backup_20261110`: `products__p17` (2.137 dòng), `pos_skus__p17` (2.455), `pos_inventory_stock__p17` (2.454), `_routines__p17` (57 hàm). Không đổi dữ liệu nghiệp vụ. |
| 2026-12-22 | Viết migration nháp `20261222120000_p17_accessory_product.sql` + lọc catalog Bán hàng. `npm run check` đạt. Chưa áp production; chưa tạo preview branch (anh không đồng ý chi phí). |
