# P20 — Lưu phiên quét tem kiểm kê + Excel voucher theo dòng

> Chốt: 2026-12-24 · Người chốt: PO (qua chat) · Người làm: ECO0692_ANHNT

## 1. Yêu cầu (nguyên văn đã chốt)

1. Báo cáo Excel: voucher áp cho từng sản phẩm riêng → **không gộp tiền giảm** nữa; chỉ gộp ô «Mã voucher» khi 2 sản phẩm dùng chung 1 mã. **Tiền giảm luôn riêng dòng.**
   - Type 1 (Tổng hóa đơn) **được gộp**, kèm cột mới **«Hình thức giảm»** ở cả 2 tab **Hóa đơn** và **Báo cáo** để quản lý biết lý do gộp.
2. Kiểm kê kho — quét tem: khách bị tự logout giữa lúc quét 10–30 sản phẩm → mất state, phải làm lại.
   - Lưu state quét theo **account đang đăng nhập** (lưu **DB**); chỉ khi bấm **«Kết thúc kiểm kê tem»** (có xác nhận) mới đóng phiên quét.
   - Giữ chính sách phiên đăng nhập 24h; chỉ lưu state quét.
   - Kiểm tra lý do logout của account Nguyễn Thuỳ Anh (`nguyenthuyanh20101988@gmail.com`) **chỉ qua DB/BE**, không đăng nhập account khách.

## 2. Business rule

| # | Rule |
|---|------|
| R1 | Excel Báo cáo: Type 2/3/4 ghi tiền giảm của **chính dòng** (khớp `target_sku_snapshot`). |
| R2 | Excel Báo cáo: Type 1 ghi 1 khoản giảm, **gộp ô** qua các dòng cùng nhóm áp dụng (`resolveVoucherGroupFromMetalClass`) trong cùng hóa đơn. |
| R3 | «Mã voucher» + «Hình thức giảm» gộp ô chỉ khi các dòng liền nhau cùng 1 chứng từ và cùng mã. Trong 1 chứng từ, dòng cùng mã được xếp liền nhau. |
| R4 | «Hình thức giảm» = nhãn phạm vi voucher: «Tổng hóa đơn (Trang sức / Vàng tích trữ)», «Đơn giá sản phẩm», «Giá công bán», «Giảm giá sản phẩm». Excel Hóa đơn: nhãn theo chứng từ, gộp ô như «Mã voucher». |
| R5 | Snapshot không khớp dòng nào → gán vào dòng trống đầu tiên của hóa đơn (không mất tiền giảm). |
| R6 | Phiên quét tem lưu theo (phiên kiểm kê, email account). Mỗi cặp chỉ có 1 phiên `OPEN`. |
| R7 | Đánh dấu / bỏ đánh dấu ghi DB ngay; danh sách trả về từ server (mới quét lên đầu) là nguồn sự thật. |
| R8 | Bảng danh sách phiên kiểm kê có nút **«Tiếp tục kiểm kê»** cho các phiên `Đang kiểm` / `Nháp` để mở lại và tiếp tục ngay (tự khôi phục trạng thái quét tem `OPEN` từ DB của phiên đó; không tự mở ngầm khi vừa vào trang). |
| R9 | «Kết thúc kiểm kê tem» → `window.confirm` → `ENDED` (giữ lịch sử mark). Bắt đầu lại = phiên quét mới, rỗng. |
| R10 | Đánh dấu tem không đổi tồn kho / số thực tế (không phải nghiệp vụ kho). |

## 3. Module boundary

- Allowed: `src/modules/inventory/**` (count-types, label-audit-actions, StockCountWorkspace), `src/modules/voucher/**` (line-allocation + query contract), `src/modules/reporting/**`, `src/modules/invoice/actions.ts` (chỉ Excel), migration P20.
- Không chạm: auth / session policy (giữ 24h), POS bán hàng, RPC voucher, RPC kiểm kê hiện có.

## 4. DB impact

Migration `supabase/migrations/20261224100000_p20_stock_count_label_audit_persist.sql` — **applied Production 2026-12-24** (sau dry-run transaction rollback).

- Bảng mới: `public.pos_stock_count_label_audits`, `public.pos_stock_count_label_audit_marks`.
  - §32.1: `revoke all` từ `anon`, `authenticated`; `grant` cho `service_role`; RLS bật. Chỉ truy cập qua RPC.
