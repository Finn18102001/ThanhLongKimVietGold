# P23 — Quỹ tiền chính / quỹ tiền phụ, phiên kiểm kê, lệch tồn, báo cáo quỹ

> Chốt: **2026-12-25** · Contract: [`../SYSTEM_DEVELOPMENT_RULES.md`](../SYSTEM_DEVELOPMENT_RULES.md) · Backup: [`00-BACKUP-ROLLBACK.md`](./00-BACKUP-ROLLBACK.md)
> **Đè một phần** [`P10-04`](./P10-04-FUND-MODEL-UPDATE-DECISIONS.md): Q1 (YC confirm → CASH-001/BANK-001) giữ cho **quỹ chính**; quỹ phụ có sổ riêng; chuyển tiền chính ↔ phụ mở lại (thay CTCT cũ).
> **Giữ nguyên:** P10-03 (in phiếu → QT xác nhận tiền → QV trả vàng), Flag `pos_employee_fund_enabled`. Quỹ vàng NV giữ nguyên ở P23; phiên quỹ vàng chính/phụ chốt riêng tại [`P24`](./P24-00-GOLD-FUND-MAIN-SUB.md).

## 1. Yêu cầu (PO 2026-12-25)

1. 3 tài khoản quỹ tiền: `quytienchinh@gmail.com` (chính), `quytienphu1@gmail.com`, `quytienphu2@gmail.com` (phụ). Mật khẩu: do PO giữ, không ghi trong repo.
2. Quỹ phụ chỉ đăng nhập được khi quỹ chính đang có phiên. Chuyển tiền chính ↔ phụ; bên nhận xác nhận như cũ.
3. Đăng nhập quỹ chính: vào làm việc được, chưa bắt kiểm kê. Bấm xác nhận thu/chi một hóa đơn / YC bất kỳ: đóng modal hóa đơn, rồi hiện alert tồn (tiền mặt, ngân hàng) → bước 1 kiểm kê thực tế → bước 2 chọn người sở hữu phiên; xong thì xác nhận YC tiếp. Mọi thao tác trong phiên ghi theo người sở hữu đến khi đăng xuất.
   - Không khớp: vẫn thao tác bình thường, tạo phiếu lệch gửi admin. Mỗi lần quỹ chính đăng nhập, phiếu chưa giải quyết hiện dòng đỏ trên alert tồn.
   - Admin: badge đỏ + số ở menu Quỹ tiền NV; mở ra mất badge, hiện tab Kiểm tra lệch (bảng phân trang). Giải quyết: (1) Đã đếm đủ tiền (2) Do thu/chi chưa đủ, bắt buộc lý do (3) Lý do khác, bắt buộc lý do. Tab Lịch sử: lọc ngày + nhân viên, phân trang. Giải quyết hết → bảng trống.
4. Quỹ phụ chỉ chi khi đủ số dư; thiếu thì báo đang có bao nhiêu, thiếu bao nhiêu, chờ quỹ chính cấp.
5. Tab Báo cáo trong Quỹ tiền: thu, chi, tiền đang có (TM / NH / tổng), lọc ngày, mặc định hôm nay.
6. Bỏ tab Hàng đợi YC (vẫn xác nhận ở Bán hàng / Mua vào), đổi tên tab thành «Ca/Lịch sử», bỏ ghi chú ledger, ghi rõ người sở hữu phiên + khoảng thời gian, tồn đầu / thu / chi / tồn cuối ca.

## 2. Quyết định (AskQuestion 2026-12-25)

