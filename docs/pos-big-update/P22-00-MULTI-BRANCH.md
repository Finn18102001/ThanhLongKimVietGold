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
| Q25 | Cộng tồn ở cơ sở cho mã chưa có dòng tồn tại cơ sở đó | **Không tự tạo dòng tồn.** Ngoài mua / bán, chỉ ADMIN / quản trị chỉnh tồn; hàng vào cơ sở phụ bằng nhập hàng ở Cơ sở chính rồi luân chuyển sang |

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
- **MB-24** `apply_stock_change` **không** tự tạo dòng tồn: cộng tồn cho mã chưa có dòng ở cơ sở đang thao tác → lỗi «SKU chưa có sổ tồn kho» (giữ hành vi hiện tại). Dòng tồn ở cơ sở phụ chỉ sinh từ các luồng đã tạo dòng tường minh (mua vào / nhập hàng / tạo mã) và từ luân chuyển (Giai đoạn 3: phiếu nhận tạo dòng ở cơ sở nhận).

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
  - Sau P23 thêm 2 bảng mang `branch_id`: `pos_cash_fund_sessions`, `pos_cash_fund_discrepancies` → **tổng 40 bảng** (đo lại 2026-12-25).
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
| **3 — Lọc 179 hàm còn lại theo module** | Theo nhóm: bán/hóa đơn, mua/nhập, quỹ tiền, quỹ vàng, voucher, NCC/công nợ, ca làm, tem, kiểm kê, gia công, đơn giữ, dashboard/báo cáo. Insert ghi `branch_id`; xem theo id: cùng cơ sở hoặc ADMIN/ADMIN_VIEWER (`assert_doc_readable`); **sửa / xử lý** theo id: chỉ tại cơ sở của chứng từ, ADMIN cũng phải đổi cơ sở đang làm việc (Q16 / MB-16, `assert_doc_branch`) | Không, cùng lý do lô 2. Giữ nguyên tham số RPC `public.pos_*` → Server Action không đổi | Khôi phục theo nhóm |
| **4 — Số chứng từ + mã quỹ** | Hàm `next_doc_no(loại, cơ sở)`: MAIN gọi **đúng sequence cũ, đúng định dạng cũ**; cơ sở phụ dùng bộ đếm riêng + tiền tố `doc_prefix` (`CS2-`). Mã quỹ cơ sở phụ thêm tiền tố (Q9) | Không: số hóa đơn/phiếu của cơ sở chính tiếp tục nối dãy hiện tại | Khôi phục hàm |
| **5 — RLS** | Policy SELECT của bảng theo cơ sở: `tlkv_has_pos_access() and (cross-branch role or branch_id = current_branch_id())`; bảng con (items/payments) lọc qua bảng cha | Không với người dùng MAIN. Theo dõi tốc độ các trang đọc trực tiếp (đã có index `branch_id`) | Khôi phục policy cũ |
| **6 — Chốt khóa (contract)** | Đổi PK `pos_inventory_stock` → `(branch_id, sku_id)`, bỏ PK `(sku_id)` | Không, chỉ làm sau khi lô 1–5 hard-test đạt | Tạo lại PK cũ (khi chưa có dữ liệu cơ sở 2) |

Điều kiện xuyên suốt: chưa tạo cơ sở 2 cho tới Giai đoạn 3. Mỗi migration tự kiểm tra `count(*) where branch_id <> MAIN = 0`, nếu khác thì dừng.

### 9.0 Tiến độ

**Lô 0 — xong (2026-12-25, chỉ đọc)**

- Không có `pg_cron` → không có job nền chạy không email.
- Email người dùng lấy từ `auth.jwt()->>'email'` → script hồi quy giả lập phiên bằng `set_config('request.jwt.claims', …, true)`.
- Script hồi quy: `supabase/tests/p22/regression_stock_branch.sql` (tự rollback, kết thúc `P22_REGRESSION_OK`). Cố ý **không** gọi RPC bán / mua / bán đổi vì sequence chứng từ không rollback → đốt số hóa đơn, phiếu mua thật. Đường đó kiểm bằng hard-test UI.
- Baseline (08:18 25/12): 40 bảng, 0 dòng ngoài MAIN; tồn 2.548 dòng, tổng SL 4.493, 1.091 dòng > 0; ledger kho 12.427; `pos_sales` 5.995, `pos_invoices` 5.993, `pos_buys` 803; sequence `pos_invoice_seq` 6362, `pos_sale_seq` 5663, `pos_buy_seq` 805, `pos_buy_doc_seq` 1014.

**Lô 1 — xong (migration `20261225082655_p22_lot1_stock_branch_key`)**

