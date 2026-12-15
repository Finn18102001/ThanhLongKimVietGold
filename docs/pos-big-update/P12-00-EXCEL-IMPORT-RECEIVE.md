# P12 — Excel Import nhập kho Order (Vàng 10K / 24K / 610 + Bạc)

> Chốt format file: 2026-11-30 · Nguồn: SRS Import + file nghiệp vụ «Tuấn anh import.xlsx» + format validate tiếng Việt  
> Contract: [`../SYSTEM_DEVELOPMENT_RULES.md`](../SYSTEM_DEVELOPMENT_RULES.md) §9, §21, §21.2, §30.1, §32.1 · Case nhập kho: [`../INVENTORY-NHAP-KHO-CASES.md`](../INVENTORY-NHAP-KHO-CASES.md) Case B Order  
> Liên quan: [`P8-00-ORDER-LABEL-RECEIVE.md`](./P8-00-ORDER-LABEL-RECEIVE.md), [`P9-00-GOLD-SILVER-RECEIVE-SELL-PRICE.md`](./P9-00-GOLD-SILVER-RECEIVE-SELL-PRICE.md), [`P9-04-GOLD-MANUAL-SELL-NO-LINK.md`](./P9-04-GOLD-MANUAL-SELL-NO-LINK.md), [`P5-01-METAL-CLASS.md`](./P5-01-METAL-CLASS.md)  
> Template Excel: [`templates/TLKV_Format_Import_NhapKho_Vang_Bac.xlsx`](./templates/TLKV_Format_Import_NhapKho_Vang_Bac.xlsx)  
> Trạng thái: **Design approved · code local đang làm** — migration `20261204160000_p12_receive_dual_pay_line_supplier.sql` **chưa apply Production**; dual-pay + NCC dòng + tab Excel trên Receive. Chờ duyệt migrate/deploy.

## 1. Mục tiêu

Excel Import chỉ là **cách nhập dữ liệu hàng loạt** cho nghiệp vụ **Nhập kho Order** hiện có. Sau Confirm phải dùng cùng RPC / ledger / RECEIVED như nhập từng sản phẩm — **không** tạo luồng cộng tồn thứ hai.

Quy trình bắt buộc: Chọn 1 file → Parse → Preview (chưa ghi DB nghiệp vụ) → Sửa Preview → Xác nhận → Import → loading/lỗi rõ.

## 2. Vì sao tách sheet 10K / 24K / 610 / Bạc

File nghiệp vụ thực tế (`Tuấn anh import.xlsx`) không dùng chung một bộ cột:

| Sheet | Cột đặc trưng | Hàm lượng mẫu | Cách giá bán | Danh mục gợi ý | Dòng bảng giá gợi ý |
|-------|---------------|---------------|--------------|----------------|---------------------|
| Nhập vàng 10K | Có **Giá bán** + **Hệ số**; công nhập thường 0 | Mẫu **420** (tính 0,42) — **không** `%` | Theo hệ số *hoặc* giá bán tự nhập theo đợt | `TRANG SỨC 10K` | `TRANG SỨC V10K` · 10K |
| Nhập vàng 24K | **Không** Giá bán, **không** Hệ số; có Công nhập + Công bán | Mẫu **9999** (normalize → 999.9) — **không** `%` | Theo giá link | `TRANG SỨC 24K` | `Trang Sức Vàng Ta` · 99,99 |
| Nhập vàng 610 | **Không** Giá bán; **Hệ số** bắt buộc; Công nhập ≈ Công bán | Mẫu **630** (tính 0,63) — **không** `%` | Theo hệ số | `TRANG SỨC 610` | `Trang Sức Vàng Ta` · 99,99 |
| Nhập bạc | Có **Giá bán sản phẩm**; giá NL có thể công thức | Tự điền nếu cần | Manual all-in | `TRANG SỨC BẠC` | `Bạc BTMC 1L, 2L, 5L, 10L` (optional) |

Mỗi lần import chỉ chọn **một** sheet dữ liệu (cột «Sheet dữ liệu» trên «Thông tin phiếu»).

## 3. Cấu trúc file template

File: `docs/pos-big-update/templates/TLKV_Format_Import_NhapKho_Vang_Bac.xlsx`

