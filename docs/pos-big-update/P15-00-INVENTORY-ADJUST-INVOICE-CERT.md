# P15 — Điều chỉnh kho / Xuất hàng + Giấy đảm bảo hóa đơn

> Chốt PO: 2026-12-14 · Ghi SRS trước triển khai điều chỉnh kho; phần giấy đảm bảo đã code cùng ngày.

## 1. Yêu cầu (nguyên văn đã chốt)

### 1.1 Điều chỉnh kho / Xuất (chưa code — SRS)

1. **Danh sách sản phẩm** trên tab Điều chỉnh kho: chỉ các SKU **`is_active = true`** (không mở rộng full scope Tồn kho / `includeMarketGold` trừ khi PO đổi lại).
2. **Xuất kho** (gộp trong cùng tab Điều chỉnh kho, không màn `/inventory/outbound` riêng):
   - Cho phép xuất **số lượng từng phần** trên một SKU (không bắt buộc xuất hết tồn).
   - Chỉ hiển thị / cho chọn SKU có **số lượng tồn > 1** (PO wording 2026-12-14 — nếu ý là `> 0` cần xác nhận trước code).
   - Bắt buộc **loại thao tác** + **lý do**; lịch sử thao tác trong cùng tab.
3. Stub route **Xuất hàng** hiện trỏ về Điều chỉnh kho cho đến khi tab hỗ trợ loại Xuất.

### 1.2 Giấy đảm bảo / hóa đơn bán (đã code 2026-12-14)

1. **Vàng 10k:** nhập kho có thể ghi tuổi **420** hoặc **416**; cột **Hàm lượng** trên giấy đảm bảo luôn in **416** (không đổi dữ liệu lưu, không đổi POS «10k»).
2. **Tiền công trên giấy:** chỉ SKU tuổi class **9999** và **999** (ngưỡng khớp `market_gold_class_from`) mới in dòng «Tiền công», kể cả khi checkbox «hiện công trên hóa đơn» bật lúc nhập kho. Hàm lượng khác: gộp công vào dòng vàng (tổng tiền không đổi).
3. **Tên sản phẩm:** nếu có MSP (`pos_label_pieces.msp` hoặc `pos_inventory_units.shared_product_code`), in **`MSP:Tên`** (dấu `:`).
4. **Thời gian:** cùng ô với giờ, mã hóa đơn sau giờ **cách ~30px** (ví dụ `19:03` + 30px + `HD005413`).

## 2. Business rule (kiểm chứng được)

| ID | Rule |
|----|------|
| INV-CERT-1 | `formatGoldAgeInvoiceDisplay`: 420 và 416 → «416»; POS vẫn `formatGoldAgeSellDisplay` 420→«10k». |
| INV-CERT-2 | `invoiceCertificateAllowsLaborLine(purityRaw)` true iff normalized age ≥ 99.0 sau quy tắc class (không áp silver). |
| INV-CERT-3 | Dòng công: `showLabor = allowsLabor ∧ snapshot invoice_show_labor_line ≠ false`. |
| INV-CERT-4 | MSP: newest piece msp per sku, else unit `shared_product_code`. |
| ADJ-1 | List adjust: `is_active = true` only (future). |
| ADJ-2 | Xuất: partial qty; sku qty filter per ADJ-2 PO (>,1). |

## 3. Module boundary

| Phần | Allowed | Forbidden |
|------|---------|-----------|
| Giấy đảm bảo | `src/modules/invoice/**`, `src/shared/lib/gold-age.ts`, `src/shared/lib/msp-by-sku.ts` | `pos`, `inventory` receive forms |
| Điều chỉnh/Xuất (sau) | `src/modules/inventory/**` (Adjust tab) | POS, purchase mutate |

## 4. Hard-test (giấy đảm bảo)

- Tài khoản: `testquyvang@gmail.com` / `1234567` (`POS-DEV-BUILD.md`).
- **Không** tạo hóa đơn mới — mở Hóa đơn có sẵn → xem preview giấy / In test.
- Kiểm: hàm lượng 10k→416; 999,9 có công khi flag bật; 610/18K không có dòng công; MSP prefix; mã HD trên dòng giờ.

## 5. Lịch sử thay đổi

| Ngày | Nội dung |
|------|----------|
| 2026-12-14 | PO chốt ADJ list + Xuất partial; SRS giấy đảm bảo + triển khai INV-CERT-1..4 |