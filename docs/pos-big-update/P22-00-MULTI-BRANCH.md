# P22 — Đa cơ sở (Cơ sở chính + Cơ sở phụ 2, 3, 4…)

> Chốt: 2026-12-25 · Người chốt: PO (tuananh18101@gmail.com)

## 1. Yêu cầu (nguyên văn đã chốt)

1. Thêm cơ sở phụ (Cơ sở 2, 3…). Tài khoản thuộc cơ sở phụ **không** dùng tài nguyên của cơ sở chính (kho vàng, tiền…). Ngoại trừ **Quản lý khách hàng** và **Quản lý Phiếu 02** dùng chung; mọi quản lý còn lại, hóa đơn, báo cáo, mua vào, bán hàng, Dashboard là riêng từng cơ sở.
2. Role mới **Quản lý cơ sở**: trên Nhân viên 1 bậc, dưới Quản trị. Xem full các tab quản lý của **cơ sở mình** (không xem cơ sở khác, không xem cơ sở chính), không được chỉnh sửa. Việc duy nhất được làm: CRUD nhân viên tại cơ sở đó. Nhân viên do Quản lý cơ sở tạo chỉ xem và dùng dữ liệu của cơ sở đó.
3. Quản lý chỉ xem (`ADMIN_VIEWER`) xem được tất cả cơ sở (chính + phụ).
4. Được luân chuyển vàng giữa cơ sở phụ ↔ cơ sở chính dưới dạng xuất kho.
5. Chức năng, nghiệp vụ không đổi — chỉ đổi quyền sử dụng tài nguyên.

### Trả lời câu hỏi chốt (2026-12-25)

| # | Câu hỏi | Chốt |
|---|---------|------|
| Q1 | Sản phẩm / SKU / bảng giá | **Dùng chung**, chỉ tồn kho tách theo cơ sở |
| Q2 | Luân chuyển vàng | **2 bước**: cơ sở gửi xuất → «Đang vận chuyển» → cơ sở nhận xác nhận mới nhập kho |
| Q3 | Hạng khách / tổng mua | **Gộp tất cả cơ sở** |
| Q4 | Dữ liệu đầu kỳ | Dữ liệu hiện có = Cơ sở chính. Cơ sở phụ **như mới, mọi thứ = 0** (kho, quỹ, mã giảm giá, NCC, công nợ, ca, nhân viên…), trừ Khách hàng + Phiếu 02 |
| Q5 | Số chứng từ | Cơ sở chính **giữ nguyên định dạng hiện tại**. Chỉ cơ sở 2, 3, 4… thêm tiền tố (vd. `CS2-`) |
| Q6 | Danh mục POS (tab trên màn Bán hàng) | **Dùng chung** |
| Q7 | Cài đặt hệ thống (P10, giờ làm, OTP) | **Dùng chung** một cấu hình |
| Q8 | Phiếu 02 | Mọi cơ sở **xem được tất cả** Phiếu 02 |
| Q9 | Mã quỹ tiền / mã tài khoản quỹ NV (đang unique toàn hệ thống) | Cơ sở phụ **thêm tiền tố cơ sở** (vd. `CS2-QV0001`); cơ sở chính giữ nguyên (chốt 2026-12-25) |
| Q10 | Ai tạo cơ sở mới, ở đâu | **ADMIN** tạo ở màn mới **«Quản lý cơ sở»**: nhập tên, mã, tiền tố chứng từ |
| Q11 | Tạo tài khoản Quản lý cơ sở | **ADMIN** tạo ở màn **Nhân viên**: chọn vai trò «Quản lý cơ sở» + chọn cơ sở |
| Q12 | Gán cơ sở cho STAFF | Quản lý cơ sở tạo → **tự thuộc cơ sở của quản lý** (không chọn được). ADMIN tạo → **bắt buộc chọn cơ sở** |
| Q13 | Chuyển nhân viên sang cơ sở khác | **ADMIN được chuyển**. Giao dịch cũ vẫn thuộc cơ sở cũ |
| Q14 | ADMIN tự bán/mua/nhập kho thì tính cho cơ sở nào | ADMIN có **«cơ sở đang làm việc»**, **mặc định Cơ sở chính**; muốn làm ở cơ sở khác thì chọn lại trên thanh trên cùng |
| Q15 | Quản lý cơ sở có làm nghiệp vụ vận hành không | **Có**: làm mọi việc STAFF làm (bán, mua, nhập, thu tiền…) tại cơ sở mình + xem các tab quản lý; không sửa dữ liệu quản trị |
| Q16 | Chứng từ cơ sở A (nợ, cọc chờ giao, đặt trước), khách tới cơ sở B trả tiền / nhận vàng / hủy | **Chỉ xử lý tại cơ sở tạo chứng từ**. Cơ sở B không thao tác được. Trường hợp đặc biệt ADMIN đổi «cơ sở đang làm việc» sang A để xử lý |
| Q17 | Lịch sử giao dịch của khách | **Dùng chung**: mọi cơ sở thấy giao dịch của khách ở mọi cơ sở (có cột Cơ sở). Chỉ xem, thao tác tiếp vẫn theo Q16 |
| Q18 | Phạm vi voucher | **Chỉ dùng tại cơ sở tạo voucher** |
| Q19 | Ai tạo / nhận phiếu luân chuyển | Tạo / hủy: ADMIN hoặc Quản lý cơ sở gửi. Xác nhận nhận: ADMIN hoặc Quản lý cơ sở nhận |
| Q20 | Nhận luân chuyển bị thiếu | Vẫn xác nhận được: món đã quét vào kho cơ sở nhận, **bán được ngay**; món thiếu khóa «Đang kiểm tra lệch» + phiếu lệch. ADMIN thấy badge đỏ + mục Kiểm tra lệch trong **tab Quản lý vàng**, giải quyết 1 trong 3 (giống phiếu lệch quỹ tiền P23): (1) Đã tìm thấy → vào kho cơ sở nhận; (2) Cơ sở gửi chưa gửi đủ, bắt buộc lý do → hoàn kho cơ sở gửi; (3) Lý do khác (thất thoát), bắt buộc lý do → xuất hủy có sổ cái |
| Q21 | Chuyển nhân viên khi còn dở dang | **Chặn**: phải đóng ca, quyết toán quỹ tiền/vàng NV về 0, xử lý hết yêu cầu chờ duyệt và đơn giữ trước khi chuyển |
| Q22 | Ngừng cơ sở phụ | = chuyển **toàn bộ** tài nguyên về Cơ sở chính, không sót; vẫn nhận biết được giao dịch nào do cơ sở nào thực hiện (chi tiết MB-21) |
| Q23 | Địa chỉ / hotline trên chứng từ in | **Mỗi cơ sở riêng** (nhập ở màn Quản lý cơ sở); in theo cơ sở của chứng từ |
| Q24 | ADMIN / ADMIN_VIEWER xem báo cáo, dashboard, hóa đơn, dòng tiền | Mặc định theo cơ sở đang làm việc; có lựa chọn **«Tất cả cơ sở»** xem gộp; Excel có cột Cơ sở |

