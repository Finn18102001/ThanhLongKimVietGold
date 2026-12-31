# P30 — Tab Mua vào và voucher mua lại

> Chốt: 2026-12-30 · Người chốt: PO (SRS + câu trả lời t348u, sửa t351u)  
> Contract: [`../SYSTEM_DEVELOPMENT_RULES.md`](../SYSTEM_DEVELOPMENT_RULES.md) · Backup: [`00-BACKUP-ROLLBACK.md`](./00-BACKUP-ROLLBACK.md)

## 1. Yêu cầu (nguyên văn đã chốt)

SRS «Cập nhật tab Mua vào và Voucher mua hàng» (2026-12-30), cộng các chốt PO cùng ngày:

1. Mua vào chia 4 tab: Vàng tích trữ, Vàng trang sức, Vàng thị trường, Bạc.
2. Xóa card 99 trên Mua vào. Tab vàng thị trường giữ 3 card: 999.9, 99.9, 9.
3. Hai cách mua: sản phẩm gắn bảng giá, và sản phẩm tự nhập giá mua cùng thông tin liên quan.
4. Giá 2 card trang sức lấy dòng bảng giá `/admin`: `Trang Sức Vàng Ta` tuổi `999,9` và `99,9`.
5. Voucher mua lại tính trên tổng hóa đơn gốc. Ví dụ tổng `10.000.000`, voucher 90% → tiền cửa hàng trả khách `9.000.000`. `11.880.000 × 90% = 10.692.000`. Không trừ 90% rồi trả phần còn lại.
6. Được bỏ qua luồng nấu với hàng không phải vàng/bạc thị trường. Các nghiệp vụ khác giữ nguyên.
7. t351u: section «Hóa đơn mua hàng của khách» luôn hiện trên đầu Phiếu mua. Nhân viên nhập mã hóa đơn, Kiểm tra HĐ. Hệ thống tìm hóa đơn, điền đủ sản phẩm và số lượng vào Phiếu mua, lấy ngày mua, rồi mới biết add voucher được hay không. Giao diện add voucher giống bên bán hàng.

## 2. Business rule

| # | Rule |
|---|------|
| R1 | Tab Mua vào: Vàng tích trữ = `GOLD_INVESTMENT`; Vàng trang sức = `GOLD_JEWELRY` + 2 card trang sức; Vàng thị trường = 3 card 999.9 / 99.9 / 9; Bạc = `SILVER_INVESTMENT` + `SILVER_JEWELRY` + card bạc thị trường. Mua đổi giữ lưới cũ. |
| R2 | Lưới catalog Mua vào vẫn hiện sản phẩm kể cả tồn 0. Không thêm bộ lọc ẩn hết hàng. |
| R3 | Catalog gắn bảng giá: giữ giá mua / chỉ và khoảng ±300.000. Đổi hàm lượng trên dòng catalog không tính lại giá. |
| R4 | Card trang sức 999.9 / 999: nhập tuổi và trọng lượng. Giá / chỉ = giá mua dòng `Trang Sức Vàng Ta` đúng tuổi card, nhân hệ số tuổi giống card vàng thị trường. Tuổi khớp chuẩn card thì lấy nguyên giá card. `Math.round` một lần ở giá / chỉ cuối, rồi nhân trọng lượng và làm tròn một lần ở thành tiền. |
| R5 | Card trang sức không phải vàng thị trường: được bỏ qua nấu. SKU nội bộ `GJ-*`, `is_active=false`, `is_market_gold=false`, `jewelry_buy_class` = `9999` hoặc `999`. |
| R6 | Kho chỉ gộp hiển thị SKU `jewelry_buy_class`. Giữ SKU và dữ liệu gốc. Export dùng dòng thô. |
| R7 | Voucher có `usage_scope` `SALE` hoặc `BUY`. Voucher cũ = `SALE`. Voucher `BUY` bắt buộc `PERCENT` và `invoice_window_months` 1, 2 hoặc 3. Thời hạn hóa đơn tính từ `issued_at` theo ngày lịch `Asia/Ho_Chi_Minh`, độc lập với `starts_at` / `ends_at`. Voucher vẫn phải đang active và trong hạn Active. |
| R8 | Bán hàng chỉ đọc voucher `SALE`. Server từ chối voucher `BUY` trên hóa đơn bán. |
| R9 | Mua lại bắt đầu từ hóa đơn khách. Hóa đơn gốc phải `ISSUED`, đơn bán `COMPLETED`, cùng cơ sở, chưa hủy, chưa dùng cho phiếu mua lại khác. Kiểm tra HĐ điền đủ sản phẩm và số lượng trên hóa đơn vào Phiếu mua, gắn khách của hóa đơn, hiện ngày mua. Không bắt đúng 1 dòng vàng trang sức. Căn cứ = `pos_sales.subtotal_before_discount_dong`, nếu trống thì `pos_invoices.total_dong`. Không dùng số đã trừ voucher bán. Khách trên phiếu mua lại phải trùng khách trên hóa đơn. |
| R10 | Sau khi có ngày mua, mới mở chọn voucher. Voucher chỉ chọn được khi hóa đơn còn trong thời hạn của voucher đó. Tiền cửa hàng trả khách = `round(tổng gốc × tỷ lệ / 100)` một lần. Ví dụ 90% của `11.880.000` là trả `10.692.000`, không phải trừ `10.692.000`. Server tính lại, không tin số frontend. Bỏ kiểm ±300.000 cho phiếu mua lại. Nếu sau đó có nhập KL sau nấu, giữ nguyên tiền mua lại đã khóa. Không add voucher thì mua theo giá mua thường của các dòng đã điền. |
| R11 | Nhập kho, giá vốn, quỹ, hóa đơn mua, Phiếu 02 giữ luồng mua hiện tại. Kho tăng khi phiếu mua hoàn thành, không tăng lúc mới tiếp nhận. Mua lại nhập đúng SKU trên hóa đơn. |
| R12 | Không thêm note / helper text ngoài label SRS: 4 tab, 2 hình thức mua, «Hóa đơn mua hàng của khách», «Kiểm tra HĐ», phạm vi Bán hàng / Mua hàng, thời hạn hóa đơn. Chọn voucher mua dùng cùng kiểu bán hàng: «Voucher», «+ Chọn voucher», ô tìm «Mã hoặc tên chương trình». Ô chọn voucher nằm trên ô ghi chú, giống tab bán hàng. Số tiền dòng sản phẩm giữ như hóa đơn, không ghi đè bằng tiền trả khách. Phần trừ voucher hiện ngay trên «Tổng cộng», giống bán hàng. Giá vốn khóa theo tiền trả khách khi có voucher, không hiện số đó trên dòng sản phẩm. |
| R13 | YC-CHI mua lại có voucher in cùng rule chiều 29/12: thành tiền dòng = giá hóa đơn gốc; dưới bảng là «Tổng tiền», «Số tiền giảm (voucher)», «Mã voucher», rồi «Tổng thanh toán» = tiền trả khách. Nội dung phiếu in câu nghiệp vụ `Chi tiền phiếu mua BUY-…`, không in note nội bộ Flag ON. Nhãn này áp cho mọi phiếu YC thu/chi (PO 2026-12-31). |