- Backup: `tlkv_backup_20261110.pos_inventory_stock__p22b` (2.548 dòng) + `_p22b_function_defs` (8 hàm).
- Unique index `pos_inventory_stock_branch_sku_uidx (branch_id, sku_id)`; PK `(sku_id)` giữ tới lô 6.
- Hàm mới `pos_private.require_current_branch_id()`: null → lỗi 42501, không rơi về MAIN. Mọi người có `tlkv_has_pos_access()` đều có cơ sở → không đổi hành vi.
- 8 hàm upsert dòng tồn ghi `branch_id` tường minh + `on conflict (branch_id, sku_id)`: `complete_buy`, `complete_exchange`, `create_buy_intake`, `ensure_market_gold_sku`, `create_accessory_sku`, `create_order_jewelry_sku` (cơ sở người thao tác); `complete_processing_return` (cơ sở của phiếu gia công); `tlkv_sync_pos_sku_from_product` (Website → Cơ sở chính).
  - Ngoài 6 hàm ở §8.2: thêm `create_accessory_sku`, `create_order_jewelry_sku` (dùng `on conflict on constraint pos_inventory_stock_pkey` — sẽ sai cơ sở khi đổi PK ở lô 6).
- Dry-run rollback + chạy lại sau khi áp: T1–T7 đạt. Tồn sau áp = baseline (2.548 / 4.493 / 0 ngoài MAIN). Advisors: không cảnh báo mới.
- Cần hard-test UI (tạo chứng từ thật): Mua vào, Bán đổi, Nhập kho hàng đặt (phụ kiện / trang sức đặt), lưu sản phẩm trên Website.

**Lô 2 — xong (migration `20261225094209_p22_lot2_stock_filter_branch`)**

- Backup: `tlkv_backup_20261110._p22d_function_defs` (24 hàm, bản trước lô 2).
- 33 chỗ trong 24 hàm thêm điều kiện `branch_id` cho mọi câu đọc / khóa / cập nhật `pos_inventory_stock` (6 hàm còn lại đã ghi `branch_id` từ lô 1). Nguồn cơ sở:
  - Cơ sở người thao tác `(select pos_private.require_current_branch_id())`: `apply_stock_change`, `adjust_stock`, `complete_sale`, `complete_exchange`, `void_buy`, `pos_deliver_sale_items`, `employee_sale_confirm_gold`, `pos_employee_fund_adj_confirm`, `create_processing_out`, `create_stock_count`, `compute_gold_unit`, `get_dashboard`, `pos_cashflow_overview`, `pos_cashflow_capital_by_group`, `pos_list_sku_stock`, `pos_list_product_admin`, `pos_list_market_gold_stock`, `pos_employee_gold_list_stock`, `pos_employee_gold_search_skus`, `pos_mint_label_piece`, `pos_ensure_preassigned_label_piece`.
  - Cơ sở của phiếu gia công `v_order.branch_id`: `complete_processing_return`, `void_processing_order`. `create_processing_out` ghi `branch_id` của phiếu = cơ sở người thao tác để xuất / trả / hủy cùng một cơ sở.
  - Cơ sở của đơn bán `s.branch_id`: `refresh_backorder_availability` (chạy cả từ trigger tăng tồn, không phụ thuộc người đăng nhập).
- Hậu kiểm trong migration: không còn câu lệnh nào chạm `pos_inventory_stock` mà thiếu `branch_id`.
- Hồi quy `supabase/tests/p22/regression_stock_filter.sql` (tự rollback, `P22_LOT2_OK`): dry-run và chạy lại sau khi áp đều đạt T1–T7. Giả lập tồn CS2 trong transaction: Cơ sở chính không thấy / không trừ được tồn CS2 và ngược lại; tồn Cơ sở chính không đổi; email lạ bị chặn; trigger Website chạy. `regression_stock_branch.sql` (lô 1) chạy lại đạt.
- Còn mở (xử lý ở lô 3 / Giai đoạn 3 trước khi bật `multi_branch_ready()`):
  - Sổ kho `pos_inventory_transactions` chưa ghi `branch_id` (mặc định MAIN) — lô 3.
  - ~~Cộng tồn cho SKU chưa có dòng ở cơ sở~~ → đã chốt Q25 / MB-24: giữ chặn, không tự tạo.
  - Màn POS / Kho / In tem / Hóa đơn đọc tồn qua embed PostgREST, **chưa** lọc cơ sở cho tới lô 5 (RLS).

**Lô 3a — xong (migration `20261225101037_p22_lot3a_branch_default`): chứng từ mới ghi đúng cơ sở**

