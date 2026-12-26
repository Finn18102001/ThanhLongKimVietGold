# P15 — Điều chỉnh kho / Xuất hàng + Giấy đảm bảo hóa đơn

> Chốt PO: 2026-12-14 · Ghi SRS trước triển khai điều chỉnh kho; phần giấy đảm bảo đã code cùng ngày.

## 1. Yêu cầu (nguyên văn đã chốt)

### 1.1 Điều chỉnh kho / Xuất (chốt PO 2026-12-14 — triển khai)

1. **Danh sách sản phẩm** trên tab Điều chỉnh kho: SKU **`is_active = true`** **hoặc** `is_market_gold` / `is_order_jewelry` (`listStock({ includeMarketGold: true })`). PO 2026-12-16: MG luôn `is_active=false` nên phải include để tìm Vàng thị trường / món mua từ khách.
2. **Hai loại thao tác** trên cùng tab (không màn `/inventory/outbound` riêng):
   - **Nhập điều chỉnh** — tăng tồn (`STOCK_ADJUSTMENT_IN`).
   - **Xuất kho** — giảm tồn (`STOCK_ADJUSTMENT_OUT`), cho phép **số lượng từng phần** (không bắt buộc xuất hết).
3. **Tồn tối thiểu khi Xuất:** SKU có **tồn > 0** (tồn = 1 vẫn xuất được). PO xác nhận 2026-12-14 (không dùng wording «> 1»).
4. **Nhiều SKU một lần:** tick nhiều dòng, số lượng từng SKU, **một lý do chung**, một loại thao tác cho cả lô. Atomic: tất cả thành hoặc không dòng nào ghi.
5. **Tồn về 0:** chỉ ledger + số 0; **không** đổi `is_active`.
6. **Lịch sử** trong tab: mọi `STOCK_ADJUSTMENT_IN` / `STOCK_ADJUSTMENT_OUT` (tăng/giảm/điều chỉnh +/-), không trộn bán/nhập/hủy HĐ.
7. Stub **Xuất hàng** (`/inventory/outbound`) trỏ sang Điều chỉnh kho.

### 1.2 Giấy đảm bảo / hóa đơn bán (đã code 2026-12-14)

1. **Display giấy đảm bảo (PO 2026-12-15):** chỉ UI — không đổi DB / tính giá / kiểm toán.  
   - 10k: `gold_age` **41.6** · **41.7** · **420** → in **417** (POS vẫn 420→«10k»).  
   - 610: **62.5** · **62.2** · **63** · **610** · **620** · **625** · **630** (và 0.622 / 0.625 / 0.63) → in **610**.
2. **Tiền công trên giấy:** chỉ SKU tuổi class **9999** và **999** (ngưỡng khớp `market_gold_class_from`) mới in dòng «Tiền công», kể cả khi checkbox «hiện công trên hóa đơn» bật lúc nhập kho. Hàm lượng khác: gộp công vào dòng vàng (tổng tiền không đổi).
3. **Tên sản phẩm:** nếu có MSP (`pos_label_pieces.msp` hoặc `pos_inventory_units.shared_product_code`), in **`Tên - MSP`** (PO 2026-12-26: MSP đứng sau tên, giữa tên và MSP có dấu `-`). Cột Loại hàng: **chỉ wrap khi ước lượng tràn width cột** (tên ngắn = 1 dòng căn giữa); tên dài tối đa **2 dòng** (lh sát), ưu tiên ngắt trước MSP; không tràn đè hàng STT kế.
4. **Thời gian:** cùng ô với giờ, mã hóa đơn sau giờ **cách ~30px** (ví dụ `19:03` + 30px + `HD005413`).
5. **In hóa đơn trên tab Hóa đơn (PO 2026-12-26):** khi Flag quỹ NV bật, ẩn nút **In hóa đơn** nếu hóa đơn **chưa hoàn thành** và Quỹ tiền **chưa** xác nhận YC-THU. Hóa đơn đã hoàn thành, hoặc đã có ít nhất một YC-THU `CONFIRMED`, vẫn in được (kèm rule đặt cọc cũ). Flag tắt: giữ rule cũ.

## 2. Business rule (kiểm chứng được)

| ID | Rule |
|----|------|
| INV-CERT-1 | `formatGoldAgeInvoiceDisplay`: 41.6 · 41.7 · 420 → «417»; nhóm 62.5–630 → «610»; POS vẫn 420→«10k». |
| INV-CERT-2 | `invoiceCertificateAllowsLaborLine(purityRaw)` true iff normalized age ≥ 99.0 sau quy tắc class (không áp silver). |
| INV-CERT-3 | Dòng công: `showLabor = allowsLabor ∧ snapshot invoice_show_labor_line ≠ false`. |
| INV-CERT-4 | MSP: newest piece msp per sku, else unit `shared_product_code`. |
| INV-CERT-5 | Flag ON: tab Hóa đơn ẩn **In hóa đơn** khi lifecycle ≠ `COMPLETED` và chưa có YC-THU `CONFIRMED`. |
| ADJ-1 | List: `is_active` **hoặc** `is_market_gold` **hoặc** `is_order_jewelry` (PO 2026-12-16). |
| ADJ-2 | Xuất: tồn hiện tại > 0; qty xuất integer ≥ 1 và ≤ tồn; partial OK. |
| ADJ-3 | Loại: `IN` hoặc `OUT` bắt buộc; cùng lô không trộn IN+OUT. |
| ADJ-4 | Lý do trim length > 0, dùng chung cả lô. |
| ADJ-5 | Batch atomic (1 RPC); không đổi `is_active` khi tồn 0. |
| ADJ-6 | Lịch sử tab = ledger type IN/OUT only. |

## 3. Module boundary

| Phần | Allowed | Forbidden |
|------|---------|-----------|
| Giấy đảm bảo | `src/modules/invoice/**`, `src/shared/lib/gold-age.ts`, `src/shared/lib/msp-by-sku.ts` | `pos`, `inventory` receive forms |
| Điều chỉnh/Xuất | `src/modules/inventory/**`, migration `pos_adjust_stock_batch` | POS, purchase mutate |

## 4. Hard-test (giấy đảm bảo)

- Tài khoản: `testquyvang@gmail.com` / `1234567` (`POS-DEV-BUILD.md`).
- **Không** tạo hóa đơn mới — mở Hóa đơn có sẵn → xem preview giấy / In test.
- Kiểm: hàm lượng 10k→416; 999,9 có công khi flag bật; 610/18K không có dòng công; tên - MSP; mã HD trên dòng giờ.
- Flag ON: HĐ chưa hoàn thành và chưa có YC-THU CONFIRMED thì tab Hóa đơn không hiện **In hóa đơn**. HĐ đã hoàn thành vẫn hiện nút.

## 5. Lịch sử thay đổi

| Ngày | Nội dung |
|------|----------|
| 2026-12-14 | PO chốt ADJ: tồn > 0; IN+OUT; history IN/OUT; multi-SKU; không ẩn POS khi 0 |
| 2026-12-16 | PO: Điều chỉnh kho include MG (`includeMarketGold`) — tìm Vàng thị trường / mua từ khách |
| 2026-12-26 | PO: giấy đảm bảo in `Tên MSP` thay `MSP:Tên`; sau đó thêm `-` giữa tên và MSP (`Tên - MSP`) |
| 2026-12-26 | PO: tab Hóa đơn ẩn **In hóa đơn** khi chưa xác nhận quỹ tiền và HĐ chưa hoàn thành |