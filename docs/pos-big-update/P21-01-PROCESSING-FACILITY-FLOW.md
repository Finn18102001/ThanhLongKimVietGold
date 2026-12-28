# P21b — Gia công qua cơ sở gia công (thay luồng P21 một bước)

> Trạng thái: **đang triển khai** · Thay [`P21-00`](./P21-00-GOLD-PROCESSING-OUT-IN.md) luồng «nhập trả & đóng» tại cùng cơ sở.

## Tóm tắt

1. **Cơ sở nguồn (Admin):** xuất GC → tồn chuyển sang **Cơ sở gia công**.
2. **Xưởng (`PROCESSING_FACILITY`):** soạn dòng trả (SP mới / SP cũ tại cơ sở đích), gửi về cơ sở chọn.
3. **Admin cơ sở đích:** xác nhận nhập → +SKU/+SL, tiền chi = 0, ledger «từ Gia công».

## Trạng thái phiếu

`AT_FACILITY` → `PENDING_INBOUND` → `CLOSED` | `VOIDED` (trước ship)

## Quy tắc giữ từ P21

- Không ACCESSORY; không phiếu mua; giá vốn/công lưu SP; chỉ ≤ chỉ xuất; hao hụt khi đóng.
- SP cũ = SKU có tại cơ sở đích; SP mới = `create_order_jewelry_sku` khi admin xác nhận.

## Tài khoản hard-test

- `giacongtlkv@gmail.com` — role `PROCESSING_FACILITY`, chỉ `/inventory/processing`.
- Mật khẩu: cấu hình Auth / staff-admin (không lưu trong repo).