| Sheet | Vai trò |
|-------|---------|
| `0_Huong_dan` | Quy tắc dùng file (tiếng Việt) |
| `1_Thong_tin_phieu` | Meta cả lô (tuỳ chọn): lý do mặc định, thanh toán gợi ý, sheet dữ liệu… — **không** dùng làm nguồn NCC bắt buộc (NCC theo dòng SP, PO 2026-12-04) |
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
| R4 | 1 dòng Excel (khác trống) = 1 SKU Order **mới chỉ khi Confirm Import**. Mã SKU **mint theo rule hệ thống** (prefix+6 số / luồng Order hiện có) — **không** lấy / không cho tạo mã SKU theo cột file Import. |
| R5 | SoT trọng lượng kho = «Định lượng vàng (chỉ)» / «Định lượng kim loại (chỉ)» → `weight_chi`. Đá = `stone_weight_*` (không cộng vào weight_chi). |
| R6 | Tiền = integer VNĐ. Excel **đã điền** Giá bán → giữ nguyên. Sheet **10K / 610**, cột trống + chế độ hệ số: preview **fill** `(TL × HL × board_sell/chỉ + công bán) × hệ số` (P9 HESO, `board_sell` dòng bảng giá). User sửa tay ô Giá bán trên preview thì khóa dòng; xóa ô → fill lại. Form nhập tay Order vẫn P9. Không recalc P9 trên server cho số Excel đã có. |
| R7 | Tồn chỉ tăng qua `pos_receive_order_purchase` / `receive_purchase` khi RECEIVED + `apply_stock_change` — không cộng tồn từ Excel. |
| R8 | `Loại vàng` / `Loại bạc` nhãn → `metal_class` bắt buộc (P5-01). |
| R9 | Brand / category / product type / dòng bảng giá: exact match tên hệ thống; brand–category phải đã link. Cột không bắt buộc mà **thiếu / trống** → vẫn cho Import, field để trống (PO 2026-12-04). |
| R10 | **NCC theo từng dòng sản phẩm** (cột Excel / Preview từng SP). Một file có thể nhiều NCC. **Không** bắt buộc NCC từ `1_Thong_tin_phieu`. |
| R11 | Loading khi gọi API; không báo success khi API chưa OK; tránh partial stock/money. |
| R12 | Footer TT (dưới bảng Preview Import và mọi form nhập kho có section thanh toán phiếu nhập): có **Tiền mặt / Chuyển khoản**, cho phép **cả hai** phương thức; trừ đúng loại tiền cửa hàng đang có; **cảnh báo** nếu số trả vượt số tiền quỹ hiện có. |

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
| Tuổi vàng / hàm lượng | User nhập sao gửi vậy → `order_product.gold_age` → `products.gold_age` (RPC phải ghi sau create SKU). HESO → `sell_pricing_hl` từ cùng ô (purityToDecimal). **Không** tự thêm 610. Map in «610»/«417» chỉ ở giấy đảm bảo/tem (`formatGoldAgeInvoiceDisplay`) |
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

## 8. Quyết định PO (2026-11-30) + câu hỏi còn mở

### 8.1 Đã chốt