- Thay vì sửa từng câu INSERT trong ~180 hàm: mặc định cột `branch_id` của 39 bảng (trừ `pos_staff`) đổi từ MAIN cố định sang `public.pos_branch_default()` = `require_current_branch_id()` (không xác định được cơ sở → 42501, không rơi về MAIN). Hàm nằm ở `public` vì mặc định cột chạy bằng quyền role đang INSERT (voucher được app INSERT trực tiếp); revoke public/anon, grant authenticated + service_role.
- Ngoại lệ: `pos_employee_cash_create_staff_account`, `pos_employee_gold_create_staff_account` ghi `branch_id` = cơ sở **của nhân viên** (không phải cơ sở ADMIN đang làm việc).
- Đã rà: không trigger Website / job nền / edge function nào INSERT vào 39 bảng mà không có người dùng POS (trigger Website chỉ ghi tồn với `main_branch_id()` tường minh; edge `staff-admin` gọi RPC bằng JWT người dùng).
- Nguyên tắc cho các bước sau: thao tác tiếp trên chứng từ (hủy, thu nợ, giao cọc, duyệt yêu cầu…) phải qua `assert_doc_branch` (MB-16) → cơ sở hiện tại = cơ sở chứng từ → bút toán phát sinh tự ghi đúng cơ sở.
- Backup: `tlkv_backup_20261110._p22e_column_defaults` (39), `_p22e_function_defs` (2).
- Hồi quy `supabase/tests/p22/regression_branch_default.sql` (`P22_LOT3A_OK` T1–T7): dry-run + sau áp đạt; hồi quy lô 1, lô 2 chạy lại đạt. Log Postgres sau áp: không lỗi mới; audit log thật phát sinh sau áp đều = MAIN.
- Kiểm kê cho 3b/3c (2026-12-25, đọc Production): **190 hàm** đọc / sửa / xóa bảng theo cơ sở (không tính INSERT, `pos_staff`, `pos_inventory_stock`). Thứ tự làm theo nhóm: (1) bán / hóa đơn / trả / đơn giữ / đặt cọc — 34; (2) mua / nhập NCC / công nợ NCC — 30; (3) quỹ tiền / ca làm — 61; (4) quỹ vàng NV — 14; (5) tem / kiểm kê / gia công / sổ kho — 24; (6) dashboard / báo cáo / chứng từ / audit / điều chỉnh quỹ — 27 (khách hàng giữ không lọc theo MB-17). Mỗi nhóm 1 migration + backup + dry-run + hồi quy.
- Còn lại của lô 3: (3b) RPC danh sách / báo cáo lọc theo cơ sở; (3c) `assert_doc_branch` cho thao tác trên chứng từ theo id; voucher (MB-18) — app đang INSERT / UPDATE `pos_vouchers` trực tiếp, cần chặn client tự gửi `branch_id` (RLS lô 5 hoặc chuyển sang RPC).

**Lô 3b — nhóm 1 bán / hóa đơn / trả hàng / đơn giữ / đặt cọc — xong (migration `20261225103404_p22_lot3b_sale_branch`)**

- Hàm dùng chung (pos_private, revoke public/anon/authenticated):
  - `assert_doc_branch(branch_id)` — thao tác ghi trên chứng từ đã có: chỉ khi `branch_id` = cơ sở hiện tại; cơ sở của chứng từ đã đóng thì Cơ sở chính xử lý (MB-21); null (không tìm thấy chứng từ) bỏ qua để hàm gọi báo «không tìm thấy» như cũ. Lỗi P0001 «Chứng từ thuộc <tên cơ sở>, xử lý tại cơ sở đó.»
  - `assert_doc_readable(branch_id)` — xem theo id: cùng cơ sở hoặc ADMIN / ADMIN_VIEWER (MB-4); lỗi 42501.
