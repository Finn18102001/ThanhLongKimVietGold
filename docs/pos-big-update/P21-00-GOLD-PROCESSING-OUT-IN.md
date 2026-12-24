# P21 — Xuất đi gia công & Nhập trả gia công (TLKV POS)

> Trạng thái: **SRS đã chốt; migration `20261224140000_p21_gold_processing_out_in.sql` đã apply Production (2026-12-24); code BE + UI tab «Gia công» đã xong (`tsc` + `npm run check` đạt). Chưa hard-test end-to-end, chưa commit trước thời điểm này.** Chốt nghiệp vụ 2026-12-24 (qua chat với PO); §8 đã đóng.
> Người làm: ECO0692_ANHNT · Module chính: `inventory`, `pos`, `invoice`, `reporting`, `fund-gold`

## 0. Brief (tóm tắt trước khi làm)

- **Goal:** Khi khách đem hàng đi xưởng gia công, cửa hàng vẫn sở hữu số vàng đó nhưng **không bán được** trong thời gian gia công. Khi xưởng trả về, nhập lại bằng **mã phiếu xuất gia công** để hệ thống kiểm soát số chỉ, không tốn tiền mua hàng.
- **Ví dụ đúng (expected):** Xuất 10 chỉ vàng thị trường đi gia công → phiếu `GC000001`. POS ẩn đúng 10 chỉ đó khỏi bán. Nhập trả: 10 chiếc Bông Lúa Vàng 0.1 Chỉ + 20 chiếc Bông Lúa Vàng 0.2 Chỉ + 5 chiếc Nhẫn Tròn Kim Việt 1 Chỉ = tổng ≤ 10 chỉ → cho lưu. Tiền mua hàng = 0.
- **Không làm trong P21:**
  - Không chọn Nhà cung cấp / xưởng gia công trên phiếu.
  - Không in phiếu xuất GC.
  - Không cho nhân viên thường thao tác (chỉ Admin).
  - Không tính tiền công gia công trả xưởng (không có khoản chi trên phiếu).
  - Không sửa logic bán hàng POS ngoài việc loại hàng đang gia công khỏi tồn bán được.
  - Không sửa logic nhập kho thường, kiểm kê, voucher (chỉ tái dùng form nhập).
- **Done checklist:**
  - [ ] Xuất GC: tạo phiếu `GC######`, trừ tồn bán được, tăng tồn đang gia công, ghi giao dịch kho.
  - [ ] POS không bán được số chỉ đang gia công.
  - [ ] Nhập trả GC: chỉ 1 lần / mã; tổng chỉ nhập ≤ chỉ xuất (server chặn).
  - [ ] Nhập trả: SP đã có → cộng tồn; chưa có → tạo SP mới như nhập thường.
  - [ ] Tiền mua hàng = 0; không phát sinh chi quỹ / công nợ NCC từ phiếu GC.
  - [ ] Hao hụt (chỉ xuất − chỉ nhập) ghi nhận khi đóng phiếu.
  - [ ] Chỉ Admin thao tác; mọi lỗi trả `ActionResult`.
  - [ ] `tsc`, `npm run check`, unit test, hard-test UI (chứng từ test được ghi để void).

## 1. Yêu cầu (nguyên văn đã chốt)