| # | Chốt |
|---|---|
| Q1 tiền nằm đâu | Quỹ chính = `CASH-001` / `BANK-001`. Mỗi quỹ phụ có cặp tài khoản sổ quỹ cửa hàng riêng (`CASH-PHU1`/`BANK-PHU1`, `CASH-PHU2`/`BANK-PHU2`). Tổng cửa hàng = chính + các phụ. Admin quan sát được hết. |
| Q2 THU quỹ phụ | Vào sổ quỹ phụ đó; quỹ phụ chuyển về quỹ chính khi cần. |
| Q3 điều kiện quỹ phụ | Quỹ chính đang có phiên ACTIVE (đã kiểm kê + chọn người sở hữu). Quỹ chính đăng xuất → quỹ phụ bị chặn ở thao tác kế tiếp. Quỹ phụ **không** có alert kiểm kê. |
| Q4 lệch | Vẫn thao tác; tạo phiếu lệch; dòng đỏ mỗi lần đăng nhập quỹ chính tới khi admin giải quyết. |
| Q5 mốc tồn | Số dư quỹ chính tại thời điểm đăng nhập. |
| Q6 người sở hữu | Chọn ở quỹ chính. Quỹ phụ dùng người sở hữu của phiên quỹ chính đang ACTIVE. Lưu cả email tài khoản đăng nhập lẫn người sở hữu. |
| Q7 chuyển tiền | Tách Tiền mặt / Ngân hàng; bên nhận xác nhận thì mới ghi sổ. |
| Q8 QT cũ | QT-000001..6 số dư 0 → ngưng hoạt động, giữ lịch sử. |
| Q9 hàng đợi | Bỏ tab trong trang Quỹ tiền; xác nhận YC ở Bán hàng / Mua vào như hiện có. |

## 3. Business rule

- **MS-1** Ví quỹ = tài khoản `pos_cash_accounts`. Mọi biến động qua `pos_private.cash_post*` (ledger before/after, actor, reference). Không update số dư trực tiếp.
- **MS-2** YC confirm: tài khoản đích = cặp tài khoản của quỹ đang confirm (theo phương thức: CASH → tiền mặt; TRANSFER/CARD → ngân hàng). Admin confirm giữ `cash_account_for_method` (CASH-001/BANK-001).
- **MS-3** YC CHI và chuyển tiền: kiểm tra số dư tài khoản nguồn trong cùng transaction (khóa dòng). Thiếu → lỗi «đang có X đ, cần Y đ, thiếu Z đ».
- **MS-4** Hủy HĐ / phiếu mua: hoàn về **đúng tài khoản đã ghi** payment gốc (tra `pos_cash_ledger` theo `source_row_id`), fallback theo phương thức.
- **MS-5** Chuyển tiền chỉ chính ↔ phụ. Tạo = PENDING (không ghi sổ). Bên nhận xác nhận → OUT nguồn + IN đích, `txn_type = TRANSFER`, cùng `transfer_group_id`. Bên gửi / bên nhận / admin hủy khi PENDING.
- **MS-6** Một phiên ACTIVE / tài khoản quỹ tiền chính. Phiên gắn `auth session id` của **máy mở ca** (máy đầu chọn người sở hữu). Máy khác cùng tài khoản, khi phiên còn ACTIVE, bám phiên đó: không kiểm kê lại, không chọn người sở hữu, phiếu ghi người sở hữu máy đầu. Máy sau mở phiên không đóng máy đầu.
- **MS-7** Thao tác ghi tiền của quỹ chính/phụ đóng dấu `fund_session_id` + `fund_owner_email` (YC, chuyển tiền, ledger).
- **MS-8** Phiếu lệch: chênh = thực đếm − hệ thống, theo từng loại tiền. Giải quyết (2)(3) bắt buộc lý do; lưu người giải quyết + thời điểm. Không xóa phiếu.
- **MS-8b** (PO 2026-12-28) «Đã đếm đủ tiền» bắt buộc chọn 1 trong 2: **Số tiền tồn đúng** (`resolution_basis = SYSTEM`, không ghi sổ) hoặc **Số tiền nhân viên nhập đúng** (`COUNTED`, ghi sổ điều chỉnh theo chênh từng loại tiền vào cặp sổ của quỹ trên phiếu: chênh > 0 → `OTHER_INCOME` IN, chênh < 0 → `OTHER_EXPENSE` OUT; `reference_type = cash_fund_discrepancy`, `reference_code` = mã LT). Điều chỉnh theo **chênh lúc kiểm kê**, không ép số dư hiện tại bằng số đếm. Chi thiếu số dư → báo đang có / cần / thiếu, không ghi.
- **MS-10** (PO 2026-12-28, P26f) Quỹ tiền chính đăng xuất → bước đóng ca: kiểm kê tiền mặt + ngân hàng, so số dư lúc đóng → `close_reason = shift_close`, `close_check = CHECKED`; lệch → phiếu lệch `phase = CLOSING`. Đóng phiên không qua kiểm kê (tắt tab/mất phiên, đăng nhập lại, hết giờ, hết 24h) → `close_check = UNCHECKED`, cảnh báo admin. 15 phút trước hết giờ / hết 24h hiện bước đóng ca; trình duyệt hỏi xác nhận khi tắt tab lúc phiên đang mở. Quỹ phụ không kiểm kê, đóng theo quỹ chính.
- **MS-9** Báo cáo / ca: thu, chi trong báo cáo **không tính TRANSFER**; ca tính đủ mọi biến động để tồn đầu + thu − chi = tồn cuối (TRANSFER tách dòng riêng).
- **MS-11** (PO 2026-12-29) Quỹ tiền chính đăng nhập vào shell được khi chưa kiểm kê. Bấm xác nhận thu/chi YC: đóng modal hóa đơn, rồi hiện alert kiểm tồn + chọn người sở hữu; xong thì xác nhận YC tiếp.
- **MS-12** (PO 2026-12-31) Máy mở ca: JWT `session_id` trùng `auth_session_id` của phiên. Chỉ máy này thấy **Đóng ca** và được gọi đóng ca. Máy phụ chỉ **Thoát**; thoát máy phụ không đóng phiên máy đầu.
- **MS-13** (PO 2026-12-31) Máy mở ca đăng xuất hoặc đóng ca: đóng phiên quỹ, rồi hủy phiên Auth của các máy còn lại cùng tài khoản. Các máy đó bị đưa về đăng nhập.
- **MS-14** (PO 2026-12-31) Hai máy cùng xác nhận / hủy một YC: máy sau nhận lỗi nêu mã YC, email người đã thao tác, việc đã làm, và yêu cầu tải lại trang. Ghi `pos_audit_log`.