- `assert_doc_branch` ngay sau khi nạp chứng từ (17 hàm): đơn giữ `pos_get_held_order` (mở lại để bán tiếp), `pos_save_held_order` (sửa), `pos_cancel_held_order`, `pos_complete_held_sale` (2 overload); đơn bán `pos_cancel_preorder`, `pos_confirm_deposit_agreement`, `pos_issue_deposit_slip`, `pos_prepare_deposit_delivery`, `pos_save_deposit_doc_payload`, `pos_deliver_sale_items`, `pos_fulfill_deposit`, `pos_employee_cash_request_create_from_sale`, `collect_sale_payment` (thu nợ), `employee_sale_confirm_gold`; hóa đơn `void_sale_invoice`, `complete_return`; bán đổi `void_exchange`. Các wrapper public (`pos_void_invoice`, `pos_complete_return`, `pos_collect_sale_payment`, `pos_void_exchange`, `pos_employee_sale_confirm_gold`, `pos_fulfill_preorder`) đi qua các hàm trên.
- Lọc cơ sở hiện tại: `pos_list_held_orders` (cả `pos_boot_sell_shell`), `pos_get_return_invoice` (tìm theo số HĐ / SĐT chỉ trong cơ sở), `pos_employee_sale_list_awaiting_gold`.
- Voucher (MB-18): `validate_and_record_sale_vouchers` chặn voucher khác cơ sở — «Voucher <mã> chỉ dùng tại cơ sở tạo voucher.»
- Không đổi ở lô này: báo cáo / dashboard / danh sách + export chứng từ / sổ quỹ (nhóm 6), khách hàng + hạng (MB-10 / MB-17), yêu cầu quỹ duyệt / từ chối (nhóm 3), trigger và hàm nội bộ (`sync_sale_fulfillment_header`, `upsert_receivable_for_sale`, `cash_ingest_*`, `refresh_backorder_availability`), `pos_mark_overdue_debts` (chạy cho mọi cơ sở, đúng nghĩa). Danh sách voucher trên POS / màn Voucher app đọc trực tiếp bảng → lô 5 (RLS).
- Backup: `tlkv_backup_20261110._p22f_function_defs` (22 hàm). Rollback: execute lại def từ bảng này; drop 2 hàm `assert_doc_*`.
- Hồi quy `supabase/tests/p22/regression_sale_branch.sql` (`P22_LOT3B_OK` T1–T8): giả lập đơn giữ / đơn bán / hóa đơn / voucher CS2 trong transaction — Cơ sở chính không thấy trong danh sách, không xử lý được (12 thao tác), không dùng được voucher CS2; CS2 đóng → Cơ sở chính xử lý được; NV Cơ sở chính không xem được theo id; ADMIN đổi sang CS2 thì thấy + xử lý được, không xử lý được chứng từ Cơ sở chính; email lạ bị chặn. `cash_request` / `confirm_gold` ghi «skip» khi cờ quỹ NV tắt (kiểm tra cờ chạy trước). Dry-run + sau áp đạt; hồi quy lô 1, 2, 3a, UI cơ sở chạy lại đạt. Log Postgres sau áp: không lỗi mới.

**Lô 3c — nhóm 2 mua / nhập NCC / nhà cung cấp — xong (migration `20261226195737_p22_lot3c_buy_branch`, 2026-12-27)**

- Thao tác trên phiếu mua đã có: `assert_doc_branch` sau khi khóa dòng (`collect_buy_payment`, hủy chờ chi, nấu / xác nhận / đính kèm, `pos_set_market_gold_class`).
- Thao tác trên phiếu nhập: `void_purchase_receipt`, `pos_collect_purchase_payment`, `pos_receive_ordered_purchase`.
- Xem theo id: `pos_get_buy`, `pos_get_purchase_receipt` dùng `assert_doc_readable`.
- Danh sách lọc cơ sở hiện tại: `pos_list_buys`, `pos_list_buys_awaiting_fund`, `pos_list_suppliers`.
- NCC theo cơ sở (Q4): `ensure_supplier` chỉ tìm trong cơ sở đang làm việc; unique tên đổi thành `(branch_id, lower(trim(name)))`; số dư công nợ theo tên cũng lọc cơ sở.
- Không đổi: yêu cầu quỹ từ phiếu mua (nhóm 3), danh sách / export chứng từ (nhóm 6), Phiếu 02 dùng chung, khách hàng.
- Backup: `tlkv_backup_20261110._p22g_function_defs`. Hồi quy `supabase/tests/p22/regression_buy_branch.sql` đạt `P22_LOT3C_OK` T1–T5. Cơ sở chính vẫn mở được danh sách mua, chi tiết `BUY-000834`, danh sách NCC. `multi_branch_ready()` vẫn `false`.

**Lô 3d — nhóm 3 quỹ tiền / ca làm / yêu cầu quỹ — xong (migration `20261226200447_p22_lot3d_cash_branch`, 2026-12-27)**

