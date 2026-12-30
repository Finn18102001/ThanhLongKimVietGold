# P24 — Quỹ vàng chính / quỹ vàng phụ, phiên kiểm kê, lệch tồn

> Chốt: **2026-12-26** · Contract: [`../SYSTEM_DEVELOPMENT_RULES.md`](../SYSTEM_DEVELOPMENT_RULES.md) · Backup: [`00-BACKUP-ROLLBACK.md`](./00-BACKUP-ROLLBACK.md)
> **Đè một phần** [`P10-04`](./P10-04-FUND-MODEL-UPDATE-DECISIONS.md) và [`P23`](./P23-00-CASH-FUND-MAIN-SUB.md) mục «Giữ nguyên Quỹ vàng»: chỉ tài khoản quỹ vàng chính/phụ đi theo phiên. Các tài khoản quỹ vàng còn lại giữ nguyên.
> **Giữ nguyên:** P10-03 (QT xác nhận tiền → QV trả vàng), Flag `pos_employee_fund_enabled`, CTCV của tài khoản không thuộc chính/phụ.

## 1. Yêu cầu (PO 2026-12-26)

1. Quỹ vàng chính dùng mô hình phiên như quỹ tiền chính.
2. Alert mở ca hiện **tồn cuối ngày hôm qua**: tổng số món, trang sức, tích trữ, loại khác.
3. Có bước đếm. Nhập đếm theo nhóm. Số đếm so với **tồn đang có trên hệ thống lúc đăng nhập**. Bấm chi tiết thì xem đủ SKU và số lượng.
4. Lệch vẫn làm việc, tạo phiếu lệch gửi admin, giống quỹ tiền.
5. Quỹ vàng chính chưa mở phiên thì không bán, không trả vàng, không xác nhận YCQV, không chuyển vàng.
6. Người sở hữu phiên là người lập trên mọi phiếu phát sinh trong phiên.
7. Quỹ chính = `QV-000002` / `nhanvienthanglongkimviet@gmail.com`. Thêm 2 quỹ phụ `quyvangphu1` / `quyvangphu2`. Mật khẩu PO giữ, không ghi trong repo.
8. Quỹ phụ chỉ đăng nhập được khi quỹ chính đang có phiên. Quỹ phụ không có alert kiểm kê. Quỹ phụ dùng người sở hữu của phiên quỹ chính.
9. Mỗi quỹ phụ có tồn riêng. Chuyển vàng chính ↔ phụ; bên nhận xác nhận mới ghi sổ.
10. Quỹ phụ vẫn mua/bán như bình thường khi đã nhận vàng từ quỹ chính. Chưa có vàng vẫn mua được từ khách.
11. Tài khoản quỹ vàng còn lại (Dung, Ngô Hải Yến, tài khoản test) giữ như hiện tại: đăng nhập làm việc ngay, không mở phiên mới.
12. Phiên đóng giống quỹ tiền: máy mở ca đăng xuất hoặc đóng ca, mất phiên auth máy mở ca, hết giờ làm việc. Máy phụ đăng xuất không đóng phiên.

## 2. Quyết định