## 3. Module boundary

- Allowed: `purchase`, `voucher`, `inventory` (hiển thị kho + query tồn), `fund-cash` (in YC-CHI mua lại), migration P30, file sổ này và README.
- Guard hẹp: `pos_private.validate_and_record_sale_vouchers` từ chối voucher `BUY`. Không đổi công thức bán.
- Forbidden: Website catalog, POS lưới bán, Mua đổi, công thức giá catalog, P9 §5.

## 4. DB impact

- `pos_vouchers.usage_scope`, `pos_vouchers.invoice_window_months`. Bảng cũ, giữ GRANT hiện có.
- `pos_skus.jewelry_buy_class`.
- `pos_buys`: `buyback_invoice_id`, `buyback_invoice_no`, `buyback_voucher_id`, `buyback_base_dong`, `buyback_amount_dong`.
- Bảng mới `pos_buy_voucher_snapshots`: GRANT `select` cho `authenticated`, đủ quyền cho `service_role`, RLS bật, không grant `anon`.
- RPC: `pos_check_buyback_invoice`, `pos_list_jewelry_buy_card_prices`; thay `create_buy_intake`, `pos_create_buy_intake`, `pos_set_buy_melt_weights`.
- Backup `tlkv_backup_20261110.*__p30` và `_routines` trước khi replace.

## 5. API / RPC

- `pos_create_buy_intake` thêm `p_buyback jsonb default null` với `invoice_no` + `voucher_id`. Không gửi thì hành vi cũ. Mua thường không được lỗi `v_buyback` chưa gán.
- `pos_check_buyback_invoice(p_invoice_no)` trả hóa đơn hợp lệ, ngày mua, tổng gốc, khách, đủ dòng sản phẩm, số lượng và thành tiền dòng, cùng voucher mua còn hạn hóa đơn. Hóa đơn hợp lệ vẫn `ok` khi chưa có voucher phù hợp.
- `pos_list_jewelry_buy_card_prices` trả giá mua 2 card từ bảng giá.

## 6. Logic cũ phải giữ nguyên

- Mua catalog ±300.000 và mua thị trường (card, tuổi, khoản thu thêm, bắt buộc nấu).
- Skip-melt chỉ khi không có dòng `is_market_gold`.
- Voucher bán P18 / P20, snapshot bán, tổng sau giảm.
- Kho gộp vàng thị trường 9999 / 999 / 99 / 9 / bạc. Mua vào không còn card 99; POS bán không đổi trong P30.
- Quỹ 2 bước, tồn chỉ đổi khi hoàn thành kèm inventory transaction. In hóa đơn mua được từ `INVOICE_ISSUED` (PO 2026-12-31; đè chốt ẩn đến sau Phiếu 02).
- Rule 7.1: không làm tròn trung gian.