- Chọn tài khoản tiền mặt / ngân hàng, quỹ Admin, quỹ NV đang đăng nhập, phiên quỹ chính: chỉ cơ sở hiện tại. Cơ sở phụ chưa có quỹ Admin thì không tạo `QT-ADMIN` (mã quỹ theo cơ sở ở lô 4).
- Unique quỹ `ADMIN_POOL` và quỹ `MAIN` đổi thành theo `branch_id`. Mã quỹ vẫn unique toàn hệ thống tới lô 4.
- Ghi sổ quỹ: `cash_post` / quỹ NV kiểm tra cơ sở tài khoản; sổ quỹ tiền ghi `branch_id` của tài khoản.
- YC quỹ: xem theo id dùng `assert_doc_readable`; duyệt / từ chối / phát hành từ phiếu mua dùng `assert_doc_branch`. Danh sách YC, phiếu thu/chi, chuyển quỹ, phiên quỹ, lệch tồn, điều chỉnh quỹ, ca làm lọc cơ sở hiện tại.
- Không đổi: dòng tiền / dashboard / danh sách chứng từ (nhóm 6), quỹ vàng NV (nhóm 4), mã chứng từ (lô 4).
- Backup: `tlkv_backup_20261110._p22h_function_defs` (36 hàm), `_p22h_indexes`. Hồi quy `supabase/tests/p22/regression_cash_branch.sql` đạt `P22_LOT3D_OK` T1–T5. Cơ sở chính vẫn mở Quỹ tiền (số dư quỹ chính), phiếu thu/chi (187 dòng), ca làm. `multi_branch_ready()` vẫn `false`.

**Lô 3f — nhóm 5 tem / kiểm kê / gia công / sổ kho — xong (migration `20261226200805` + `20261226200844` + `20261226201010`, 2026-12-27)**

- `apply_stock_change` ghi `branch_id` sổ kho = cơ sở người thao tác.
- Kiểm kê / gia công: duyệt, gửi, từ chối, sửa dòng, hủy, trả dùng `assert_doc_branch`; xem kiểm kê theo id dùng `assert_doc_readable`.
- Danh sách kiểm kê, gia công, draft tem chờ nhập, sổ kho lọc cơ sở hiện tại. Trang `items` của kiểm kê / gia công lọc cùng điều kiện với tổng.
- Kiểm tem: bắt đầu / kết thúc / đánh dấu chỉ tại cơ sở của phiên; phiên đang mở của người dùng lọc cơ sở hiện tại.
- In tem / in draft / đổi mã loại: `assert_doc_branch` trên piece hoặc draft. Tìm MSP và biến động ngày lọc cơ sở hiện tại.
- Không đổi: danh sách chứng từ / dashboard / báo cáo / dòng tiền (nhóm 6); đọc trực tiếp `pos_label_print_log` trên app (lô 5 RLS); Phiếu 02 dùng chung.
- Backup: `tlkv_backup_20261110._p22j_function_defs`. Hồi quy `regression_stock_docs_branch.sql` đạt `P22_LOT3F_OK` T1–T3; `regression_label_audit_branch.sql` đạt `P22_LOT3F3_OK` T1–T3. Cơ sở chính vẫn mở Kho (2.472 mã), In tem, Kiểm kê (281 phiên), Lịch sử biến động (12.578 dòng). `multi_branch_ready()` vẫn `false`.

**Lô 3g — nhóm 6 danh sách chứng từ / dashboard / báo cáo / dòng tiền — xong (migration `20261226201151`, 2026-12-27)**

- Lọc cơ sở đang làm việc: `pos_list_documents`, `pos_export_documents`, `pos_export_transactions`, `get_dashboard` (doanh thu / số HĐ / SL bán), `pos_get_reporting`, `pos_report_staff_sales`, `pos_cashflow_list`, `pos_cashflow_period_summary`, `pos_cash_fund_report`.
- Không đổi: Phiếu 02 dùng chung; «Tất cả cơ sở» + cột Cơ sở Excel (Giai đoạn 4); dashboard đọc trực tiếp `pos_sales` / `pos_invoices` / `pos_buys` / tồn (lô 5 RLS); lọc giao vàng trên Hóa đơn đọc trực tiếp `pos_invoices` (lô 5).
- Backup: `tlkv_backup_20261110._p22k_function_defs`. Hồi quy `regression_reports_branch.sql` đạt `P22_LOT3G_OK` T1–T2. Cơ sở chính vẫn mở Hóa đơn (2973 chứng từ), Dashboard, Báo cáo (614 HĐ / 922 dòng), Dòng tiền (11104 giao dịch). `multi_branch_ready()` vẫn `false`.

**Lô 4 — số chứng từ + mã quỹ cơ sở phụ — xong (migration `20261226201419`, 2026-12-27)**

