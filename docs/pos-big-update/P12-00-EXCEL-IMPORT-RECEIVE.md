# P12 — Excel Import nhập kho Order (Vàng 10K / 24K / 610 + Bạc)

> Chốt format file: 2026-11-30 · Nguồn: SRS Import + file nghiệp vụ «Tuấn anh import.xlsx» + format validate tiếng Việt  
> Contract: [`../SYSTEM_DEVELOPMENT_RULES.md`](../SYSTEM_DEVELOPMENT_RULES.md) §9, §21, §21.2, §30.1, §32.1 · Case nhập kho: [`../INVENTORY-NHAP-KHO-CASES.md`](../INVENTORY-NHAP-KHO-CASES.md) Case B Order  
> Liên quan: [`P8-00-ORDER-LABEL-RECEIVE.md`](./P8-00-ORDER-LABEL-RECEIVE.md), [`P9-00-GOLD-SILVER-RECEIVE-SELL-PRICE.md`](./P9-00-GOLD-SILVER-RECEIVE-SELL-PRICE.md), [`P9-04-GOLD-MANUAL-SELL-NO-LINK.md`](./P9-04-GOLD-MANUAL-SELL-NO-LINK.md), [`P5-01-METAL-CLASS.md`](./P5-01-METAL-CLASS.md)  
> Template Excel: [`templates/TLKV_Format_Import_NhapKho_Vang_Bac.xlsx`](./templates/TLKV_Format_Import_NhapKho_Vang_Bac.xlsx)  
> Trạng thái: **Format + map đã lưu** — chưa code UI/RPC batch Import.

## 1. Mục tiêu

Excel Import chỉ là **cách nhập dữ liệu hàng loạt** cho nghiệp vụ **Nhập kho Order** hiện có. Sau Confirm phải dùng cùng RPC / ledger / RECEIVED như nhập từng sản phẩm — **không** tạo luồng cộng tồn thứ hai.

Quy trình bắt buộc: Chọn 1 file → Parse → Preview (chưa ghi DB nghiệp vụ) → Sửa Preview → Xác nhận → Import → loading/lỗi rõ.

## 2. Vì sao tách sheet 10K / 24K / 610 / Bạc

File nghiệp vụ thực tế (`Tuấn anh import.xlsx`) không dùng chung một bộ cột:

| Sheet | Cột đặc trưng | Hàm lượng mẫu | Cách giá bán | Danh mục gợi ý | Dòng bảng giá gợi ý |
|-------|---------------|---------------|--------------|----------------|---------------------|
| Nhập vàng 10K | Có **Giá bán** + **Hệ số**; công nhập thường 0 | ~42% (0,42) | Theo hệ số *hoặc* giá bán tự nhập theo đợt | `TRANG SỨC 10K` | `TRANG SỨC V10K` · 10K |
| Nhập vàng 24K | **Không** Giá bán, **không** Hệ số; có Công nhập + Công bán | ~99% (map giá trang sức 9999) | Theo giá link | `TRANG SỨC 24K` | `Trang Sức Vàng Ta` · 99,99 |
| Nhập vàng 610 | **Không** Giá bán; **Hệ số** bắt buộc; Công nhập ≈ Công bán | ~63% (0,63) | Theo hệ số | `TRANG SỨC 610` | `Trang Sức Vàng Ta` · 99,99 |
| Nhập bạc | Có **Giá bán sản phẩm**; giá NL có thể công thức | Tự điền nếu cần | Manual all-in | `TRANG SỨC BẠC` | `Bạc BTMC 1L, 2L, 5L, 10L` (optional) |

Mỗi lần import chỉ chọn **một** sheet dữ liệu (cột «Sheet dữ liệu» trên «Thông tin phiếu»).

## 3. Cấu trúc file template

File: `docs/pos-big-update/templates/TLKV_Format_Import_NhapKho_Vang_Bac.xlsx`

