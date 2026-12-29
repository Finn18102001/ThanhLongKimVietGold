# POS Big Update — Sổ yêu cầu theo giai đoạn

Mỗi giai đoạn có **1 file md riêng** ghi yêu cầu chi tiết đã chốt. Trước khi sửa module nào, đọc file của giai đoạn đã chạm module đó (cột "Module" bên dưới) để logic cũ vẫn chạy đúng.

Contract chung: [`../SYSTEM_DEVELOPMENT_RULES.md`](../SYSTEM_DEVELOPMENT_RULES.md) · Backup: [`00-BACKUP-ROLLBACK.md`](./00-BACKUP-ROLLBACK.md)

| GĐ | File | Phạm vi | Module chính | Trạng thái |
|----|------|---------|--------------|------------|
| 0 | [`00-BACKUP-ROLLBACK.md`](./00-BACKUP-ROLLBACK.md) | Backup code + DB, cách rollback | — | Xong 2026-11-10 |
| 1 | [`01-DB-AUDIT.md`](./01-DB-AUDIT.md) | Rà soát schema, dữ liệu, FK, mapping | — | Rà soát xong, chờ chốt §4 |
| — | [`03-PROGRESS.md`](./03-PROGRESS.md) | Tiến độ % so với plan 7 giai đoạn, theo module / nhánh | — | Cập nhật 2026-11-18 (ghi sổ P9) |
| — | [`02-IMPACT-ASSESSMENT.md`](./02-IMPACT-ASSESSMENT.md) | Impact cây yêu cầu ADMIN (mức Thấp/Vừa/Cao) | — | Xong 2026-11-10 |
| P1 | [`P1-00-OVERVIEW.md`](./P1-00-OVERVIEW.md) (bảng tiến độ %) | Phase 1 ít phụ thuộc: nhập hàng kiêm in tem, tem, sản phẩm, export hàm lượng, note website | `label-print`, `product`, `reporting`, `invoice`, `inventory` | Section 1, 2, 4, 6, 7 xong; Section 3, 5 chờ nhánh `main` |
| — | [`INVOICE-EXCEL-EXPORT.md`](./INVOICE-EXCEL-EXPORT.md) | Excel Hóa đơn: **Giá vốn = vốn/chiếc lúc nhập** (`cost_price_dong`); Tổng trước điều chỉnh = `reference × qty` | `invoice` | Chốt PO 2026-12-14 |
| P4 | [`P4-00-GOLD-STONE.md`](./P4-00-GOLD-STONE.md) | Mua / bán vàng trang sức kèm đá, tiền công, in tem từ hóa đơn mua. Sổ quyết định C1–C11 + nhật ký hard-test | `purchase`, `form02`, `label-print`, `pos`, `invoice` | Xong 4.1–4.5 + hard-test thật (đã hủy chứng từ test) |
| P4 | [`P4-01-BUY-FLOW.md`](./P4-01-BUY-FLOW.md) | Flow mua: vàng + đá, không tiền công. Nhập liệu, validation, công thức, dữ liệu lưu, khoảng trống | `purchase`, `form02`, `label-print` | Audit 2026-11-13. Còn khoảng trống §9, chờ xác nhận §10 |
| P4 | [`P4-02-SELL-FLOW.md`](./P4-02-SELL-FLOW.md) | Flow bán: vàng + đá + tiền công. Công thức, dữ liệu lưu, hiển thị; chiết khấu (mục tiêu) | `pos`, `invoice`, `sale-deposit`, `return` | Audit 2026-11-13. Chiết khấu **chưa triển khai**; còn khoảng trống §10 |
| P4 | [`P4-03-REPORT-EXCEL.md`](./P4-03-REPORT-EXCEL.md) | Đối chiếu file tham chiếu `DS_Hoa_don_…xlsx` với file xuất hiện có; cột đã hỗ trợ / còn thiếu; tác động tương thích | `reporting`, `invoice`, `form02`, `customer` | Audit 2026-11-13. Chưa đổi cột xuất nào; chờ xác nhận §6 |
| P4 | [`P4-04-BIG-CHANGE-BASELINE.md`](./P4-04-BIG-CHANGE-BASELINE.md) | Big Change: quy tắc đã chốt BC-1..BC-28 (đá có số lượng + đơn giá, không chiết khấu), điểm lệch với code, danh sách chứng từ in, câu hỏi, quyết định triển khai (§5), kế hoạch migration (§6). **Thắng** C1–C11 và P4-01..03 khi khác nhau | `purchase`, `form02`, `label-print`, `pos`, `invoice`, `sale-deposit`, `reporting` | Chốt 2026-11-13. QD-1..QD-7 đã trả lời, code đã sửa trên working tree. Migration **đã áp** 2026-11-13 (§6). Hard-test đạt; DH003544 đã hủy, PN000120 đã đảo, BUY-000446 chưa hủy. Lỗi hủy đơn Đặt cọc đã giao không hoàn kho (9 đơn) chờ xử lý (§7). Còn mở: QD-8..QD-13 (file xuất, đơn tạm, tem, trả hàng) |
| P5 | [`P5-00-CATALOG-POS.md`](./P5-00-CATALOG-POS.md) | POS theo Thương hiệu / Danh mục / Loại sản phẩm mới: lọc Loại, Nhập hàng lọc Danh mục theo Thương hiệu + chặn cặp chưa liên kết, màn Danh mục chỉ xem, kiểm kê theo danh mục mới; chuyển Brand VÀNG TRANG SỨC TLKV; đảo phiếu BCHARM | `pos`, `purchase`, `inventory`, `label-print`, `category` | Đã triển khai 2026-11-14 (2 migration đã áp, dữ liệu E đã chạy); code trên working tree, chưa commit |
| P5 | [`P5-01-METAL-CLASS.md`](./P5-01-METAL-CLASS.md) | Loại vàng/bạc (`metal_class` 4 giá trị cố định): bắt buộc tạo SP/nhập Order; filter mọi tab POS; Excel có cột; tem chỉ form. Round 1 không Website `/admin` | `product`, `pos`, `purchase`, `inventory`, `label-print`, `reporting` | Code POS xong 2026-11-30; chờ hard-test |
| P17 | [`P17-00-ACCESSORY-PRODUCT.md`](./P17-00-ACCESSORY-PRODUCT.md) | Sản phẩm phụ (`ACCESSORY`): tạo SP, nhập kho tab riêng, tem kiêm nhập kho; chặn Bán/Mua/Quỹ vàng/tổng trọng lượng | `product`, `inventory`, `label-print`, `pos`, `purchase`, `fund-gold`, `reporting` | Chốt 2026-12-22 · Phase 0 (sổ). Chưa migration |
| P20 | [`P20-00-LABEL-AUDIT-PERSIST-VOUCHER-EXCEL.md`](./P20-00-LABEL-AUDIT-PERSIST-VOUCHER-EXCEL.md) | Lưu phiên quét tem kiểm kê theo account (DB) + nút Kết thúc; Excel voucher: tiền giảm theo dòng, Type 1 gộp, cột «Hình thức giảm» (Hóa đơn + Báo cáo) | `inventory`, `voucher`, `reporting`, `invoice` | Migration applied 2026-12-24; hard-test đạt 2026-12-24 |
| P21 | [`P21-00-GOLD-PROCESSING-OUT-IN.md`](./P21-00-GOLD-PROCESSING-OUT-IN.md) | Xuất đi gia công (phiếu `GC######`, tồn «Đang gia công», POS không bán) + Nhập trả gia công (≤ chỉ xuất, 1 lần/mã, tiền = 0, hao hụt khi đóng) | `inventory`, `pos`, `reporting` | **Luồng 1 bước thay bằng P21b** |
| P21b | [`P21-01-PROCESSING-FACILITY-FLOW.md`](./P21-01-PROCESSING-FACILITY-FLOW.md) | Xuất GC → cơ sở gia công → xưởng soạn SP mới/cũ → gửi cơ sở đích → admin xác nhận nhập | `inventory`, `employee`, `auth`, `branch` | Đang triển khai |
| P22 | [`P22-00-MULTI-BRANCH.md`](./P22-00-MULTI-BRANCH.md) | Đa cơ sở: Cơ sở chính + cơ sở phụ tách tài nguyên (kho, quỹ, hóa đơn, báo cáo…), dùng chung Khách hàng + Phiếu 02 + sản phẩm/bảng giá; role `BRANCH_MANAGER`; chuyển vàng 2 bước | `pos_branches` (mới), toàn bộ module POS theo phase | Applied + hard-test 2026-12-27; `multi_branch_ready()` bật. Còn sót chứng từ test LC + dòng tồn CS2 qty 0 — P22 §9.4. Địa chỉ/hotline CS2/CS3 chờ PO nhập |
| P23 | [`P23-00-CASH-FUND-MAIN-SUB.md`](./P23-00-CASH-FUND-MAIN-SUB.md) | Quỹ tiền chính + 2 quỹ phụ: phiên đăng nhập có kiểm kê + người sở hữu, phiếu lệch tồn cho admin, chuyển tiền chính ↔ phụ, tab Báo cáo, Ca/Lịch sử | `fund-cash` (`main-sub/`), `login`, admin layout; `pos_cash_fund_*` (mới), `pos_cash_ledger`, `pos_employee_cash_*` | Applied 2026-12-25; hard-test chính/phụ/admin pass; còn test thu YC qua quỹ phụ |
| P24 | [`P24-00-GOLD-FUND-MAIN-SUB.md`](./P24-00-GOLD-FUND-MAIN-SUB.md) | Quỹ vàng chính + 2 quỹ phụ: phiên đăng nhập, alert tồn cuối hôm qua, đếm theo nhóm, lệch tồn, chuyển vàng chính ↔ phụ | `fund-gold`, `login`, admin layout; `pos_gold_fund_*` (mới), `pos_employee_gold_accounts` | Code + migration 2026-12-26; chờ PO mở phiên quỹ chính để hard-test đếm / chuyển |
| P6 | [`P6-00-EXPORT-FILTER-MSP.md`](./P6-00-EXPORT-FILTER-MSP.md) | Audit Export / Filter / Nhập kho / MSP / Prefix; quyết định sequence A, mint-limit, U1 | `reporting`, `invoice`, `inventory`, `label-print` | Audit + quyết định U1 2026-11-14 |
| P6 | [`P6-01-UNIT-MSP-U1.md`](./P6-01-UNIT-MSP-U1.md) | U1 quyết định + draft SQL/RPC checklist | `label-print`, `inventory`, `pos`, migration | §0–§7 khóa; chưa chạy prod |
| P6 | [`P6-02-U1-ARCHITECTURE-SPEC.md`](./P6-02-U1-ARCHITECTURE-SPEC.md) | Decision & Implementation Spec Unit–MSP (canonical) | `label-print`, `inventory`, `pos`, migration | Draft chờ duyệt; chưa chạy prod |
| P8 | [`P8-00-ORDER-LABEL-RECEIVE.md`](./P8-00-ORDER-LABEL-RECEIVE.md) | Order: lọc dòng giá bảng hiện tại; giá vốn gợi ý buy×TL (P8); giá bán link / hệ số; tab In tem kiêm nhập kho | `inventory`, `label-print` | Chốt 2026-11-16; UI/link đã có. **Nhập vàng:** công thức giá vốn P9 thắng P8 |
| P9 | [`P9-00-GOLD-SILVER-RECEIVE-SELL-PRICE.md`](./P9-00-GOLD-SILVER-RECEIVE-SELL-PRICE.md) | Công thức nhập vàng; tab Nhập vàng/Nhập bạc × 3 khu vực; công bán tại kho → `labor_fee_dong`; heso dùng `board_sell`; bạc manual; audit chưa thêm `list_price_dong`. **§5 hoãn** | `inventory`, `label-print`, `pos` (prefill công) | Chốt SRS + code 2026-11-20. §5 hoãn |
| P9.4 | [`P9-04-GOLD-MANUAL-SELL-NO-LINK.md`](./P9-04-GOLD-MANUAL-SELL-NO-LINK.md) | Vàng không link: `manual_sell` + công trên POS; checkbox hiện dòng công chọn **lúc nhập kho** (snapshot HĐ) | `inventory`, `label-print`, `pos`, `invoice` | Chốt + code 2026-11-26 |
| P12 | [`P12-00-EXCEL-IMPORT-RECEIVE.md`](./P12-00-EXCEL-IMPORT-RECEIVE.md) | Excel Import + dual-pay TM/CK + NCC dòng. Migration local `20261204160000_…`; Production applied `20261205072615_p12_receive_dual_pay_line_supplier`. Template: [`templates/TLKV_Format_Import_NhapKho_Vang_Bac.xlsx`](./templates/TLKV_Format_Import_NhapKho_Vang_Bac.xlsx) | `inventory` | **Applied Production 2026-12-05** · còn mở **Q11** |
| P13 | [`P13-00-BUY-MARKET-PURITY-SURCHARGE-SILVER-STOCK.md`](./P13-00-BUY-MARKET-PURITY-SURCHARGE-SILVER-STOCK.md) | Mua TT: HL thực tế; Kho bạc gộp; **R3 Khoản thu thêm đã code** (2026-12-02). Còn R1/R2 / §5 | `purchase`, `inventory` | **R3 xong**; R1/R2 chưa · còn mở §5 |
| P14 | [`P14-00-BUY-SELL-EXCHANGE-RECEIVE.md`](./P14-00-BUY-SELL-EXCHANGE-RECEIVE.md) | Tab **Mua đổi** / **Bán đổi** + Modal; 1 mua+1 bán + `exchange_group_id`; YC theo \|NET\| khi Flag ON; Flag OFF vẫn Đổi (settle AS-IS, không YC); 1 RPC atomic; Case F; void cặp | `pos`, `purchase`, `inventory`, `fund-cash`, `invoice`, `label-print` (D3) | **Q9 cập nhật 2026-12-05 — Flag OFF cho phép Đổi** |
| P14 | [`P14-01-IMPLEMENTATION-PLAN.md`](./P14-01-IMPLEMENTATION-PLAN.md) | Plan FE/BE/DB theo phase (0→F); migration `20261204230000_p14_exchange_complete_void.sql` | như P14-00 | **2026-12-04 — Implementation applied** |
| P14 | [`P14-02-TEST-CASES.md`](./P14-02-TEST-CASES.md) | Full test case **500** (chưa hard-test) | — | **READY — chờ PO hard-test** |
| P15 | [`P15-00-INVENTORY-ADJUST-INVOICE-CERT.md`](./P15-00-INVENTORY-ADJUST-INVOICE-CERT.md) | Điều chỉnh kho (active, IN/OUT batch, tồn >0); giấy đảm bảo 416/ công 9999·999 / MSP / mã HD | `inventory`, `invoice` | CERT + ADJ code 2026-12-14 |
| P30 | [`P30-00-PURCHASE-TABS-BUYBACK-VOUCHER.md`](./P30-00-PURCHASE-TABS-BUYBACK-VOUCHER.md) · [`P30-USER-GUIDE.docx`](./P30-USER-GUIDE.docx) | Mua vào 4 tab, card trang sức 999.9/999, kiểm tra HĐ điền phiếu, voucher mua lại trả % tổng gốc | `purchase`, `voucher`, `inventory` | Chốt 2026-12-30 · t354u voucher giống bán hàng · kho GJ còn chờ phiếu card hoàn thành |
| P25 | [`P25-00-OPS-FIXES-2026-12-27.md`](./P25-00-OPS-FIXES-2026-12-27.md) | Điều chỉnh có khách + Excel; nhập Đủ × SL; SP phụ trên giấy ĐB; ẩn Nhập hàng với STAFF; vàng TT 99; MSP trên YC-THU; Excel kiểm kê giá/công; công mua; filter ngày KH; QV hủy YC PENDING; đơn giá Mua đổi / Bán đổi theo Mua vào / Bán hàng | nhiều module | Chốt 2026-12-27 · mục 11 theo ảnh PO |
| P26f | migration `20261228082345_p26f_fund_shift_close_gold_disc_detail.sql` · test `supabase/tests/p26f/` | Giải quyết lệch quỹ vàng bắt buộc chi tiết SKU ± + cách + lý do; «Số nhân viên đếm đúng» chỉnh quỹ vàng + kho. Đóng ca quỹ chính (vàng + tiền) khi Thoát; phiên đóng không kiểm kê = «Chưa kiểm tồn», cảnh báo admin | `fund-gold`, `fund-cash`, `(admin)/_fund-session`, `AdminShell` (slot Thoát) | Applied 2026-12-28 · dry-run rollback pass · backup `tlkv_backup_20261110._routines__p26f_20261228` | <!-- ECO0692_ANHNT - P26 - 28/12/2026 -->
| P27 | migration `20261228072843_p27_rls_initplan_perf.sql` · test `supabase/tests/p27/` | DB chậm/timeout từ 26/12 (RLS P22 lô 5 gọi `tlkv_branch_visible` + `tlkv_*`/`auth.*` theo từng dòng): 78 policy `pos_*` đổi sang `(select …)` initPlan + hàm `tlkv_is_cross_branch()`; không đổi quyền. Bảng Website (25 policy), index trùng `pos_inventory_stock`, FK thiếu index: hoãn | RLS `pos_*` | Applied 2026-12-28 · dry-run 8 tài khoản × 58 bảng khớp 100% · backup `tlkv_backup_20261110._policies__p27_20261228` | <!-- ECO0692_ANHNT - P27 - 28/12/2026 -->
| P10 | [`P10-00-FUND-ACCOUNTS-SRS.md`](./P10-00-FUND-ACCOUNTS-SRS.md) | Khung P10 + thứ tự module + boundary | `fund-cash`, `fund-gold`, `fund-admin`, `pos`, `purchase`, `invoice`, `cashflow` (flag) | Chốt 2026-11-19 · **một phần đè bởi P10-04** |
| P10 | [`P10-01-AS-IS-AND-DECISIONS.md`](./P10-01-AS-IS-AND-DECISIONS.md) | AS-IS + Câu 1–10 + Q1–Q8 + quyền quỹ + phiếu YC + DoD | `settings`, `fund-cash`, `fund-gold`, `pos` | Câu 1 + CTCT **SUPERSDED** bởi P10-04; P10-03 vẫn giữ |
| P10 | [`P10-02-UI-UX-HARDTEST.md`](./P10-02-UI-UX-HARDTEST.md) | UI/UX shell Quỹ tiền·vàng (card YC, CTCT/ca, banner admin, tên TK `… test`) | `fund-cash`, `fund-gold`, `pos`, `purchase`, `cashflow`, `gold-management` | Round UI 2026-11-21; CTCT UI ngừng theo P10-04 |
| P10 | [`P10-04-FUND-MODEL-UPDATE-DECISIONS.md`](./P10-04-FUND-MODEL-UPDATE-DECISIONS.md) | SRS mới: YC→CASH/BANK; bỏ CTCT/cấp tiền QT; QV bán theo custody; giữ CTCV + P10-03; cutover số dư QT | `fund-cash`, `fund-gold`, `pos`, `purchase`, `invoice` | Chốt Q1–Q6 2026-12-04 · triển khai G1–G5 |
| — | [`POS-DEV-BUILD.md`](./POS-DEV-BUILD.md) | Build port POS + tài khoản hard-test mặc định | — | Dùng khi nói "build port cho POS" |
| 2 | `02-MASTER-DATA.md` | Danh mục cây, thương hiệu, loại vàng, hàm lượng, hệ số, tách vàng/bạc, trọng lượng 3 số | `category`, catalog website | Chưa có |
| 3 | `03-PRICING.md` | Giá vàng/bạc, liên kết theo hàm lượng, % giá gốc, ẩn giá web | `pricing`, `pos` (đọc giá), `js/gold-data.js` | Chưa có |
| 4 | `04-PRODUCT.md` | UI danh mục cây, dropdown loại vàng, hàm lượng, số chỉ, số lượng, phân trang, chế độ giá | `product`, `category` | Chưa có |
| 5 | `05-BUY-RECEIVE.md` | Vàng thị trường 2 mã, mua trang sức, nguyên/nấu hỏng, nhập kho, tem kiêm nhập kho | `purchase`, `inventory`, `label-print`, `form02` | Chưa có |
| 6 | `06-SELL.md` | Quét tem / mã, giá theo hàm lượng, công hoặc hệ số, kiểm tồn | `pos`, `invoice`, `sale-deposit` | Chưa có |
| 7 | `07-REPORTING.md` | Excel, tem, dashboard, báo cáo vàng/bạc, bảng giá trước/sau | `reporting`, `dashboard`, `label-print`, `gold-management` | Chưa có |

## Mẫu cho mỗi file giai đoạn

```markdown
# Giai đoạn N — <tên>

> Chốt: YYYY-MM-DD · Người chốt: ...

## 1. Yêu cầu (nguyên văn đã chốt)
## 2. Business rule (đánh số, mỗi rule kiểm chứng được)
## 3. Module boundary — allowed files / forbidden files
## 4. DB impact — bảng, cột, migration, GRANT (§32.1), rollback
## 5. API / RPC contract — trước / sau
## 6. Logic cũ phải giữ nguyên (regression list)
## 7. Hard-test checklist (DevTools)
## 8. Lịch sử thay đổi
```

## Quy tắc khi update sau này

1. Tìm module sẽ sửa trong bảng trên → đọc mọi file giai đoạn liên quan, mục **§6 Logic cũ phải giữ nguyên**.
2. Thay đổi rule đã chốt → cập nhật file giai đoạn đó (mục §8) **trước** khi code.
3. Không sửa module ngoài phạm vi giai đoạn đang làm (Rule 1, Rule 10).