- `pos_private.next_doc_no(kind, branch)`: Cơ sở chính gọi đúng sequence cũ và đúng định dạng cũ. Cơ sở phụ dùng `pos_branch_doc_counters` + tiền tố `doc_prefix` (`CS2-HD000001`, `CS2-BUY-000001`, `CS2-QT-000001`).
- Phiếu 02 giữ dãy BK toàn hệ thống (`pos_buy_doc_seq`). Sequence khách hàng và MSP tem không đổi.
- Seed quỹ Admin cơ sở phụ: `CS2-QT-ADMIN` / `CS2-QV-ADMIN`. Quỹ tiền cửa hàng `CASH-001` vẫn chỉ Cơ sở chính; seed quỹ CS2 để lúc mở vận hành giai đoạn 3.
- Bảng `pos_branch_doc_counters` không expose Data API: RLS bật, revoke anon/authenticated, grant service_role.
- Backup: `tlkv_backup_20261110._p22l_function_defs`. Hồi quy `regression_doc_numbers.sql` đạt `P22_LOT4_OK` T1–T3, rollback bộ đếm CS2. Sequence Cơ sở chính không đổi: hóa đơn 6533, bán 5826, mua 835. `multi_branch_ready()` vẫn `false`.

**Lô 5 — RLS theo cơ sở — xong (migration `20261226201659` + `20261226202000`, 2026-12-27)**

- Helper `tlkv_branch_visible(branch_id)`: STAFF chỉ cơ sở mình; ADMIN / ADMIN_VIEWER đọc mọi cơ sở. Ghi trực tiếp (tem, voucher) chỉ tại cơ sở đang làm việc.
- Policy SELECT bảng gốc thêm `tlkv_branch_visible(branch_id)`. Bảng con lọc qua cha. Khách hàng / hạng / Phiếu 02 không lọc.
- Lịch sử khách: `pos_get_customer` và `pos_list_customer_activity` không lọc cơ sở; mỗi dòng hiện tên cơ sở.
- Backup policy: `tlkv_backup_20261110._p22m_policies`. Hồi quy `regression_rls_branch.sql` đạt `P22_LOT5_OK` T1–T3. Cơ sở chính: Dashboard tồn 4.743, Hóa đơn 2973 chứng từ, khách KH004340 hiện `HD006532 · Cơ sở chính`. `multi_branch_ready()` vẫn `false`.
- Còn trước khi bật vận hành: màn ADMIN đọc trực tiếp (dashboard follow-up, hóa đơn, dòng tiền) vẫn thấy mọi cơ sở vì vai trò xuyên cơ sở; mặc định «cơ sở đang làm việc» thuộc Giai đoạn 4.

**Lưu ý cho lô 6:** app đọc tồn qua embed PostgREST. Sau đổi PK, embed thành 1-nhiều. RLS tồn hiện cho ADMIN thấy mọi cơ sở, nên trước hard-test Cơ sở 2 phải lọc tồn theo cơ sở đang làm việc (policy hoặc code chọn đúng `branch_id`). `firstEmbed` đã chịu mảng khi chỉ còn 1 dòng nhìn thấy.

### 9.3 Plan phần còn lại (2026-12-27)

Mỗi bước: 1 migration hoặc 1 cụm UI, backup, hồi quy rollback, Cơ sở chính không đổi hành vi. Không bật `multi_branch_ready()` trước khi Giai đoạn 2 và 3 hard-test đạt. Không tạo giao dịch thật trên Cơ sở 2 trong lúc làm.

| Bước | Việc | Xong khi |
|------|------|----------|
| 0 | Đưa source UI nền + migration lô 1–3b từ nhánh `Finn/Task/New-Store` về nhánh hiện tại. Không áp lại DB. | Màn Quản lý cơ sở, bộ chọn cơ sở, cột Cơ sở trên Nhân viên hiện trên app local |
| 1 | Lô 3 nhóm 2: mua / nhập / NCC | **Xong 2026-12-27** |
| 2 | Lô 3 nhóm 3: quỹ tiền, ca làm, yêu cầu quỹ gắn phiếu mua/bán | **Xong 2026-12-27** |
| 3 | Lô 3 nhóm 4: quỹ vàng NV | **Xong 2026-12-27** |
| 4 | Lô 3 nhóm 5: tem, kiểm kê, gia công, sổ kho ghi `branch_id` | **Xong 2026-12-27** |
| 5 | Lô 3 nhóm 6: danh sách chứng từ, dashboard, báo cáo | **Xong 2026-12-27** |
| 6 | Lô 4: số chứng từ + mã quỹ cơ sở phụ | **Xong 2026-12-27** |
| 7 | Lô 5: RLS bảng theo cơ sở | **Xong 2026-12-27** |
| 8 | Code đọc embed tồn chịu mảng, rồi lô 6 đổi PK tồn `(branch_id, sku_id)` | **Xong 2026-12-27** |
| 9 | Giai đoạn 3 còn lại: `BRANCH_MANAGER` đăng nhập được, CRUD NV cơ sở mình, in địa chỉ/hotline theo cơ sở, luân chuyển vàng 2 bước, ngừng cơ sở | **Xong 2026-12-27** — hard-test quyền + luân chuyển đạt; tài khoản test đã tắt lại |
| 10 | Hard-test Giai đoạn 2+3 trên Cơ sở chính, rồi mới bật `multi_branch_ready()` | **Xong 2026-12-27** — flag `true`; ADMIN chọn CS2/CS3 |
| 11 | Giai đoạn 4: «Tất cả cơ sở» + cột Cơ sở trên Excel | **Xong 2026-12-27** |