## 4. DB impact

- Bảng mới (RPC-only, RLS bật, revoke `anon`/`authenticated`, grant `service_role`): `pos_cash_fund_sessions`, `pos_cash_fund_discrepancies`.
- Cột mới (nullable, expand-only): `pos_employee_cash_accounts.fund_role / store_cash_account_id / store_bank_account_id`; `pos_sale_payments.cash_account_id`, `pos_buy_payments.cash_account_id`; `pos_cash_ledger.fund_session_id / fund_owner_email`; `pos_employee_cash_requests.fund_session_id / fund_owner_email / store_cash_account_id`; `pos_employee_cash_transfers.*_owner_email / *_session_id / idempotency_key`.
- Dữ liệu: 4 tài khoản sổ quỹ phụ (số dư 0); 3 user + `pos_staff` + QT; ngưng QT-000001..6.
- Function thay: `cash_post`, `cash_post_allow_negative`, `cash_ingest_sale_payment`, `cash_ingest_buy_payment`, `void_sale_invoice` (1 dòng), `void_buy` (1 dòng), `pos_employee_cash_request_confirm`, `pos_employee_cash_request_reject`, `pos_employee_cash_transfer_*`.
- Backup: `tlkv_backup_20261110.<bảng>__p23` (8 bảng) + `_routines__p23` (22 function + `pos_cashflow_overview`, `pos_cashflow_period_summary`).
- Quản lý dòng tiền (PO chốt 2026-12-25: gộp quỹ phụ): `pos_cashflow_overview` / `pos_cashflow_period_summary` trả `cash` / `bank` = tổng theo loại tiền (CASH-001 + CASH-PHU*, BANK-001 + BANK-PHU*), thêm `accounts` = từng sổ. Nạp / Rút / Chuyển và lọc lịch sử dùng `accounts` (số dư riêng từng sổ). Chuyển quỹ chính ↔ phụ là `TRANSFER` nên không tính vào thu/chi. Migration `20261224191327_p23_cashflow_aggregate_sub_funds`.