| # | Quyết định |
|---|------------|
| Q1 | Validate trước khi nhập: có lỗi → **không nhập**, hiện lỗi, **focus dòng lỗi** (nhiều lỗi → focus dòng lỗi **đầu tiên**). |
| Q2 | **1 phiếu nhập / cả file** (`pos_purchase_receipts` một chứng từ, nhiều dòng hàng). |
| Q3 | Import = **fill data đã tính sẵn** từ Excel. POS **không** tự tính lại giá vốn/giá bán theo công thức P9 trên luồng Import. |
| Q4 | Footer Preview **luôn dưới bảng review**: Thanh toán (Đủ / Một phần / Chưa TT) + **phương thức Tiền mặt / Chuyển khoản** (cho phép cả hai) + Lý do + nút xác nhận. **Không** dùng footer làm NCC duy nhất (xem Q9 / R10 / R12). |
| Q5 | «Dòng sản phẩm»: **giữ cột Excel / Preview**, **không** thêm cột DB (ít impact). Chỉ nhãn tham chiếu. |
| Q6 | Có ghi tuổi vàng khi Import (format số: §8.3 + normalize §8.8). |
| Q7 | **Có** set đá (`stone_*`) khi Import. |
| Q8 | Soft-cap **50 dòng / lần**, hard-cap **100** (§8.4). Chỉnh sau hard-test nếu cần. |
| Q9 | **NCC theo dòng SP** (PO 2026-12-04). File demo/`IMP.xlsx` có thể nhiều NCC; không bắt buộc NCC từ `Thong_tin_phieu`. |
| Q10 | **Không** tự in tem / mint MSP sau Import. User tự vào In tem khi đã có SKU. SKU **chỉ tạo khi Confirm Import**; mã SKU theo rule hệ thống — **không** theo file. |
| Q12 | Chống spam / double-submit bằng **UX**: khi bấm «Xác nhận nhận hàng» → **disable nút** ngay; chỉ chạy Import khi **không còn dòng lỗi** (đã qua Q1); Import **cả file** vào **1 phiếu** (Q2); **thành công → clear data** Preview/form. (Server vẫn nên gắn 1 `idempotency_key` / lần Confirm làm lớp phòng thủ — không thay disable nút.) |
| Q13 | Field Excel **không quan trọng mà thiếu** → vẫn Import; để trống field đó (PO 2026-12-04). |
| **Q-A** | Footer TT **cả TM + CK**: **2 ô số tiền** (Tiền mặt / Chuyển khoản); **tổng 2 ô = số đã trả** (PO 2026-12-04). |
| **Q-B** | NCC **lưu trên từng dòng hàng** (line-level). Không bắt buộc gộp / copy lên `supplier_name` phiếu-level (PO 2026-12-04). |
| UI | Màn Nhập hàng **3 tab lớn**: (1) Nhập từ tem draft · (2) Nhập hàng (catalog + Order) · (3) Nhập Excel — tab 3 có **4 tab nhỏ**: Vàng 10K / 24K / 610 / Bạc. Preview = bảng SP + footer TT/lý do (NCC trên dòng). UI bám `--tlkv-*` admin (không áp landing taste-skill). |

### 8.2 Còn mở

| # | Trạng thái | Chi tiết |
|---|------------|----------|
| **Q11** | Chưa chốt (ghi sổ) | Excel Import chỉ Order SKU mới, hay cả cộng tồn catalog có sẵn? |

### 8.3 `products.gold_age` — lưu DB + normalize từ Excel (PO 2026-12-04)

- DB: `numeric(7,3)`, `> 0` và **`<= 1000`**. Ví dụ hợp lệ sau normalize: **999.9, 99.9, 0.42, 42, 610, 610.5**.
- **Normalize trước khi ghi** (Import parser):
  - `9999` → `999.9`
  - `999` → `99.9`
  - `420` → lưu `0.42` (shorthand 10K); HESO/tính qua `purityToDecimal` → **0.42** (PO: `420 ≈ 42% / 0.42` về mặt nghiệp vụ, **không** nhập chữ `%`)
  - `630` → lưu `630`; tính → **0.63**
  - Ô có **`%`** (vd `42%`, `63%`) → **xóa / coi trống** — template mẫu dùng `420` / `630` / `9999`
- Class **`9999` / `999` / `9`** của **vàng thị trường** (`pos_skus.market_purity_class`) vẫn **khác** cột `products.gold_age` — chỉ dùng bảng map trên khi Excel ghi shorthand tuổi vàng trang sức.

### 8.4 Max dòng (gợi ý kỹ thuật)

Mỗi dòng Order AS-IS ≈ 1 RPC nhận + vài follow-up. Soft **50** / hard **100**; sau này chunk 20–30 trong 1 transaction nếu cần nhanh hơn.

### 8.5 Q2 — đã chốt: 1 phiếu / cả file

50 dòng Excel → **1** `pos_purchase_receipts` (nhiều lines). **Thanh toán + lý do** footer áp **một lần** cho cả phiếu. **NCC theo từng dòng** (Q9) — không gộp bắt buộc vào footer.

### 8.8 Chốt bổ sung PO 2026-12-04 (IMP.xlsx / footer TT)