1. «Xuất hàng dạng đi gia công: Cửa hàng vẫn sở hữu số vàng đó chỉ là số vàng đó sẽ không bán được (có cờ ẩn/hiện ở POS rồi) và khi xuất sẽ có mã hoá đơn xuất để khi nhập hàng quay trở lại…»
2. «Nhập kho / nhập kho import scans mã hoá đơn xuất hàng đi xưởng đó, tính xem bao nhiêu chỉ và bao nhiêu sản phẩm rồi cho user nhập kho / nhập kho import và thêm sửa xoá các sản phẩm bình thường, với điều kiện không được vượt quá số chỉ xuất kho.»
3. «Số lượng vàng trong kho gần như không thay đổi hoặc giảm nhẹ vì gia công làm giảm khối lượng. Số tiền phải chi để nhập kho = 0. Check luôn sản phẩm nhập lại có trong kho chưa: nếu có → cộng số lượng; nếu chưa → coi như SP mới, fill CRUD như bình thường, chỉ khác là giá vốn và công nhập không do cửa hàng chi trả.»
4. Chốt bổ sung:
   - **Tồn khi xuất GC:** chuyển sang trạng thái **«Đang gia công»** (không mất khỏi sở hữu, không bán được).
   - **Nhập trả:** **1 lần duy nhất / mã GC**. Phần chênh lệch (chỉ xuất − chỉ nhập) tự tính **hao hụt** và đóng phiếu.
   - **Giá vốn / công nhập:** nhập như form nhập thường (trường «Giá vốn / chiếc (VND, số nguyên)» và «Tiền công nhập (VND)») và **lưu trên SP**; chỉ **không phát sinh tiền chi** cho phiếu này.
   - **Phạm vi loại hàng:** mọi loại vàng/bạc (không giới hạn metal_class), **trừ** hàng ACCESSORY.
   - **Ẩn POS:** theo số lượng (chỉ phần đang gia công bị ẩn), không ẩn cả SKU.
   - **Quyền:** **Admin**.
   - **Nhà cung cấp / xưởng:** không chọn. **Ghi chú** (tự do, bắt buộc không rỗng) là đủ.
   - **In phiếu:** không.

## 2. Business rules (kiểm chứng được)

| # | Rule |
|---|------|
| R1 | Chỉ Admin tạo phiếu xuất GC và nhập trả GC. Server kiểm tra quyền (`assertAdminWrite`), UI ẩn nút với nhân viên. |
| R2 | Mọi loại vàng/bạc đang có tồn được chọn để xuất GC (không lọc theo `metal_class`). **Không** áp dụng cho hàng `ACCESSORY` (sản phẩm phụ P17) — PO chốt 2026-12-24. |
| R3 | Phiếu xuất GC có mã `GC` + 6 số, sinh bởi server, duy nhất. Có ghi chú bắt buộc (không rỗng). Không có NCC/xưởng và không có in. |
| R4 | Số chỉ xuất của 1 dòng = `số lượng × weight_chi` (cùng quy ước «Số chỉ» của Excel kho). Tổng phiếu = tổng các dòng. Làm tròn chỉ theo 4 chữ số thập phân (như Excel hiện có), làm tròn **một lần** ở cuối. |
| R5 | Xuất GC: trừ **tồn bán được**, cộng **tồn đang gia công** cùng số lượng, trong 1 transaction; mỗi dòng có giao dịch kho (`type = GC_OUT`) gồm before/after, actor, reference = mã phiếu GC. |
| R6 | Số lượng xuất không vượt tồn bán được tại thời điểm xuất. Server kiểm tra trong transaction (khóa dòng tồn). |
| R7 | **Ẩn theo số lượng** (PO chốt 2026-12-24): POS chỉ bán phần tồn bán được = tồn − đang gia công, cùng SKU vẫn bán được phần còn lại. Không dùng `pos_skus.is_active` để ẩn khi chỉ một phần đang gia công. |
| R8 | Nhập trả GC chỉ thực hiện **1 lần** cho mỗi mã GC. Sau khi đóng, mã GC không nhận thêm dòng. |
| R9 | Nhập trả: người dùng quét/nhập mã GC → hệ thống hiển thị tổng chỉ và số lượng đang gia công của phiếu đó. |
| R10 | Tổng **số chỉ nhập trả** (tổng các dòng nhập) phải ≤ **tổng số chỉ xuất**. Server kiểm tra; vượt → `ActionResult` lỗi, không lưu. |
| R11 | Mỗi dòng nhập trả có đủ trường như nhập kho thường (tên, thương hiệu, hàm lượng, định lượng, số lượng, giá vốn/chiếc, tiền công nhập…) và **được sửa/xóa** trước khi đóng phiếu. |
| R12 | Dòng nhập trả khớp SP **đã có** trong kho (theo cùng quy tắc định danh SKU của nhập kho thường) → **cộng số lượng** vào SKU đó. Không khớp → tạo SKU mới như nhập kho thường. |
| R13 | **Tiền mua hàng = 0** cho phiếu nhập trả: không tạo phiếu mua, không chi quỹ tiền/vàng, không công nợ NCC. Giá vốn và công nhập vẫn được lưu trên SP như nhập thường. |
| R14 | Khi đóng phiếu nhập trả: phần `chỉ xuất − chỉ nhập` ghi **hao hụt** (`type = GC_LOSS`, before/after, actor, reference = mã GC). Phiếu chuyển `CLOSED`. |
| R15 | Tồn đang gia công sau khi đóng = 0. Sau đóng, toàn bộ tồn nhập trả nằm ở tồn bán được. |
| R16 | Mọi thay đổi tồn có giao dịch kho (Rule 3). Thời gian = giờ server. Số tiền = integer VND. |
| R17 | Chỉ được hủy phiếu GC khi **chưa** có dòng nhập trả nào. Hủy hoàn tồn đang gia công về tồn bán được, có lý do bắt buộc, không xóa phiếu. |
| R18 | Tất cả Server Actions trả `ActionResult` (không throw lỗi nghiệp vụ). |