| # | Chốt |
|---|---|
| Q1 tài khoản chính | `QV-000002` gắn `fund_role = MAIN`. |
| Q2 tài khoản phụ | 2 STAFF mới + 2 quỹ vàng `fund_role = SUB`, tồn ban đầu 0. |
| Q3 nhóm tồn | Trang sức = `GOLD_JEWELRY` + `SILVER_JEWELRY`. Tích trữ = `GOLD_INVESTMENT` + `SILVER_INVESTMENT`. Loại khác = `ACCESSORY` + `metal_class` null / loại khác. |
| Q4 mốc alert | Tồn cuối ngày hôm qua theo giờ `Asia/Ho_Chi_Minh`, dựng từ `pos_employee_gold_ledger.qty_after`. |
| Q5 mốc đếm | Tồn hiện tại lúc mở phiên. Lệch = đếm − tồn hiện tại, theo từng nhóm. |
| Q6 chi tiết | Chỉ xem SKU + số lượng tồn hiện tại và tồn cuối hôm qua. Không bắt đếm từng SKU. |
| Q7 sản phẩm phụ | Chỉ tính nếu đang nằm trong tồn quỹ vàng. |
| Q8 người lập | Phiếu trong phiên ghi email người sở hữu phiên. Vẫn lưu email đăng nhập trên phiên. |
| Q9 tài khoản cũ | `fund_role` null: không gate phiên, người lập vẫn là email đăng nhập. |
| Q10 chi tiết lệch (PO 2026-12-28, P26f) | NV vẫn đếm theo nhóm (Q6 giữ). Khi giải quyết, admin **bắt buộc** nhập từng SKU ± số lượng; tổng theo nhóm phải bằng lệch nhóm. Bắt buộc chọn cách giải quyết + lý do (cả «Đã đếm đủ»). |
| Q11 điều chỉnh (P26f) | «Đã đếm đủ» → chọn «Số tồn hệ thống đúng» (không đổi tồn) hoặc «Số nhân viên đếm đúng» → mỗi dòng SKU ghi sổ quỹ vàng (`FUND_COUNT_ADJUST`) **và** điều chỉnh kho (`STOCK_ADJUSTMENT_IN/OUT`) để giữ kho = tổng quỹ vàng NV. |
| Q12 đóng ca (P26f) | Chỉ quỹ chính. Đăng xuất → kiểm kê tồn cuối theo nhóm, so tồn hệ thống lúc đóng → lưu phiên `close_reason = shift_close`, `close_check = CHECKED`. Lệch → phiếu lệch `phase = CLOSING`. Quỹ phụ đóng theo. |
| Q13 không đóng ca (P26f) | Phiên quỹ chính đóng vì lý do khác (tắt tab/mất phiên, đăng nhập lại, hết giờ, hết 24h) → `close_check = UNCHECKED`, cảnh báo admin (badge + tab phiên). 15 phút trước hết giờ / hết 24h hiện bước đóng ca. Trình duyệt hỏi xác nhận khi tắt tab/tải lại lúc phiên đang mở. |

## 3. Business rule

- **GV-1** Tồn quỹ vàng vẫn qua `pos_private.employee_gold_post`. Không sửa `pos_employee_gold_stock` trực tiếp.
- **GV-2** MAIN phải có phiên ACTIVE trước khi bán, trả vàng, YCQV, chuyển vàng, kiểm kê. Phiên gắn `auth session id` của máy mở ca. Máy khác cùng tài khoản bám phiên ACTIVE đó.
- **GV-3** SUB bị chặn khi MAIN không có phiên ACTIVE. SUB không kiểm kê đầu ca.
- **GV-4** Mua từ khách không cần tồn vàng. SUB/MAIN vẫn phải có phiên hợp lệ mới vào hệ thống.
- **GV-5** Chuyển chính ↔ phụ: tạo PENDING, chưa ghi sổ. Bên nhận xác nhận → OUT nguồn + IN đích. Thiếu tồn thì báo đang có / cần / thiếu.
- **GV-6** Một phiên ACTIVE / tài khoản. Máy sau cùng tài khoản không tạo phiên mới và không đóng máy đầu. Đóng khi máy mở ca đăng xuất, mất auth session máy mở ca, hết giờ làm việc, đóng ca, hoặc MAIN đóng thì SUB đóng theo.
- **GV-10** (PO 2026-12-31) Chỉ máy mở ca thấy **Đóng ca**. Máy phụ **Thoát** không đóng phiên máy đầu. Máy mở ca đăng xuất hoặc đóng ca thì các máy còn lại cùng tài khoản bị đăng xuất.
- **GV-11** (PO 2026-12-31) Hai máy cùng xác nhận trả vàng hoặc hủy YC: máy sau nhận lỗi nêu người đã thao tác, việc đã làm, yêu cầu tải lại trang. Ghi audit.
- **GV-7** Phiếu lệch không xóa. Admin giải quyết: đã đếm đủ / do xuất nhập chưa đủ / lý do khác. Từ P26f: mọi cách đều bắt buộc lý do + chi tiết SKU (Q10/Q11).
- **GV-9** (P26f) Đóng ca quỹ chính bằng kiểm kê tồn cuối; phiên đóng không qua kiểm kê = «Chưa kiểm tồn» và cảnh báo admin (Q12/Q13).
- **GV-8** Ngày nghiệp vụ và mốc hôm qua lấy giờ server `Asia/Ho_Chi_Minh`.