## 5. Logic cũ phải giữ nguyên

- Flag OFF: bán/mua ghi CASH-001/BANK-001 như AS-IS.
- Admin confirm YC, POS/Mua của Admin, P10-03, Quỹ vàng, voucher, đặt cọc không đổi.
- `cash_account_for_method` vẫn chọn CASH-001/BANK-001 (sort_order nhỏ nhất).

## 6. Hard-test checklist

- [x] Quỹ phụ đăng nhập khi quỹ chính chưa có phiên → bị chặn.
- [x] Quỹ chính: đăng nhập vào được khi chưa kiểm kê; bấm xác nhận thu/chi YC → alert tồn, kiểm kê → chọn người sở hữu → xác nhận tiếp.
- [x] Kiểm kê lệch → phiếu lệch LT-000002, dòng đỏ ở lần đăng nhập sau.
- [x] Admin: badge mất khi mở menu; (2)/(3) thiếu lý do bị chặn; LT-000002 giải quyết «Lý do khác» → bảng trống; lịch sử lọc ngày + NV.
- [x] Chuyển chính → phụ (CTCT-000005), phụ xác nhận; phụ chi vượt số dư → «đang có / cần / thiếu»; phụ → chính (CTCT-000006), chính xác nhận.
- [x] Quỹ chính đăng xuất → quỹ phụ bị chặn ở thao tác kế tiếp.
- [ ] Quỹ phụ THU qua YC bán/mua → vào CASH-PHU; hủy HĐ → hoàn đúng CASH-PHU.
- [x] Ca/Lịch sử + Báo cáo khớp số.

## 7. Lịch sử

- 2026-12-25: Chốt Q1–Q9; triển khai.
- 2026-12-25: Migration `20261224184932_p23_cash_fund_main_sub`, `20261224185134_p23_cash_fund_shift_open_window`. Tài khoản QT-000007 (chính), QT-000008 / QT-000009 (phụ). Chứng từ hard-test: LT-000002 (lệch TM -780 đ, phiên 02:05 25/12/2026), CTCT-000005 + CTCT-000006 (1.000.000 đ đi rồi về, net 0). Số LT-000001, CTCT-000003/4 đã tiêu bởi smoke test rollback.
- 2026-12-28: MS-8b — «Đã đếm đủ tiền» tách 2 lựa chọn (tồn đúng / nhân viên nhập đúng). Migration `20261228043329_p26c_cash_discrepancy_counted_basis`: cột `pos_cash_fund_discrepancies.resolution_basis`; RPC `pos_cash_fund_discrepancy_resolve(uuid,text,text,text)`. Backup `_routines__p26_20261228` (`*__before_p26c`) + `pos_cash_fund_discrepancies__p26c_20261228`.
- 2026-12-28: MS-10 (P26f, chung migration với P24 Q12/Q13): `pos_cash_fund_shift_close`, `pos_cash_fund_unchecked_sessions`, cột `close_*` / `unchecked_seen_at` trên `pos_cash_fund_sessions`, `phase` trên `pos_cash_fund_discrepancies`, badge thêm `uncheckedUnseen`. UI: nút Thoát của quỹ tiền chính → bước đóng ca; admin tab «Chưa kiểm tồn».
- 2026-12-29: PO chốt lại mục 3 — quỹ tiền chính đăng nhập vào được, chưa hiện alert kiểm kê. Alert hiện khi bấm xác nhận thu/chi YC (hóa đơn bất kỳ).
- 2026-12-29: UX — bấm Xác nhận/Từ chối YC: đóng modal hóa đơn trước, rồi mới hiện alert kiểm kê. Không giữ modal YC với nút Xác nhận bị khóa.
- 2026-12-31: PO chốt MS-6 sửa + MS-12..MS-14. Máy sau bám phiên máy đầu. Chỉ máy mở ca đóng ca. Máy mở ca thoát/đóng ca thì máy còn lại đăng xuất. Xung đột YC báo người đã thao tác và yêu cầu tải lại.