| Sheet | Vai trò |
|-------|---------|
| `0_Huong_dan` | Quy tắc dùng file (tiếng Việt) |
| `1_Thong_tin_phieu` | Meta cả lô: mã đầu SKU, NCC, lý do, thanh toán, sheet dữ liệu… |
| `Nhập vàng 10K` | Dòng hàng type 10K + mẫu |
| `Nhập vàng 24K` | Dòng hàng type 24K + mẫu |
| `Nhập vàng 610` | Dòng hàng type 610 + mẫu |
| `Nhập bạc` | Dòng hàng bạc + mẫu |
| `4_Tu_dien_cot` | Từ điển cột + map hệ thống (kỹ thuật) |
| `3_Gia_tri_cho_phep` | Nhãn cho phép + map danh mục / bảng giá |

**UI điền:** tên cột và giá trị = **nhãn tiếng Việt** (Vàng trang sức, Có/Không, Theo hệ số…).  
**Parser:** map nhãn → enum/id nội bộ theo bảng §5 (không bắt user ghi `GOLD_JEWELRY`).

## 4. Business rules (đã chốt từ SRS + format)

| # | Rule |
|---|------|
| R1 | Một file / lần; một sheet kim loại-type / lần. |
| R2 | Sai tên cột (header) → dừng toàn bộ + báo cột sai. Không fuzzy rename. |
| R3 | Preview chưa tạo Product/SKU/phiếu/tồn. Hủy Preview = không còn dữ liệu nghiệp vụ. |
| R4 | 1 dòng Excel (khác TL) = 1 SKU Order mới; `Số lượng` = `received_qty` (thường 1). |
| R5 | SoT trọng lượng kho = «Định lượng vàng (chỉ)» / «Định lượng kim loại (chỉ)» → `weight_chi`. Đá = `stone_weight_*` (không cộng vào weight_chi). |
| R6 | Tiền = integer VNĐ. Giá vốn vàng SoT = P9: `TL × HL × giá NL/chỉ + công nhập` (server tính). |
| R7 | Tồn chỉ tăng qua `pos_receive_order_purchase` / `receive_purchase` khi RECEIVED + `apply_stock_change` — không cộng tồn từ Excel. |
| R8 | `Loại vàng` / `Loại bạc` nhãn → `metal_class` bắt buộc (P5-01). |
| R9 | Brand / category / product type / dòng bảng giá: exact match tên hệ thống; brand–category phải đã link. |
| R10 | Nhà cung cấp bắt buộc (phiếu). |
| R11 | Loading khi gọi API; không báo success khi API chưa OK; tránh partial stock/money. |

## 5. Map nhãn tiếng Việt → hệ thống

| Nhãn Excel | Giá trị nội bộ |
|------------|----------------|
| Vàng tích trữ | `GOLD_INVESTMENT` |
| Vàng trang sức | `GOLD_JEWELRY` |
| Bạc tích trữ | `SILVER_INVESTMENT` |
| Bạc trang sức | `SILVER_JEWELRY` |
| Theo giá link | sell mode LINK + `price_row_id` |
| Theo hệ số | sell mode HESO + `sell_pricing_multiplier` |
| Nhập tay | không `price_row` + `manual_sell_dong` |
| Có / Không | `true` / `false` |
| Chưa thanh toán / Thanh toán một phần / Thanh toán đủ | `UNPAID` / `PARTIAL` / `FULL` |
| Tiền mặt / Chuyển khoản | `CASH` / `TRANSFER` |

## 6. Map cột chính → Order receive