## 2. Business rule

- **MB-1** Mỗi nhân viên thuộc đúng 1 cơ sở (`pos_staff.branch_id`, bắt buộc).
- **MB-2** Dữ liệu nghiệp vụ riêng theo cơ sở mang `branch_id` ở bảng gốc; bảng con kế thừa qua khóa ngoại tới bảng gốc.
- **MB-3** `STAFF` và `BRANCH_MANAGER` chỉ đọc/ghi dữ liệu có `branch_id` = cơ sở của mình. Kiểm tra ở backend (RPC / Server Action), không tin `branch_id` từ client.
- **MB-4** `ADMIN` đọc/ghi mọi cơ sở; `ADMIN_VIEWER` đọc mọi cơ sở, không ghi dữ liệu quản trị (giữ AS-IS).
- **MB-5** `BRANCH_MANAGER` = quyền vận hành như `STAFF` tại cơ sở mình (Q15) + đọc mọi tab quản lý của cơ sở mình, không ghi dữ liệu quản trị; chỉ CRUD `pos_staff` role `STAFF` cùng `branch_id`; tạo / hủy / nhận phiếu luân chuyển của cơ sở mình (Q19). Không tạo/sửa `ADMIN`, `ADMIN_VIEWER`, `BRANCH_MANAGER`.
- **MB-6** Dùng chung: `pos_customers`, `pos_customer_documents`, `pos_customer_tiers`, `pos_customer_tier_history`, Phiếu 02, `pos_skus`, `pos_categories`, `pos_category_skus`, `products` / `brands` / `gold_price_rows` (Website), `pos_app_settings`, `pos_held_order_settings`.
- **MB-7** Tồn kho theo cặp (cơ sở, SKU). Bán / mua / nhập / xuất / kiểm kho chỉ chạm tồn của cơ sở người thao tác.
- **MB-8** Luân chuyển vàng: phiếu luân chuyển + 2 bút toán kho (`TRANSFER_OUT` ở cơ sở gửi khi xuất, `TRANSFER_IN` ở cơ sở nhận khi xác nhận). Trong lúc «Đang vận chuyển» hàng không thuộc tồn bán được của cơ sở nào. Có hủy phiếu khi chưa nhận (hoàn tồn cơ sở gửi). Không mutate tồn trực tiếp (Rule 3).
- **MB-9** Số chứng từ cơ sở chính không đổi. Cơ sở phụ: tiền tố cơ sở + dãy số riêng của cơ sở đó.
- **MB-10** Tổng mua / hạng khách tính gộp mọi cơ sở.
- **MB-11** Chỉ `ADMIN` tạo / sửa / ngừng hoạt động cơ sở (`pos_branches`) qua RPC `SECURITY DEFINER`. Cơ sở chính không sửa mã, không tắt. `doc_prefix` bắt buộc với cơ sở phụ, duy nhất.
- **MB-12** Cơ sở của một tài khoản được **gán khi tạo / sửa tài khoản** (`pos_staff.branch_id`), không chọn lúc đăng nhập. `create_staff`: ADMIN truyền cơ sở (bắt buộc); `BRANCH_MANAGER` không truyền, backend gán cơ sở của người tạo.
- **MB-13** ADMIN chuyển nhân viên sang cơ sở khác: chỉ đổi `pos_staff.branch_id`, ghi audit. Chứng từ / bút toán cũ giữ `branch_id` cũ.
- **MB-14** «Cơ sở đang làm việc» của ADMIN lưu **ở server** (đề xuất cột `pos_staff.working_branch_id`, null = Cơ sở chính), đổi qua RPC chỉ ADMIN gọi được. `current_branch_id()` với ADMIN = `working_branch_id` hoặc Cơ sở chính. Không nhận `branch_id` từ tham số client → giữ nguyên chữ ký RPC hiện có.
- **MB-15** Màn «Quản lý cơ sở» chỉ cho tạo cơ sở phụ **sau khi Giai đoạn 2 và 3 hard-test đạt**. Trước đó nút tạo bị khóa ở backend.
- **MB-16** Thao tác tiếp trên chứng từ có sẵn (thu nợ, giao cọc, giao đặt trước, hủy hóa đơn / phiếu mua, trả hàng, in lại) chỉ hợp lệ khi `chứng từ.branch_id = current_branch_id()`; sai cơ sở → `ActionResult` lỗi «Chứng từ thuộc <tên cơ sở>, xử lý tại cơ sở đó». Ngoại lệ duy nhất: cơ sở đã ngừng (MB-21).
- **MB-17** Đọc dữ liệu khách hàng (chi tiết, lịch sử giao dịch, tổng mua, hạng) **không lọc cơ sở**; mỗi dòng giao dịch hiện tên cơ sở. Chỉ đọc — không mở được thao tác sai cơ sở (MB-16).
- **MB-18** Voucher mang `branch_id`; POS chỉ nạp / áp voucher cùng cơ sở; backend kiểm tra lại khi hoàn tất bán.
- **MB-19** Nhận luân chuyển: quét từng món (MSP). Món đã quét → `TRANSFER_IN` cơ sở nhận. Món không quét được → trạng thái `DISCREPANCY` (không thuộc tồn bán được của cơ sở nào) + phiếu lệch. Giải quyết chỉ ADMIN, 3 cách ở Q20; mỗi cách là 1 bút toán kho có tham chiếu phiếu lệch; (2)(3) bắt buộc lý do; lưu người + thời điểm giải quyết; không xóa phiếu lệch. Badge đỏ + mục «Kiểm tra lệch» (phân trang, lịch sử lọc ngày) nằm trong module `gold-management`, đọc qua contract của `branch-transfer`.
- **MB-20** Chuyển nhân viên (MB-13) bị chặn ở backend khi còn: ca đang mở, số dư quỹ tiền / quỹ vàng NV ≠ 0, yêu cầu chờ duyệt, đơn giữ, phiên quỹ ACTIVE. Lỗi liệt kê đúng thứ đang dở.
- **MB-21** Ngừng cơ sở phụ (chỉ ADMIN): chặn nếu còn ca mở hoặc phiếu luân chuyển đang đi. Nếu ổn, trong **1 transaction**: (a) tạo phiếu luân chuyển đóng cơ sở cho toàn bộ tồn → chờ Cơ sở chính quét nhận (lệch xử lý như MB-19); (b) chuyển số dư quỹ tiền / quỹ vàng về quỹ chính bằng bút toán có sổ; (c) chuyển mọi nhân viên về Cơ sở chính (bỏ qua chặn MB-20 vì số dư đã chuyển ở b); (d) `pos_branches.is_active = false`. Chứng từ cũ **giữ nguyên `branch_id` cơ sở thực hiện**; Cơ sở chính được thao tác tiếp (thu nợ, giao cọc, hủy…) và bản ghi xử lý lưu `branch_id` = Cơ sở chính + tham chiếu chứng từ gốc, nên luôn phân biệt được ai làm gì.
- **MB-22** `pos_branches` có địa chỉ + hotline (bắt buộc với cơ sở phụ). Mọi mẫu in lấy thông tin theo `branch_id` của chứng từ; Cơ sở chính giữ đúng nội dung đang in (322 Nguyễn Trãi… / 099.568.2568).
- **MB-23** Màn đọc tổng hợp (báo cáo, dashboard, danh sách hóa đơn, dòng tiền) cho ADMIN / ADMIN_VIEWER: mặc định cơ sở đang làm việc, có «Tất cả cơ sở»; Excel thêm cột Cơ sở. STAFF / BRANCH_MANAGER luôn chỉ cơ sở mình.