## 3. Module boundary

- **Allowed:**
  - `src/modules/inventory/**` (phiếu GC, form nhập trả, nhập import, service tồn).
  - `src/modules/pos/**` chỉ phần đọc «tồn bán được» (không đổi luồng bán).
  - `src/modules/reporting/**` và `invoice` chỉ nếu cần hiển thị tồn đang gia công (xem §9 — mở).
  - Migration P21.
- **Forbidden:** `purchase`, `fund-cash`, `fund-gold`, `cashflow`, `voucher`, `form02`, auth/session.
- **Cross-module:** POS đọc tồn bán được qua query/service contract của `inventory`, không đọc bảng nội bộ.

## 4. DB impact (đề xuất — chốt khi làm migration)

- **Phiếu GC:** bảng `pos_processing_orders` (id, gc_no unique, status `OPEN|CLOSED|VOIDED`, note NOT NULL, actor_email, created_at, closed_at, voided_at, void_reason).
  - Dòng xuất: `pos_processing_out_lines` (order_id, sku_id, quantity, weight_chi_snapshot, total_chi).
  - Dòng nhập trả: `pos_processing_return_lines` (order_id, sku_id, quantity, weight_chi, cost_price_dong, labor_dong, ...).
- **Tồn đang gia công:** cột/bảng đếm theo SKU (`processing_quantity`) hoặc bảng số dư theo SKU; **không** lưu tồn bằng số đọc lại từ giao dịch.
- **Giao dịch kho:** dùng `pos_inventory_transactions` với `type` mới: `GC_OUT`, `GC_RETURN_IN`, `GC_LOSS`, `GC_VOID_RELEASE`, `reference_type = 'PROCESSING_ORDER'`.
- **Grant (§32.1):** mọi bảng mới có `enable row level security`, `revoke all from anon`, không grant `anon`; grant `authenticated` chỉ khi cần đọc trực tiếp, còn lại qua RPC `security definer` + `service_role`.
- **Backup (§3):** snapshot `pos_skus`, `pos_inventory_transactions`, và các hàm tồn sẽ chạm vào `tlkv_backup_20261110` trước khi apply.
- **Rollback:** drop các bảng/hàm mới; không đụng dữ liệu tồn gốc nếu chưa có phiếu GC.

## 5. API / RPC contract (đề xuất)