### 9.2 Giai đoạn 3 — phần giao diện nền (làm trước lô 2–3, 2026-12-25)

PO yêu cầu có ngay bộ chọn cơ sở / gán cơ sở trên UI. Migration `20261225090919_p22_branch_ui_foundation` (backup `tlkv_backup_20261110.pos_staff__p22c`, `pos_branches__p22c`, `_p22c_function_defs`):

- **Khóa vận hành cơ sở phụ** `pos_private.multi_branch_ready()` = `false` (MB-15, §8.3). Khi còn `false`: không chọn cơ sở phụ làm cơ sở đang làm việc, không tạo cơ sở mới, tài khoản cơ sở phụ / `BRANCH_MANAGER` chỉ tạo / lưu ở trạng thái **tắt**. Đổi thành `true` bằng migration riêng sau khi lô 2–3 + hard-test đạt.
- `pos_staff.working_branch_id` + RPC `pos_set_working_branch` (chỉ ADMIN, audit `ADMIN_SWITCH_BRANCH`). `staff_branch_id()` với ADMIN = cơ sở đang làm việc còn hoạt động, ngược lại Cơ sở chính (MB-14).
- `pos_get_branch_context` (khung admin), `pos_list_branches` / `pos_create_branch` / `pos_update_branch` (màn Quản lý cơ sở; sửa tên, địa chỉ, hotline — mã và tiền tố không sửa). Cột mới `pos_branches.address`, `hotline` (MB-22; bắt buộc với cơ sở phụ).
- Nhân viên: `pos_create_staff` thêm `p_branch_id` (null = Cơ sở chính, tương thích app cũ), `pos_list_staff` thêm `p_branch_id`, vai trò `BRANCH_MANAGER` ở tạo / sửa; `pos_move_staff_branch` (MB-13) chặn theo MB-20: ca đang mở, quỹ tiền / vàng NV còn số dư, yêu cầu thu/chi hoặc điều chỉnh quỹ chờ duyệt, phiếu chuyển quỹ chờ xác nhận, đơn giữ, phiên quỹ tiền ACTIVE. Quản trị luôn thuộc Cơ sở chính.
- Edge function `staff-admin` v6: nhận `branchId`, `isActive`; tạo ở trạng thái tắt thì khóa luôn tài khoản Auth.
- UI: bộ chọn cơ sở trên thanh trên cùng (ADMIN đổi được; vai trò khác chỉ hiện tên cơ sở), màn `/branches` «Quản lý cơ sở», màn Nhân viên có cột + bộ lọc Cơ sở, trường Cơ sở, vai trò «Quản lý cơ sở».
- Hồi quy: `supabase/tests/p22/regression_branch_ui.sql` (T1–T7) + `regression_stock_branch.sql` đạt sau khi áp.
- **Chưa làm** (Giai đoạn 3 còn lại): quyền thực tế của `BRANCH_MANAGER` (`tlkv_has_pos_access` chưa nhận vai trò này → chưa đăng nhập được), Quản lý cơ sở CRUD nhân viên cơ sở mình, bộ chọn xem cho `ADMIN_VIEWER`, tài khoản quỹ NV khi chuyển cơ sở (theo lô 4), ngừng cơ sở (MB-21), luân chuyển vàng.

