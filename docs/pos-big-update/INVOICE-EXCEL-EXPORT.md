# Hóa đơn — Xuất Excel (chốt nghiệp vụ cột tiền)

> Chốt PO: 2026-12-14 · Module: `invoice` · RPC: `pos_export_documents` · UI: tab Hóa đơn › Xuất Excel  
> Không hỏi lại định nghĩa **Giá vốn** trên file này trừ khi PO đổi rule bằng văn bản mới.

## 1. Giá vốn (cột Excel)

**Giá vốn = Giá vốn / chiếc (VND, số nguyên) khi nhập hàng.**

| Mục | Chốt |
|-----|------|
| Ý nghĩa | Chi phí nhập **một chiếc** SKU trên phiếu nhập kho |
| Nguồn chuẩn | `pos_purchase_items.cost_price_dong` (phiếu nhập `pos_purchase_receipts`) |
| Công thức nhập | P8 / P9 / [`SYSTEM_DEVELOPMENT_RULES.md`](../SYSTEM_DEVELOPMENT_RULES.md) §21.2 — TL×HL×NL + **công nhập** (công nhập nằm trong giá vốn nhập; **không** lấy công bán) |
| Xuất HĐ (bán) | Lấy `cost_price_dong` của lần nhập **hoàn tất gần nhất** có `cost_price_dong` và thời điểm nhập **≤** `issued_at` của chứng từ bán |
| Không có lần nhập phù hợp | Để **trống** (null) |
| Cấm | Dùng `unit_price_dong` / `reference_unit_price_dong` / giá bán bảng hiện tại làm Giá vốn; fallback Đơn giá bán; tự suy WAC từ tồn hiện tại để ghi đè lịch sử khi chưa có snapshot lúc bán |

`reference_unit_price_dong` **không phải** Giá vốn — đó là đơn giá bán gốc trước điều chỉnh ±/chỉ (xem §2).

## 2. Đơn giá bán gốc & Tổng tiền trước điều chỉnh

| Cột Excel | Nguồn | Ghi chú |
|-----------|--------|---------|
| Đơn giá | `pos_sale_items.unit_price_dong` | Đơn giá **sau** điều chỉnh NV (tiền khách chịu theo dòng) |
| (ẩn trong field) Đơn giá bán gốc | `pos_sale_items.reference_unit_price_dong` | Snapshot lúc bán = giá niêm yết trước ± `price_adjustment_per_chi` |
| Tổng tiền trước điều chỉnh | `reference_unit_price_dong × quantity` | Cùng đơn vị với Đơn giá trên export documents (**không** nhân thêm Số chỉ — giá đã theo dòng/chiếc) |
| Tổng | Tổng chứng từ (`total_dong`) | Số tiền thanh toán sau điều chỉnh (merge theo chứng từ) |

Thứ tự cột tiền liên quan:

`Giá vốn → Đơn giá → Số lượng → Số chỉ → Tổng tiền trước điều chỉnh → Tổng → Đã trả → Còn lại`

## 3. Liên kết

- Nhập / giá vốn chiếc: [`P8-00-ORDER-LABEL-RECEIVE.md`](./P8-00-ORDER-LABEL-RECEIVE.md), [`P9-00-GOLD-SILVER-RECEIVE-SELL-PRICE.md`](./P9-00-GOLD-SILVER-RECEIVE-SELL-PRICE.md)
- Hàm lượng export: [`P1-04-EXPORT-PURITY.md`](./P1-04-EXPORT-PURITY.md)