| # | Nội dung |
|---|----------|
| A | File demo 1 sheet trộn type → **sẽ tách** sang đúng sheet 10K / 24K / 610 / Bạc trước khi Import chuẩn. |
| B | SKU **chưa tạo** lúc parse/preview; chỉ tạo khi Confirm Import; mã SKU theo rule hệ thống — **cấm** tạo mã theo file. |
| C | NCC: cho phép **nhiều NCC / file**, gắn **từng sản phẩm** / **lưu trên từng dòng hàng** (Q-B); không dùng `Thong_tin_phieu` làm nguồn NCC bắt buộc; không bắt buộc gộp phiếu-level. |
| D | Section TT **luôn dưới** bảng review Import; **mọi** form nhập kho đang hiện block thanh toán phiếu nhập cần thêm **Tiền mặt / Chuyển khoản**, cho phép **cả 2** với **2 ô số tiền** (Q-A: tổng = đã trả), trừ đúng quỹ, **cảnh báo** nếu vượt số tiền cửa hàng đang có. |
| E | Map HL: `9999`↔`999.9`, `999`↔`99.9`; `420`→`0.42` khi normalize; mẫu template `420`/`630`/`9999` — cấm `%` (§8.3). |
| F | Thiếu field không quan trọng → vẫn Import, để trống. |

### 8.6 Q12 — đã chốt: disable nút + import cả file + clear khi OK

Luồng nút «Xác nhận nhận hàng» (Import):

1. User bấm → **disable** nút (tránh spam).
2. Nếu còn dòng lỗi (Q1) → hiện msg, **focus dòng lỗi đầu**, **không** gọi Import; bật lại nút sau khi xử lý lỗi / user sửa.
3. Hợp lệ → Import **cả file** vào **1 phiếu** (Q2); giữ disable trong lúc loading.
4. **Thành công** → clear Preview + dữ liệu form/file đang chọn; sẵn sàng lần Import mới.
5. **Thất bại API** → hiện lỗi ngay; không báo success; bật lại nút (và ideally không để dữ liệu dở dang — cùng transaction / 1 phiếu).

Idempotency server: khuyến nghị **1 `idempotency_key` / lần Confirm** (khớp 1 phiếu), bổ sung cho disable nút — không thay thế UX đã chốt.

### 8.7 «Dòng sản phẩm» — hiện trạng & impact

Form Order hiện có: tên, brand, category, product type, metal_class, weight, HL, bảng giá, công, giá, prefix, visible — **không** có field «Dòng sản phẩm».

| Cách | Impact | |
|------|--------|--|
| **A. Chỉ Preview, không lưu DB** (đã chọn) | Thấp | Không migration |
| B. Nhét `price_note` | Trung bình thấp | Dễ lẫn ghi chú giá |
| C. Cột DB mới | Cao | Migration + GRANT + form |

## 9. Logic cũ phải giữ

- Case B Order: mint SKU prefix+6 số, brand–category link, RECEIVED → ledger `PURCHASE_RECEIVED`.
- P9 giá vốn vàng; bạc manual; P9.4 manual vàng không link; checkbox hiện công tại nhập kho.
- Không `UPDATE` tồn từ UI/Import.

## 10. Lịch sử

- 2026-11-30: Đánh giá SRS khả thi; draft template; tách 10K/24K/610 theo file Tuấn Anh; chốt format tiếng Việt + lưu P12 + template vào repo.
- 2026-11-30: PO trả lời Q1–Q12 — chốt validate+focus lỗi, fill-only (không recalc P9 trên Import), UI 3 tab + 4 sub-tab Excel, đá có, NCC tay, không auto tem; làm rõ `gold_age` vs class 9999/999/9.
- 2026-11-30: Chốt Q2 = 1 phiếu/cả file; Q12 = disable nút xác nhận, import cả file khi không lỗi, clear data khi success. Còn mở **Q11**.
- 2026-12-04: PO bổ sung sau review `IMP.xlsx`: tách sheet demo; SKU mint khi Confirm (không theo file); NCC theo dòng; footer TT + Tiền mặt/CK (cả 2) + cảnh báo vượt quỹ cho mọi section nhập kho tương tự; normalize HL 9999/999/420; thiếu field không quan trọng → để trống (Q13 / §8.8).
- 2026-12-04: Chốt **Q-A** = 2 ô TM/CK, tổng = số đã trả; **Q-B** = lưu NCC trên từng dòng hàng (không bắt buộc phiếu-level). Còn mở **Q11**. Chưa code TT.
- 2026-12-14: PO: 10K/610 cột Giá bán trống → preview fill HESO P9 (`board_sell`), vẫn sửa tay; Excel đã có số thì không đè. Cập nhật R6.
