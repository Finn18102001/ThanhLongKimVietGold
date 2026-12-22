# P17 hard-test — danh sách phiếu nhập để hủy (2026-12-22)

Actor: `tuananh18101@gmail.com` (admin) · NCC: `NCC TEST P17` · Tên SP: `TEST P17 - …`  
DB: production `yrdqnmsvwovwhepmhigv` (dùng chung Website). Tổng **30 phiếu nhập** (PN001051 → PN001080), **20 SKU** `TLKVPP000001` → `TLKVPP000020`, **1 MSP** `TLKVPP-002687` (BC002687, của TLKVPP000011).

Mọi phiếu: `goods_status = RECEIVED`, ledger `PURCHASE_RECEIVED` (before → after đúng), `products.is_active = false`, `pos_skus.receive_metal_kind = ACCESSORY`, `price_row_id = null`, `products.weight/gold_age = null`.

---

## 1. Kho hàng → Nhập sản phẩm phụ → «Tạo mới & nhập» (10)

| # | Phiếu | SKU | Tên | SL | Giá nhập | Giá bán | Tổng | Thanh toán |
|---|-------|-----|-----|----|----------|---------|------|-----------|
| 1 | **PN001051** | TLKVPP000001 | Túi giấy TLKV 01 | 50 | 2.000 | 5.000 | 100.000 | UNPAID (*) |
| 2 | **PN001052** | TLKVPP000002 | Hộp nhẫn đỏ 02 | 30 | 12.000 | 35.000 | 360.000 | PAID TM |
| 3 | **PN001053** | TLKVPP000003 | Túi vải TLKV 03 | 40 | 3.000 | 8.000 | 120.000 | PAID CK |
| 4 | **PN001054** | TLKVPP000004 | Hộp dây chuyền 04 | 20 | 15.000 | 45.000 | 300.000 | UNPAID (ghi nợ) |
| 5 | **PN001055** | TLKVPP000005 | Hộp lắc tay 05 | 25 | 14.000 | 40.000 | 350.000 | PAID TM |
| 6 | **PN001056** | TLKVPP000006 | Túi nhung mini 06 | 100 | 1.500 | 6.000 | 150.000 | PAID CK |
| 7 | **PN001057** | TLKVPP000007 | Thiệp chúc mừng 07 | 200 | 800 | 3.000 | 160.000 | PAID TM |
| 8 | **PN001058** | TLKVPP000008 | Hộp quà cao cấp 08 | 10 | 50.000 | 120.000 | 500.000 | UNPAID (ghi nợ) |
| 9 | **PN001059** | TLKVPP000009 | Khăn lau trang sức 09 | 60 | 5.000 | 15.000 | 300.000 | PAID TM |
| 10 | **PN001060** | TLKVPP000010 | Ru-băng quà tặng 10 | 150 | 500 | 2.000 | 75.000 | PAID CK |

(*) PN001051 chọn «Trả đủ / TM» nhưng ghi UNPAID: tab browser còn bundle cũ gửi sai key `payment_mode` (đã sửa thành `pay_mode`); từ PN001052 đúng.

## 2. Kho hàng → Nhập sản phẩm phụ → «Nhập thêm SP có sẵn» (10)

| # | Phiếu | SKU | SL thêm | Giá nhập | Tổng | Thanh toán | Tồn trước → sau |
|---|-------|-----|---------|----------|------|-----------|-----------------|
| 1 | **PN001061** | TLKVPP000001 | 5 | 1.000 | 5.000 | PAID TM | 50 → 55 |
| 2 | **PN001062** | TLKVPP000002 | 10 | 2.000 | 20.000 | PAID CK | 30 → 40 |
| 3 | **PN001063** | TLKVPP000003 | 15 | 3.000 | 45.000 | PAID TM | 40 → 55 |
| 4 | **PN001064** | TLKVPP000004 | 20 | 4.000 | 80.000 | UNPAID | 20 → 40 |
| 5 | **PN001065** | TLKVPP000005 | 25 | 5.000 | 125.000 | PAID TM | 25 → 50 |
| 6 | **PN001066** | TLKVPP000006 | 30 | 6.000 | 180.000 | PAID CK | 100 → 130 |
| 7 | **PN001067** | TLKVPP000007 | 35 | 7.000 | 245.000 | PAID TM | 200 → 235 |
| 8 | **PN001068** | TLKVPP000008 | 40 | 8.000 | 320.000 | UNPAID | 10 → 50 |
| 9 | **PN001069** | TLKVPP000009 | 45 | 9.000 | 405.000 | PAID TM | 60 → 105 |
| 10 | **PN001070** | TLKVPP000010 | 50 | 10.000 | 500.000 | PAID CK | 150 → 200 |

## 3. In tem → In tem kiêm nhập kho → «Nhập sản phẩm phụ» (10)

| # | Phiếu | SKU | Tên | SL | Giá nhập | Giá bán | Tổng | Thanh toán |
|---|-------|-----|-----|----|----------|---------|------|-----------|
| 1 | **PN001071** | TLKVPP000011 | Tem Hộp nhẫn 11 | 12 | 10.000 | 30.000 | 120.000 | PAID TM |
| 2 | **PN001072** | TLKVPP000012 | Tem Túi giấy 12 | 30 | 4.000 | 15.000 | 120.000 | PAID TM |
| 3 | **PN001073** | TLKVPP000013 | Tem Hộp bông tai 13 | 20 | 9.000 | 28.000 | 180.000 | PAID CK |
| 4 | **PN001074** | TLKVPP000014 | Tem Túi nhung 14 | 50 | 2.500 | 7.000 | 125.000 | PAID TM |
| 5 | **PN001075** | TLKVPP000015 | Tem Hộp quà 15 | 8 | 30.000 | 90.000 | 240.000 | PAID TM |
| 6 | **PN001076** | TLKVPP000016 | Tem Thiệp 16 | 100 | 700 | 2.500 | 70.000 | PAID CK |
| 7 | **PN001077** | TLKVPP000017 | Tem Khăn lau 17 | 40 | 4.500 | 12.000 | 180.000 | PAID TM |
| 8 | **PN001078** | TLKVPP000018 | Tem Hộp dây 18 | 15 | 13.000 | 40.000 | 195.000 | PAID TM |
| 9 | **PN001079** | TLKVPP000019 | Tem Ru-băng 19 | 120 | 400 | 1.500 | 48.000 | PAID CK |
| 10 | **PN001080** | TLKVPP000020 | Tem Túi vải 20 | 60 | 3.500 | 9.000 | 210.000 | PAID TM |

MSP đã tạo khi kiểm tra layout tem: **TLKVPP-002687** (SKU TLKVPP000011). Không bấm «In tem» → không có dòng lịch sử in.

---

## Tóm tắt để hủy

- Phiếu nhập: **PN001051 … PN001080** (30 phiếu, liên tục).
- Hủy phiếu phải đảo tồn qua ledger (không sửa `pos_inventory_stock` trực tiếp); sau hủy tồn 20 SKU về 0.
- Phiếu PAID tạo chi TM/CK theo cột Thanh toán — kiểm tra dòng tiền sau khi hủy.
- SKU/product `TLKVPP000001…020` và MSP `TLKVPP-002687`: giữ hoặc ẩn sau khi PO duyệt (không xóa vật lý nếu đã có ledger).

| Phiếu | Trạng thái hủy |
|-------|----------------|
| PN001051 … PN001080 | ĐÃ HỦY (CANCELLED — tồn 20 SKU = 0, đã đảo công nợ & TM/CK qua `void_purchase_receipt`) |