## 3. Module boundary

Phân giai đoạn (mỗi giai đoạn backup + hard-test riêng):

| Giai đoạn | Nội dung | Chạm |
|-----------|----------|------|
| **1 — Nền tảng (expand)** | `pos_branches`, cột `branch_id` mặc định = Cơ sở chính trên bảng gốc, role `BRANCH_MANAGER` trong ràng buộc DB, hàm xác định cơ sở. **Không đổi hành vi.** | migration only |
| 2 — Switch RPC | Đổi khóa tồn kho → (cơ sở, SKU); mã quỹ theo cơ sở; sửa RPC đọc/ghi lọc theo cơ sở; dãy số chứng từ cơ sở phụ; test cô lập | migration, `pos_private.*`, RPC `public.pos_*` |
| 3 — UI & quyền | Session mang cơ sở; module mới **`branch`** (màn «Quản lý cơ sở», Q10); màn Nhân viên thêm vai trò «Quản lý cơ sở» + chọn cơ sở + chuyển cơ sở (Q11–Q13); role Quản lý cơ sở (nav, ẩn nút sửa, CRUD nhân viên cơ sở); «cơ sở đang làm việc» cho `ADMIN` mặc định Cơ sở chính (Q14) và bộ chọn xem cho `ADMIN_VIEWER`; màn luân chuyển vàng 2 bước | `shared/auth`, `employee`, module mới `branch` + `branch-transfer`, nav |
| 4 — Báo cáo | Báo cáo, dashboard, Excel theo cơ sở; hard-test toàn luồng Cơ sở 2 | `reporting`, `dashboard`, `invoice` |