- RPC (`security definer`, gọi `pos_private.require_pos_user()`): `pos_get_label_audit`, `pos_current_label_audit`, `pos_start_label_audit`, `pos_set_label_audit_mark`, `pos_end_label_audit` — execute cho `authenticated`, `service_role`; không `anon`.
- Backup §3: migration chỉ **tạo mới** bảng/hàm, không sửa object có sẵn → không cần snapshot.
- Rollback: `drop function public.pos_*_label_audit*`, `pos_private.*label_audit*`; `drop table pos_stock_count_label_audit_marks, pos_stock_count_label_audits`.

## 5. API contract

- `src/modules/inventory/label-audit-actions.ts` — 5 Server Actions trả `ActionResult<StockCountLabelAudit | null>`.
- `src/modules/voucher/line-allocation.ts` — `allocateSaleVouchersToLines`, `voucherFormLabel` (pure, có test).
- `src/modules/voucher/query.ts` — thêm `listSaleVoucherSnapshotsByInvoiceNos`; `InvoiceVoucherSummary.formLabels`.
- `TransactionExportRow` thêm `voucherFormLabel`, `voucherOrderMergeKey`; `voucherCodes` / `voucherDiscountDong` nay là **theo dòng**.

## 6. Logic cũ phải giữ nguyên

- Excel Hóa đơn: tiền giảm voucher vẫn gộp theo chứng từ (chỉ thêm cột «Hình thức giảm»).
- Merge cột cấp chứng từ của cả 2 Excel giữ như 22/12 (chỉ dời chỉ số cột).
- Kiểm kê: quét MSP, tách 2 bảng đã quét / chưa quét, xuất Excel kiểm kê tem, nhập số thực tế — không đổi.
- Session 24h + OTP: không đổi.

## 7. Điều tra logout — Nguyễn Thuỳ Anh (DB/BE, không đăng nhập account khách)

- Staff NV-0023, role ADMIN. OTP verify 23/12 09:26:58 (giờ VN).
- 24/12 **09:27:03** app gọi `/logout` = đúng 24h + 5s sau OTP → do chính sách phiên tuyệt đối 24h (`SessionExpiryGuard` / `forceSignOut("session")`), không phải lỗi token / Supabase revoke.
- Đang quét trên KK000274 (tạo 09:14) → state chỉ nằm trong React → mất; đăng nhập lại 09:27:32, tạo KK000275 lúc 09:33.
- Khắc phục: R6–R9 (state quét lưu DB, tự khôi phục sau đăng nhập lại). Chính sách 24h giữ nguyên theo PO.

## 8. Hard-test checklist

Hard-test 2026-12-24 (local dev, account `tuananh18101@gmail.com`, phiên kiểm kê test **KK000271** — không tạo giao dịch kho/tiền; phiên quét `40e12ebf-…` đã `ENDED`):

- [x] Kiểm kê tem: bắt đầu → quét MSP 002240, 002067, 002693 → DB lưu 3 mark (mới nhất lên đầu) → reload trang → tự mở lại KK000271, «Đã chọn 3 mã», đúng thứ tự.
- [x] Bỏ đánh dấu TLKVTS001345 → UI 2 mã, DB còn 2 mark.
- [x] «Kết thúc kiểm kê tem» → Hủy confirm: giữ nguyên; OK: DB `ENDED`, nút về «Kiểm kê tem», reload không tự mở lại.
- [x] Excel Báo cáo HD006196: dòng GIOVANG 80.000 riêng; 2 dòng trang sức liền nhau, gộp T/U/V (UUDAIDVTS-SP · Tổng hóa đơn (Trang sức) · 483.234).
- [x] Excel Báo cáo HD006202: gộp T/U (GIOVANG · Đơn giá sản phẩm), tiền giảm 30.000 / 90.000 riêng dòng. DH006201: Type 3 chỉ trên dòng TLKVTS001911 (9.900).
- [x] Excel Hóa đơn: cột 14 «Hình thức giảm» sau «Mã voucher», gộp theo chứng từ (HD006196: «Tổng hóa đơn (Trang sức), Đơn giá sản phẩm», giảm 563.234).

## 9. Lịch sử thay đổi

- 2026-12-24: Tạo file; migration P20 applied Production; code Excel + kiểm kê tem trên working tree.
