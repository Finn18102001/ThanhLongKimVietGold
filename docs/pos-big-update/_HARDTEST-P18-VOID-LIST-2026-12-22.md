# P18 hard-test — danh sách hóa đơn bán để hủy (2026-12-22)

Actor: `tuananh18101@gmail.com` (admin) · Khách test: `KH003292` · TÒNG THỊ THỦY  
DB: production `yrdqnmsvwovwhepmhigv` (dùng chung Website). Bán hàng thường qua `pos_complete_sale` (bản 14 tham số, `p_vouchers`).

| # | Sale | Hóa đơn | Hàng | Voucher | Trước giảm | Giảm | Tổng / Đã thu | Thanh toán |
|---|------|---------|------|---------|-----------:|-----:|--------------:|-----------|
| 1 | SALE-005385 | **HD006039** | `tlkv-nt-0.5` ×1 · `tlkv-mtt2-0.02` ×2 | TEST-CONG20 200.000 (tối đa 244.000) · TEST-VTT200K 200.000 | 7.795.600 | 400.000 | 7.395.600 | TM |
| 2 | SALE-005393 | **HD006050** | `tlkv-mtt2-0.02` ×1 | TEST-TS10 85.280 (Tổng hóa đơn nhóm Trang sức, tối đa 85.280) | 852.800 | 85.280 | 767.520 | TM |

## Trạng thái hủy

| Hóa đơn | Trạng thái |
|---------|-----------|
| HD006039 | ĐÃ HỦY (2026-12-22 17:18:30) |
| HD006050 | ĐÃ HỦY (2026-12-22 17:18:01) |