| Excel (tiếng Việt) | Hệ thống |
|--------------------|----------|
| Tên sản phẩm | `order_product.name` |
| Thương hiệu | `brands.name` → `brand_id` |
| Danh mục sản phẩm | `categories.name` → `category_id` |
| Loại sản phẩm | `product_types.name` → `product_type_id` |
| Loại vàng / Loại bạc | `metal_class` |
| Định lượng vàng / kim loại | `weight_chi` |
| Định lượng đá | `stone_weight_chi` (follow-up sale components) |
| Tuổi vàng / hàm lượng | purity UI; HESO → `sell_pricing_hl` |
| Dòng bảng giá (+ brand + độ tinh khiết) | resolve `gold_price_rows` → `price_row_id` |
| Giá NL / chỉ + Công nhập | → `cost_price_dong` (P9) |
| Công bán | `labor_fee_dong` |
| Giá bán (10K) / Giá bán sản phẩm (bạc) | `manual_sell_dong` khi chế độ Nhập tay / bạc |
| Hệ số | `sell_pricing_multiplier` |
| Số lượng | `received_qty` |
| Hiển thị công bán | `invoice_show_labor_line` |
| Hiển thị website | `order_product.visible` |
| Ghi chú giá | `price_note` |
| Mã đầu SKU (phiếu) | `sku_prefix` |
| Nhà cung cấp / Lý do / TT | `supplier_name` / `reason` / pay mode |

RPC đích: `public.pos_receive_order_purchase` + follow-up `pos_set_sku_sale_components*` / `pos_set_sku_sell_pricing` / `pos_set_sku_manual_sell` / `pos_set_sku_invoice_show_labor` (nên gộp transaction khi làm batch).

## 7. Module boundary (khi code)

**Allowed:** `inventory` (receive Import UI + actions), thin route dưới `src/app/(admin)/inventory/**`, template/docs P12.  
**Forbidden (không approval):** tạo cơ chế cộng tồn riêng; sửa `purchase` / Website catalog CRUD; P9 §5 sửa giá bán ngoài CRUD.

## 8. Open questions — SRS chưa clear (chờ chốt trước khi code)

| # | Câu hỏi | Ảnh hưởng |
|---|---------|-----------|
| Q1 | All-or-nothing cả lô khi 1 dòng lỗi nặng, hay commit từng dòng + báo cáo lỗi? | Transaction / UX hủy lô |
| Q2 | Một phiếu nhập cho cả file, hay một phiếu / dòng? | `pos_purchase_receipts` |
| Q3 | Tab 10K: khi vừa có **Giá bán** vừa **Theo hệ số** — ưu tiên giá Excel hay công thức HESO? | SoT giá bán |
| Q4 | NCC trên dòng vs NCC phiếu khác nhau → lấy cái nào / reject? | Validate |
| Q5 | «Dòng sản phẩm» chỉ nhãn Preview hay cần lưu field DB mới? | Schema |
| Q6 | Import có ghi `products.gold_age` không? (Order RPC hiện **không** ghi) | Gap HL trên product |
| Q7 | Có set đá (`stone_*`) ngay trong Import không? (Order UI hiện ít đụng đá) | Follow-up RPC |
| Q8 | Giới hạn số dòng / file (timeout batch)? | Performance |
| Q9 | Alias NCC ngắn (`TKJ`) có dictionary map sang tên đầy đủ không? | Master data |
| Q10 | Sau Import có tự mở in tem / mint MSP không? | P7/P8 scope |
| Q11 | Catalog receive (SKU có sẵn) có nằm trong P12 không, hay chỉ Order mới? | Scope |
| Q12 | Max rows + idempotency key theo lô hay theo dòng? | An toàn partial |

Checklist nghiệm thu SRS gốc (parse/preview/confirm/ledger/RECEIVED/loading…) vẫn giữ — xem SRS người dùng; chỉ các Q trên còn chặn design chi tiết.

## 9. Logic cũ phải giữ

- Case B Order: mint SKU prefix+6 số, brand–category link, RECEIVED → ledger `PURCHASE_RECEIVED`.
- P9 giá vốn vàng; bạc manual; P9.4 manual vàng không link; checkbox hiện công tại nhập kho.
- Không `UPDATE` tồn từ UI/Import.

## 10. Lịch sử

- 2026-11-30: Đánh giá SRS khả thi; draft template; tách 10K/24K/610 theo file Tuấn Anh; chốt format tiếng Việt + lưu P12 + template vào repo.