## 4. DB impact — Giai đoạn 1

Migration `*_p22_multi_branch_foundation.sql`:

- Bảng mới `public.pos_branches (id, code, name, doc_prefix, is_main, is_active, sort_order, created_at, updated_at)`. Seed Cơ sở chính id cố định `00000000-0000-0000-0000-000000000001`, `code = 'MAIN'`, `doc_prefix = null`. Unique một `is_main = true`.
  - GRANT (§32.1): `select` cho `authenticated`; `select, insert, update, delete` cho `service_role`; không `anon`. RLS bật, policy đọc cho `authenticated`. Ghi qua RPC `SECURITY DEFINER` ở giai đoạn sau.
- `pos_staff.role` check thêm `'BRANCH_MANAGER'`.
- Cột `branch_id uuid not null default '00000000-0000-0000-0000-000000000001' references pos_branches(id)` + index trên 38 bảng gốc:
  `pos_staff`, `pos_sales`, `pos_invoices`, `pos_buys`, `pos_purchase_receipts`, `pos_held_orders`, `pos_exchange_groups`, `pos_returns`, `pos_inventory_stock`, `pos_inventory_transactions`, `pos_inventory_units`, `pos_label_pieces`, `pos_label_drafts`, `pos_label_print_log`, `pos_label_draft_print_log`, `pos_stock_counts`, `pos_stock_count_label_audits`, `pos_stock_adjustments`, `pos_processing_orders`, `pos_cash_accounts`, `pos_cash_ledger`, `pos_employee_cash_accounts`, `pos_employee_cash_ledger`, `pos_employee_cash_requests`, `pos_employee_cash_transfers`, `pos_employee_fund_adj_requests`, `pos_employee_gold_accounts`, `pos_employee_gold_ledger`, `pos_employee_gold_stock`, `pos_employee_gold_transfers`, `pos_employee_gold_counts`, `pos_payables`, `pos_receivables`, `pos_suppliers`, `pos_supplier_debt_ledger`, `pos_vouchers`, `pos_work_shifts`, `pos_audit_log`.
  - Default hằng số → PG fast default, không rewrite bảng; dữ liệu cũ = Cơ sở chính.
  - Bảng con kế thừa qua cha (không thêm cột): `*_items`, `*_payments`, `*_charges`, `*_attachments`, `pos_sale_voucher_snapshots`, `pos_price_exceptions`, `pos_stock_count_items`, `pos_stock_count_label_audit_marks`, `pos_processing_*_lines`, `pos_employee_gold_count_lines`, `pos_held_order_items`.
