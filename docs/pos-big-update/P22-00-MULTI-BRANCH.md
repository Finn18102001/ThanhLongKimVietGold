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

## 2. Business rule

- **MB-1** Mỗi nhân viên thuộc đúng 1 cơ sở (`pos_staff.branch_id`, bắt buộc).
- **MB-2** Dữ liệu nghiệp vụ riêng theo cơ sở mang `branch_id` ở bảng gốc; bảng con kế thừa qua khóa ngoại tới bảng gốc.
- **MB-3** `STAFF` và `BRANCH_MANAGER` chỉ đọc/ghi dữ liệu có `branch_id` = cơ sở của mình. Kiểm tra ở backend (RPC / Server Action), không tin `branch_id` từ client.
- **MB-4** `ADMIN` đọc/ghi mọi cơ sở; `ADMIN_VIEWER` đọc mọi cơ sở, không ghi dữ liệu quản trị (giữ AS-IS).
- **MB-5** `BRANCH_MANAGER` = đọc mọi tab quản lý của cơ sở mình, không ghi dữ liệu quản trị; chỉ CRUD `pos_staff` role `STAFF` cùng `branch_id`. Không tạo/sửa `ADMIN`, `ADMIN_VIEWER`, `BRANCH_MANAGER`.
- **MB-6** Dùng chung: `pos_customers`, `pos_customer_documents`, `pos_customer_tiers`, `pos_customer_tier_history`, Phiếu 02, `pos_skus`, `pos_categories`, `pos_category_skus`, `products` / `brands` / `gold_price_rows` (Website), `pos_app_settings`, `pos_held_order_settings`.
- **MB-7** Tồn kho theo cặp (cơ sở, SKU). Bán / mua / nhập / xuất / kiểm kho chỉ chạm tồn của cơ sở người thao tác.
- **MB-8** Luân chuyển vàng: phiếu luân chuyển + 2 bút toán kho (`TRANSFER_OUT` ở cơ sở gửi khi xuất, `TRANSFER_IN` ở cơ sở nhận khi xác nhận). Trong lúc «Đang vận chuyển» hàng không thuộc tồn bán được của cơ sở nào. Có hủy phiếu khi chưa nhận (hoàn tồn cơ sở gửi). Không mutate tồn trực tiếp (Rule 3).
- **MB-9** Số chứng từ cơ sở chính không đổi. Cơ sở phụ: tiền tố cơ sở + dãy số riêng của cơ sở đó.
- **MB-10** Tổng mua / hạng khách tính gộp mọi cơ sở.

## 3. Module boundary

Phân giai đoạn (mỗi giai đoạn backup + hard-test riêng):

| Giai đoạn | Nội dung | Chạm |
|-----------|----------|------|
| **1 — Nền tảng (expand)** | `pos_branches`, cột `branch_id` mặc định = Cơ sở chính trên bảng gốc, role `BRANCH_MANAGER` trong ràng buộc DB, hàm xác định cơ sở. **Không đổi hành vi.** | migration only |
| 2 — Switch RPC | Đổi khóa tồn kho → (cơ sở, SKU); mã quỹ theo cơ sở; sửa RPC đọc/ghi lọc theo cơ sở; dãy số chứng từ cơ sở phụ; test cô lập | migration, `pos_private.*`, RPC `public.pos_*` |
| 3 — UI & quyền | Session mang cơ sở; role Quản lý cơ sở (nav, ẩn nút sửa, CRUD nhân viên cơ sở); bộ chọn cơ sở cho `ADMIN` / `ADMIN_VIEWER`; màn luân chuyển vàng 2 bước | `shared/auth`, `employee`, module mới `branch-transfer`, nav |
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

## 8. Lịch sử thay đổi

- 2026-12-25: Chốt Q1–Q8; viết sổ; triển khai Giai đoạn 1.
- 2026-12-25: Áp Giai đoạn 1 (4 migration). Sửa xác định cơ sở theo email thay vì `auth_user_id`; thu hồi quyền ghi `authenticated` trên `pos_branches`.