## 7. Hard-test checklist

- [x] Mua vào có 4 tab đúng nhóm.
- [x] Tab vàng thị trường chỉ 3 card, không còn card 99. Card bạc nằm tab Bạc.
- [x] Tab vàng trang sức có card 999.9 và 999, giá mua khớp bảng giá `11.880.000` và `11.860.000` tại thời điểm chốt.
- [x] Đổi tuổi trên card trang sức thì giá / chỉ đổi (`999.9` tuổi `980` → `11.642.400`). Lưới catalog Mua vào không mở ô tuổi trên phiếu; giá mua catalog giữ bảng giá ±300.000.
- [x] Tạo voucher Mua hàng 90%, hạn hóa đơn 1 tháng (`P30TEST90`, đã ngừng sau test).
- [x] Section hóa đơn luôn hiện trên đầu Phiếu mua. Kiểm tra HĐ điền đủ sản phẩm và số lượng, hiện ngày mua, rồi mới chọn voucher. `HD006825` điền Bông Lúa Vàng 0.1 SL 1. `HD006781` điền 4 dòng KGB, mỗi dòng SL 1.
- [x] Ví dụ tổng gốc 10.000.000 × 90% = trả khách 9.000.000. `HD006825`: gốc `1.214.000`, mua lại 90% = trả khách `1.092.600`. `HD006781`: gốc `5.467.000`, trả khách `4.920.300`.
- [x] Mua thường không cần hóa đơn. Hóa đơn sai `HD000000` báo không tìm thấy và không điền phiếu.
- [x] Mua trang sức card bỏ qua nấu được. Phiếu test `BUY-000889` (999.9, 0,1 chỉ, 1.188.000) đã hủy bằng Không đồng ý. Chưa nhập kho.
- [ ] Kho gộp dòng trang sức card, SKU gốc còn trong dữ liệu. Chưa có SKU `GJ-*` vì chưa hoàn thành phiếu mua card.
- [x] Không hoàn tất mua lại trên hóa đơn thật. Phiếu test `BUY-000889` đã `CANCELLED`.
- [x] t352u: dòng sản phẩm giữ thành tiền hóa đơn; voucher và phần trừ chỉ hiện phía trên Tổng cộng. `HD006827` + `P30FLOW2M`: dòng `1.214.000`, giảm `121.400`, tổng `1.092.600`. `HD006781`: 4 dòng giữ giá HĐ, tổng trả `4.920.300`. Không tạo phiếu mua.
- [x] t353u: **Xóa tất cả** bỏ chọn luôn khách hàng. Hard-test `HD006827` rồi Xóa tất cả: phiếu về **Chưa chọn khách**.
- [x] t355u: in lại `YC-CHI-000068` / `BUY-000890`: dòng `1.214.000`, giảm `121.400`, mã `P30FLOW2M`, tổng đề xuất `1.092.600`. Nội dung «Chi tiền phiếu mua BUY-000890». Không xác nhận QT, không hoàn tất phiếu.

## 8. Lịch sử thay đổi

- 2026-12-30: chốt P30 theo SRS và câu trả lời PO. Bắt đầu triển khai.
- 2026-12-30: apply migration + UI. Hard-test UI/RPC xong trừ phiếu mua card live (skip-melt + kho GJ).
- 2026-12-30: t351u sửa mua lại: kiểm tra hóa đơn điền phiếu, voucher sau ngày mua, 90% là số tiền trả khách.
- 2026-12-30: hard-test điền HĐ, trả 90%, voucher kiểu bán hàng, skip-melt `BUY-000889` đã hủy.
- 2026-12-30: t352u sửa UI: dòng sản phẩm giữ giá hóa đơn, voucher chỉ hiện trên Tổng cộng. Không đổi công thức trả khách hay giá vốn.
- 2026-12-30: t353u **Xóa tất cả** bỏ chọn luôn khách hàng. Hướng dẫn quầy: [`P30-USER-GUIDE.md`](./P30-USER-GUIDE.md).
- 2026-12-30: t354u layout voucher giống tab bán hàng (trên ô ghi chú). Hướng dẫn ngắn: [`P30-USER-GUIDE.docx`](./P30-USER-GUIDE.docx).
- 2026-12-30: t355u YC-CHI mua lại in voucher giống YC-THU; Nội dung in câu chi tiền phiếu mua, không in note Flag ON.
- 2026-12-31: PO đổi nhãn phiếu YC thu/chi: «Tổng tiền tạm tính» → «Tổng tiền»; «Tổng đề xuất» → «Tổng thanh toán». Mua vào hiện lại In cam kết / In hóa đơn mua khi còn `INVOICE_ISSUED`.