- Hàm `pos_private.main_branch_id()`, `pos_private.staff_branch_id(text email)`, `pos_private.current_branch_id()`, `pos_private.is_cross_branch_role(text)`.
  - Nhận diện theo email (`public.tlkv_current_email()`), giống `tlkv_staff_role()` — **không** dùng `pos_staff.auth_user_id` (2/25 dòng đang null, gồm tài khoản admin chính).
  - Thứ tự: dòng `pos_staff` active theo email → `branch_id`; không có dòng nhưng email thuộc `tlkv_admin_emails()` → Cơ sở chính; còn lại → `null` (caller phải chặn, không fallback).
- Migration áp thực tế (4 file): `20261224172022_p22_multi_branch_foundation`, `20261224172055_p22_branches_tighten_grants` (default privileges của project tự cấp ghi cho `authenticated` → thu hồi, chỉ giữ `select`), `20261224172146_p22_branch_resolve_by_email`, `20261224172217_p22_branch_helpers_search_path`.
- Rà trước khi áp (2026-12-25): không có hàm `RETURN QUERY SELECT *`, không có `INSERT … SELECT *` / `VALUES (r.*)`, không có view trên bảng `pos_*` → thêm cột không phá hàm hiện có.
- Backup: `tlkv_backup_20261110.<bảng>__p22` cho 38 bảng trên (RLS bật, revoke `anon`/`authenticated`).
- Rollback: `alter table … drop column branch_id` (chỉ khi chưa có dữ liệu cơ sở phụ), drop `pos_branches`, khôi phục role check cũ.

## 5. API / RPC contract

Giai đoạn 1: không đổi RPC hiện có. Hàm mới chỉ nằm trong `pos_private` (không expose Data API).

## 6. Logic cũ phải giữ nguyên

- Toàn bộ luồng bán, mua, bán đổi, đặt cọc, nhập/xuất kho, quỹ, P10, voucher, Phiếu 02, báo cáo chạy như cũ trên Cơ sở chính.
- Website (`products`, `brands`, `gold_price_rows`, `news*`) không bị chạm.
- Số chứng từ hiện tại không đổi.

## 7. Hard-test checklist — Giai đoạn 1

- [x] `pos_branches` có đúng 1 dòng `MAIN`, `is_main = true`. GRANT: `authenticated` chỉ `SELECT`, `service_role` CRUD, không `anon`, RLS bật.
- [x] 38 bảng có `branch_id` không null, toàn bộ = Cơ sở chính; số dòng không ít hơn backup.
- [x] `pos_staff` nhận được role `BRANCH_MANAGER` (thử trong transaction rollback).
- [x] `pos_private.current_branch_id()`: admin có dòng staff → MAIN; STAFF active → MAIN; staff inactive → null; email lạ → null; email trong `tlkv_admin_emails()` → MAIN.
- [x] Insert thử trong transaction rollback (`pos_suppliers`): bản ghi mới tự nhận `branch_id` = Cơ sở chính. Cùng một default cho cả 38 bảng; chưa chạy RPC bán/mua đầy đủ (cần phiên đăng nhập + OTP) → kiểm lại qua UI ở lần hard-test kế tiếp.
- [x] Advisors: không cảnh báo mới cho `pos_branches`; 2 cảnh báo `search_path` của helper đã sửa. Bảng backup `__p22` báo "RLS không policy" là chủ ý (giống backup cũ).