## 4. Module boundary

Được sửa: `src/modules/fund-gold/**`, `src/app/(admin)/layout.tsx`, `src/app/login/actions.ts`, migration + sổ P24/README.

Cổng phiên nằm ở layout + RPC. Không đổi công thức giá POS/Mua. Wrapper RPC bán/mua/đổi/YC chỉ thêm kiểm tra phiên và ghi người lập = người sở hữu phiên khi caller là quỹ vàng chính/phụ.

## 5. DB impact

- Cột mới nullable: `pos_employee_gold_accounts.fund_role`.
- Bảng mới RPC-only: `pos_gold_fund_sessions`, `pos_gold_fund_discrepancies`, `pos_gold_fund_transfers`.
- GRANT: revoke `anon`/`authenticated`, grant `service_role`, RLS bật (§32.1).
- Backup: `tlkv_backup_20261110.<bảng>__p24` + function định nghĩa trước khi replace.

## 6. Logic cũ phải giữ nguyên

- Flag OFF và tài khoản `fund_role` null chạy như trước P24.
- P10-03, custody hard-gate, `use_store_inventory`, YCQV nhiều SKU.
- Kiểm kê vàng cũ trên tài khoản không thuộc chính/phụ vẫn chỉ ghi nhận, không đổi tồn.
- Quỹ tiền P23 không đổi rule.

## 7. Hard-test checklist

- [x] Quỹ vàng phụ đăng nhập khi quỹ chính chưa có phiên → bị chặn. (2026-12-26, `quyvangphu1`)
- [ ] Quỹ chính: alert tồn cuối hôm qua theo 4 nhóm → đếm theo nhóm → chi tiết SKU → chọn người sở hữu → vào làm việc.
- [ ] Lệch nhóm → phiếu lệch; lần đăng nhập sau hiện dòng đỏ; admin giải quyết.
- [ ] Chưa mở phiên: không bán / trả vàng / YCQV / chuyển.
- [ ] Chuyển chính → phụ, phụ xác nhận; phụ chưa có vàng vẫn mua từ khách; phụ bán khi đã có tồn.
- [ ] Phiếu trong phiên ghi người lập = người sở hữu phiên.
- [x] Tài khoản quỹ vàng giữ nguyên (`testquyvang` / `QV-000005`) đăng nhập không bị gate phiên mới.
- [ ] Quỹ chính đăng xuất → quỹ phụ bị chặn ở thao tác kế tiếp.

## 8. Lịch sử

- 2026-12-26: Chốt rule PO; bắt đầu triển khai.
- 2026-12-26: Áp migration phiên / lệch / CTQV; sửa tồn cuối hôm qua; tạo `QV-000008` / `QV-000009`. UI cổng mở ca, chặn quỹ phụ, chuyển CTQV, panel lệch admin. Chưa mở phiên quỹ chính trên môi trường thật.
- 2026-12-31: PO chốt GV-2/GV-6 sửa + GV-10/GV-11. Máy sau bám phiên máy mở ca; chỉ máy mở ca đóng ca; máy mở ca thoát thì máy còn lại đăng xuất; xung đột thao tác báo người đã làm và yêu cầu tải lại.
- 2026-12-28: P26f (Q10–Q13, GV-9). Migration `20261228082345_p26f_fund_shift_close_gold_disc_detail` (applied 2026-12-28): bảng `pos_gold_fund_discrepancy_lines`; `pos_gold_fund_resolve_discrepancy(uuid,text,text,text,jsonb)` thay bản 3 tham số; `pos_gold_fund_shift_close`, `pos_gold_fund_discrepancy_sku_options`, `pos_gold_fund_session_list`; trigger UNCHECKED; unique phiếu lệch đổi `(session_id)` → `(session_id, phase)`; `close_reason` thêm `shift_close`. Backup `tlkv_backup_20261110._routines__p26f_20261228` + `<bảng>__p26f_20261228`. Dry-run rollback: test `supabase/tests/p26f/` (resolve 7 case, «Số nhân viên đếm đúng» quỹ 89→87 = kho 131→129, không trừ đôi; đóng ca CHECKED/CLOSING; logout/mất phiên → UNCHECKED).