| Hàm | Mục đích | Ghi chú |
|---|---|---|
| `pos_create_processing_out(lines[], note)` | Tạo phiếu GC + trừ tồn bán được, cộng đang gia công | Admin; trả phiếu + mã GC |
| `pos_get_processing_order(gc_no)` | Tổng chỉ xuất, đã nhập, còn lại | Cho màn nhập trả |
| `pos_add_processing_return_line(gc_no, line)` | Thêm dòng nhập trả (khớp SKU / tạo SKU mới) | Kiểm tổng chỉ ≤ xuất |
| `pos_update_processing_return_line(...)` / `pos_delete_processing_return_line(...)` | Sửa/xóa dòng trước khi đóng | Chỉ khi OPEN |
| `pos_close_processing_order(gc_no)` | Đóng: ghi hao hụt, đưa tồn về bán được | 1 transaction |
| `pos_void_processing_order(gc_no, reason)` | Hủy phiếu chưa nhập trả | Hoàn tồn |

Server Actions tương ứng trong `src/modules/inventory/processing-actions.ts`, trả `ActionResult`.

## 6. Logic cũ phải giữ nguyên (regression)

- Nhập kho thường / Nhập import Excel: không đổi hành vi cho đường nhập mới ngoài phần «nhập trả GC».
- Bán POS: chỉ thêm điều kiện «trừ tồn đang gia công». Voucher, hóa đơn, quỹ không đổi.
- Kiểm kê tem (P20): không đổi.
- Tồn kho hiện tại / Lịch sử biến động: phải hiển thị giao dịch mới có nhãn rõ ràng.
- Chính sách phiên 24h + OTP: không đổi.

## 7. Hard-test checklist (DevTools, local dev, tài khoản `tuananh18101@gmail.com`)

Mọi chứng từ test ghi mã vào `_HARDTEST-P21-...md` để void sau test.

- [ ] Xuất 10 chỉ → phiếu `GC0000xx` tạo; tồn bán được giảm 10 chỉ; POS không bán được số đó.
- [ ] Nhân viên thường không thấy/không gọi được chức năng (quyền).
- [ ] Nhập trả 10 chỉ đúng → đóng → tồn đang gia công = 0, hao hụt = 0.
- [ ] Nhập trả vượt chỉ xuất → lỗi, không lưu.
- [ ] Nhập trả: SP đã có → cộng số lượng; SP mới → tạo mới.
- [ ] Không có phiếu chi / công nợ NCC phát sinh (kiểm tra quỹ & `pos_buys`).
- [ ] Hủy phiếu chưa nhập trả → tồn hoàn về.
- [ ] Excel tồn/giao dịch có dòng `GC_*`.

## 8. Giả định & điểm cần xác nhận trước khi code

| # | Điểm | Giả định hiện tại |
|---|------|-------------------|
| A1 | Cách ẩn POS khi chỉ một phần số lượng đang gia công | **Đã chốt (2026-12-24): ẩn theo số lượng** (R7). Cờ `pos_skus.is_active` không đổi. |
| A2 | Hàng `ACCESSORY` có được xuất GC không? | **Đã chốt (2026-12-24): không** (R2). |
| A3 | «Cùng SP» khi nhập trả khớp theo tiêu chí nào? | Cùng quy tắc định danh SKU của nhập kho thường hiện có. |
| A4 | Hao hụt có cần ghi **giá trị tiền** không? | Không — chỉ ghi số chỉ/số lượng (không có tiền chi). |
| A5 | Hiển thị phiếu GC trong Báo cáo / Hóa đơn? | Không trong P21 (chỉ kho + lịch sử biến động). |

## 9. Lịch sử thay đổi

- 2026-12-24: Tạo SRS P21 từ chốt nghiệp vụ qua chat (loại nào cũng được, Admin, không NCC/xưởng, ghi chú, không in). Chưa code.