## 8. Đánh giá impact — Giai đoạn 2 (đo trên Production 2026-12-25, read-only)

### 8.1 Sức khỏe sau Giai đoạn 1

- 22 đơn bán, 7 phiếu mua, 35 bút toán kho phát sinh sau khi áp Giai đoạn 1 → tất cả `branch_id = MAIN`, không lỗi. 0 nhân viên thiếu `branch_id`.
- Hiện có **40 bảng** mang `branch_id` (sổ §4 ghi 38) → cần đối chiếu 2 bảng thêm sau (nhiều khả năng từ P23, ví dụ `pos_cash_fund_discrepancies`) trước khi làm tiếp.

### 8.2 Điểm vỡ nếu đổi khóa tồn kho

| # | Hạng mục | Số lượng | Rủi ro | Cách giữ hệ thống chạy |
|---|----------|----------|--------|-------------------------|
| R1 | `pos_inventory_stock` PK `(sku_id)` | 1 bảng | Phải thành `(branch_id, sku_id)` | Expand: tạo unique index `(branch_id, sku_id)` trước (hợp lệ vì toàn bộ = MAIN), đổi hàm, sau cùng mới đổi PK |
| R2 | Hàm dùng `ON CONFLICT (sku_id)` | 6: `complete_buy`, `complete_exchange`, `complete_processing_return` (P21), `create_buy_intake`, `ensure_market_gold_sku`, `tlkv_sync_pos_sku_from_product` | Đổi PK trước khi sửa hàm → lỗi ngay ở mua vào, bán đổi, nhập trả gia công, **lưu sản phẩm trên Website** | Sửa 6 hàm sang `ON CONFLICT (branch_id, sku_id)` **trong cùng migration** hoặc trước khi đổi PK |
| R3 | Hàm đọc/ghi `pos_inventory_stock` theo `sku_id` | 30 | Khi cơ sở 2 có dòng tồn, `update … where sku_id = X` trúng nhiều dòng → trừ tồn 2 lần | Thêm `branch_id = pos_private.current_branch_id()` vào mọi điều kiện; **không tạo dữ liệu cơ sở 2** trước khi xong |
| R4 | Hàm chạm bảng theo cơ sở | 179 / 449 hàm | Đọc/ghi lẫn dữ liệu giữa cơ sở | Sửa theo nhóm module, mỗi nhóm dry-run rollback + test hồi quy |
| R5 | Số chứng từ (`nextval`) | 27 hàm, 25 sequence | Cơ sở phụ cần dãy riêng + tiền tố `CS2-` | Cơ sở chính giữ sequence cũ; cơ sở phụ dùng sequence/bộ đếm riêng. Unique toàn cục (`sale_no`, `invoice_no`, `buy_no`, …) vẫn hợp lệ nhờ tiền tố |
| R6 | RLS chưa lọc cơ sở | 15 bảng app đọc trực tiếp (`.from("pos_…")` ở ~20 file, 17 module) | NV cơ sở 2 đọc được dữ liệu cơ sở chính qua Data API | Sửa policy SELECT dùng `current_branch_id()` / `is_cross_branch_role()`. Không có client `service_role` trong code nên RLS là lớp chặn đúng |
| R7 | Unique toàn cục khác | `pos_cash_accounts.code`, `pos_label_pieces.msp/barcode`, mã quỹ NV | Trùng mã khi tạo quỹ cơ sở 2 | Quyết định: thêm tiền tố theo cơ sở hoặc unique `(branch_id, code)`. MSP giữ toàn cục (SKU dùng chung) |
| R8 | Website | Trigger `tlkv_sync_pos_sku_from_product` tạo dòng tồn 0 | Chỉ tạo cho MAIN; cơ sở 2 cần tạo dòng tồn khi phát sinh | Giữ tạo cho MAIN; các RPC nhập/mua cơ sở 2 tự `insert … on conflict (branch_id, sku_id)` |

Không ảnh hưởng: `idempotency_key` (UUID toàn cục), `pos_staff.email` (1 người 1 cơ sở), `pos_employee_gold_stock` PK `(account_id, sku_id)` (tài khoản đã thuộc 1 cơ sở).

### 8.3 Nguyên tắc để hệ thống chạy bình thường trong lúc sửa