Dữ liệu test (đều **tắt**): `quanlycoso2@gmail.com` (Quản lý cơ sở, CS2), `nhanviencoso2@gmail.com` (NV, CS2), `quanlycoso3@gmail.com` (Quản lý cơ sở, CS3), `nhanviencoso3@gmail.com` (NV, CS3). Invariant của các migration sau: loại trừ `pos_staff`, và nhân viên ngoài MAIN phải đang tắt.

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
- 2026-12-25: Giai đoạn 2 — lô 0 (baseline, script hồi quy, không pg_cron) và lô 1 (unique `(branch_id, sku_id)`, 8 hàm upsert tồn theo cơ sở, `require_current_branch_id()`). Sửa §4 thành 40 bảng. Thêm §9.0.
- 2026-12-25: Giai đoạn 3 phần UI nền (§9.2): cơ sở đang làm việc của ADMIN, màn Quản lý cơ sở, gán / chuyển cơ sở + vai trò Quản lý cơ sở ở màn Nhân viên, khóa vận hành cơ sở phụ `multi_branch_ready() = false`. Gán 4 tài khoản test vào CS2/CS3 (đều tắt).
- 2026-12-25: Giai đoạn 2 — lô 2: 24 hàm đọc / ghi tồn lọc theo cơ sở (§9.0). Đổi tên file migration local cho khớp version trên Production (`20261225090919_p22_branch_ui_foundation`, `20261225094209_p22_lot2_stock_filter_branch`). Chốt Q25 → MB-24 (không tự tạo dòng tồn khi cộng).
- 2026-12-25: Giai đoạn 2 — lô 3a: mặc định `branch_id` 39 bảng = cơ sở người thao tác (`pos_branch_default()`); quỹ NV theo cơ sở nhân viên (§9.0).
- 2026-12-25: Giai đoạn 2 — lô 3b nhóm 1 (bán / hóa đơn / trả / đơn giữ / đặt cọc): `assert_doc_branch` / `assert_doc_readable`, 22 hàm; sửa mô tả lô 3 theo Q16 (ADMIN chỉ xem qua cơ sở, không xử lý) (§9.0).
- 2026-12-27: Đưa source UI nền + migration lô 1–3b từ `Finn/Task/New-Store` về nhánh hiện tại. Lô 3c nhóm 2 (mua / nhập / NCC) applied. Thêm §9.3 plan phần còn lại.
- 2026-12-27: Lô 3d nhóm 3 (quỹ tiền / ca / YC quỹ) applied `20261226200447`. Lô 3e nhóm 4 (quỹ vàng NV) applied `20261226200647`.
- 2026-12-27: Lô 3f nhóm 5 (tem / kiểm kê / gia công / sổ kho) applied `20261226200805` + `20261226200844` + `20261226201010`.
- 2026-12-27: Lô 3g nhóm 6 (danh sách chứng từ / dashboard / báo cáo / dòng tiền) applied `20261226201151`.
- 2026-12-27: Lô 4 số chứng từ + mã quỹ cơ sở phụ applied `20261226201419`.
- 2026-12-27: Lô 5 RLS theo cơ sở applied `20261226201659`; lịch sử khách hiện tên cơ sở `20261226202000`.
- 2026-12-27: Lô 6 PK tồn `(branch_id, sku_id)` applied `20261226202127`. Giai đoạn 3 access/transfer/print/close applied `20261226202510`–`20261226203135`. Giai đoạn 4 applied `20261226203600`. Bật `multi_branch_ready()` `20261226204049`.
- 2026-12-27: BM/ADMIN_VIEWER đọc dòng tiền + xuất Excel applied `20261226205722` (backup `tlkv_backup_20261110._p22_bm_reader_fn`). Hard-test CS2 BM/STAFF đạt; tài khoản test tắt lại. Không ngừng CS2/CS3.

### 9.4 Hard-test còn sót — chưa xóa được (2026-12-27)

Rule 5: không xóa chứng từ / sổ cái đã hoàn tất. Sequence không rollback.

| Hạng mục | Chi tiết | Việc turn sau |
|----------|----------|----------------|
| Phiếu luân chuyển | `LC000001` MAIN→CS2 RECEIVED, note `TEST-P22-XFER MAIN to CS2`; `CS2-LC000001` CS2→MAIN RECEIVED, note `TEST-P22-XFER CS2 back to MAIN` | Void/đảo nếu PO cho phép; không xóa vật lý |
| Sổ kho TRANSFER | 4 bút toán `TRANSFER_OUT`/`TRANSFER_IN` SKU `TLKVTS001876` (MAIN qty đã về 1; tổng tồn MAIN 4743) | Giữ để truy vết |
| Dòng tồn CS2 | 1 dòng SKU test qty 0 tại CS2 (tạo khi nhận luân chuyển) | Xóa dòng qty 0 nếu PO đồng ý; hiện để qty 0 |
| Sequence LC | `pos_branch_transfer_seq` last_value = 1 | Phiếu LC tiếp theo MAIN sẽ là `LC000002` |
| Tài khoản test | 4 tài khoản CS2/CS3 đang **tắt**. Mật khẩu CS2 đã đổi lúc hard-test (`quanlycoso2@` / `nhanviencoso2@`) | Đặt lại mật khẩu nếu PO cần |
| Địa chỉ / hotline CS2 CS3 | vẫn null — in tem CS2 hiện `Đc: Cơ sở 2` | PO nhập trên Quản lý cơ sở |
| Audit bật/tắt / đổi MK | lịch sử thao tác nhân viên test | Giữ |