1. **Bất biến:** chưa tạo cơ sở 2 và chưa có dòng `branch_id <> MAIN` cho tới khi Giai đoạn 2 + 3 xong. Mỗi migration kiểm tra lại đúng 0 dòng lệch.
2. Khi mọi người dùng đều thuộc MAIN, `current_branch_id()` trả MAIN → mọi điều kiện `branch_id = …` mới cho kết quả **y hệt** hiện tại.
3. Trình tự expand → switch → contract: thêm index/cột trước, đổi hàm sau, bỏ PK cũ cuối cùng.
4. Mỗi lô: backup `tlkv_backup_20261110.<obj>__p22b` → dry-run trong transaction rollback (bán, mua, bán đổi, đặt cọc, nhập/xuất, kiểm kê, gia công, lưu SP trên Website) → áp → hard-test UI.
5. Giữ nguyên chữ ký RPC `public.pos_*` (không đổi tham số) để Server Action không phải sửa trong Giai đoạn 2.

### 8.4 Số liệu bổ sung

- 2 bảng có `branch_id` ngoài danh sách §4: `pos_cash_fund_sessions`, `pos_cash_fund_discrepancies` (P23). Tổng 40 bảng.
- 30 hàm chạm `pos_inventory_stock`: **11 hàm ghi** (`apply_stock_change`, `complete_buy`, `complete_exchange`, `create_buy_intake`, `create_accessory_sku`, `create_order_jewelry_sku`, `ensure_market_gold_sku`, `create_processing_out`, `complete_processing_return`, `void_processing_order`, `tlkv_sync_pos_sku_from_product`) + **19 hàm chỉ đọc**. Bán hàng / điều chỉnh / hủy mua ghi tồn qua `apply_stock_change`.
- Policy RLS hiện tại: `tlkv_has_pos_access()` (chỉ kiểm tra có quyền POS, không xét cơ sở). `pos_label_pieces` policy `ALL` với `qual = true` (mọi user đăng nhập đều ghi được) — ngoài phạm vi P22, ghi nhận để xử lý riêng.

## 9. Kế hoạch Giai đoạn 2 — chia lô

Mỗi lô là 1 migration riêng, có backup + dry-run rollback + hard-test trước khi sang lô sau. Sau mỗi lô, hành vi Cơ sở chính **không đổi** vì mọi người dùng hiện tại đều thuộc MAIN.

| Lô | Làm gì | Hệ thống đang chạy bị ảnh hưởng? | Rollback |
|----|--------|-----------------------------------|----------|
| **0 — Chuẩn bị** | Sửa §4 thành 40 bảng. Viết script hồi quy chạy trong transaction rollback: bán, bán đặt cọc, mua vào, bán đổi, nhập kho, điều chỉnh, kiểm kê, gia công xuất/nhập/hủy, lưu SP Website, CTCV quỹ vàng, quỹ tiền. Chụp số liệu gốc (tổng tồn, số chứng từ cuối). Kiểm tra pg_cron / job chạy không có email người dùng | Không (chỉ đọc) | — |
| **1 — Khóa tồn kho (expand)** | Thêm unique index `(branch_id, sku_id)` trên `pos_inventory_stock`, **giữ PK cũ**. Sửa 6 hàm `ON CONFLICT (sku_id)` → `(branch_id, sku_id)` và ghi `branch_id` tường minh (trigger Website dùng `main_branch_id()`) | Không: toàn bộ dòng = MAIN nên 2 ràng buộc cùng đúng. Khóa bảng vài ms khi tạo index (~1.7k dòng) | Drop index, khôi phục 6 hàm từ backup định nghĩa |
| **2 — Lọc tồn theo cơ sở** | 11 hàm ghi + 19 hàm đọc thêm `branch_id = v_branch` (`v_branch = current_branch_id()`; null → báo lỗi rõ, không tự rơi về MAIN, trừ trigger Website) | Không: `current_branch_id()` trả MAIN cho mọi NV/admin hiện có (đã test GĐ1). Thêm 1 lần gọi hàm/thao tác | Khôi phục hàm từ backup |
| **3 — Lọc 179 hàm còn lại theo module** | Theo nhóm: bán/hóa đơn, mua/nhập, quỹ tiền, quỹ vàng, voucher, NCC/công nợ, ca làm, tem, kiểm kê, gia công, đơn giữ, dashboard/báo cáo. Insert ghi `branch_id`; lấy/sửa theo id kiểm tra đúng cơ sở (ADMIN/ADMIN_VIEWER được qua cơ sở) | Không, cùng lý do lô 2. Giữ nguyên tham số RPC `public.pos_*` → Server Action không đổi | Khôi phục theo nhóm |
| **4 — Số chứng từ + mã quỹ** | Hàm `next_doc_no(loại, cơ sở)`: MAIN gọi **đúng sequence cũ, đúng định dạng cũ**; cơ sở phụ dùng bộ đếm riêng + tiền tố `doc_prefix` (`CS2-`). Mã quỹ cơ sở phụ thêm tiền tố (Q9) | Không: số hóa đơn/phiếu của cơ sở chính tiếp tục nối dãy hiện tại | Khôi phục hàm |
| **5 — RLS** | Policy SELECT của bảng theo cơ sở: `tlkv_has_pos_access() and (cross-branch role or branch_id = current_branch_id())`; bảng con (items/payments) lọc qua bảng cha | Không với người dùng MAIN. Theo dõi tốc độ các trang đọc trực tiếp (đã có index `branch_id`) | Khôi phục policy cũ |
| **6 — Chốt khóa (contract)** | Đổi PK `pos_inventory_stock` → `(branch_id, sku_id)`, bỏ PK `(sku_id)` | Không, chỉ làm sau khi lô 1–5 hard-test đạt | Tạo lại PK cũ (khi chưa có dữ liệu cơ sở 2) |

Điều kiện xuyên suốt: chưa tạo cơ sở 2 cho tới Giai đoạn 3. Mỗi migration tự kiểm tra `count(*) where branch_id <> MAIN = 0`, nếu khác thì dừng.

### 9.1 Ảnh hưởng của Q15–Q24 lên các lô

- **Lô 3**: kiểm tra cơ sở theo MB-16 (thao tác tiếp trên chứng từ) dùng chung 1 hàm `pos_private.assert_doc_branch(branch_id)`, trong đó đã tính ngoại lệ cơ sở ngừng (MB-21). Nhóm khách hàng **không** thêm lọc cơ sở (MB-17), chỉ trả thêm tên cơ sở trên từng giao dịch. Voucher lọc theo MB-18.
- **Lô 5**: RLS các bảng khách hàng giữ nguyên (dùng chung).
- **Giai đoạn 3** thêm: cột địa chỉ / hotline `pos_branches` + mẫu in (MB-22); bảng phiếu lệch luân chuyển + trạng thái `DISCREPANCY` + 3 cách giải quyết (MB-19); chặn chuyển nhân viên (MB-20); RPC ngừng cơ sở (MB-21).
- **Giai đoạn 4**: bộ chọn «Tất cả cơ sở» + cột Cơ sở trong Excel (MB-23).

## 10. Lịch sử thay đổi

- 2026-12-25: Chốt Q1–Q8; viết sổ; triển khai Giai đoạn 1.
- 2026-12-25: Áp Giai đoạn 1 (4 migration). Sửa xác định cơ sở theo email thay vì `auth_user_id`; thu hồi quyền ghi `authenticated` trên `pos_branches`.
- 2026-12-25: Đánh giá impact Giai đoạn 2 (§8): 6 hàm `ON CONFLICT (sku_id)`, 30 hàm chạm tồn kho, 15 bảng RLS chưa lọc cơ sở, 40 bảng có `branch_id`.
- 2026-12-25: Chốt Q9 (tiền tố mã quỹ cơ sở phụ). Thêm §8.4 số liệu bổ sung và §9 kế hoạch Giai đoạn 2 theo 7 lô (0–6).
- 2026-12-25: Chốt Q10–Q14 (tạo cơ sở ở màn Quản lý cơ sở, tạo Quản lý cơ sở ở màn Nhân viên, gán/chuyển cơ sở nhân viên, cơ sở đang làm việc của ADMIN mặc định Cơ sở chính). Thêm MB-11 → MB-15, mở rộng phạm vi Giai đoạn 3.
- 2026-12-25: Rà mọi action xuyên cơ sở. Chốt Q15–Q24 (quyền vận hành Quản lý cơ sở, chứng từ chỉ xử lý tại cơ sở tạo, lịch sử khách dùng chung, voucher theo cơ sở, vai trò + xử lý lệch luân chuyển, chặn chuyển NV còn dở dang, ngừng cơ sở = chuyển hết về Cơ sở chính, địa chỉ in theo cơ sở, xem «Tất cả cơ sở»). Sửa MB-5, thêm MB-16 → MB-23 và §9.1.
