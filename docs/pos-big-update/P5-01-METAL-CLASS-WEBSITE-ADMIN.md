# P5-01 — Loại vàng/bạc trên Website `/admin` (main)

> Chốt: 2026-11-30 · Round Website trên nhánh `main`.

## Phạm vi

| Làm | Không làm |
|-----|-----------|
| Form tạo/sửa SP `/admin` bắt buộc `metal_class` | Đổi public storefront filter (chưa yêu cầu) |
| Filter + cột list SP admin | Đổi tab Vàng/Bạc (heuristic bảng giá) |
| Map CRUD `js/products-data.js` ↔ `products.metal_class` | Migration mới (cột đã có từ POS Round 1) |
| | RPC mua/bán POS |

## Giá trị

| DB | UI |
|----|----|
| `GOLD_INVESTMENT` | Vàng tích trữ |
| `GOLD_JEWELRY` | Vàng trang sức |
| `SILVER_INVESTMENT` | Bạc tích trữ |
| `SILVER_JEWELRY` | Bạc trang sức |

SP cũ `null` vẫn hiện; filter một loại thì loại null không khớp. Lưu (tạo/sửa) bắt buộc chọn một trong 4.

## Files

- `js/products/metal-class.js`
- `js/products/product-crud.js`, `product-save-rules.js`, `js/products-data.js`
- `js/admin/product-form-admin.js`, `catalog-admin.js`
- `admin/index.html`

## Hard-test

1. `/admin` → Sản phẩm → tạo thiếu Loại vàng/bạc → lỗi; chọn đủ → lưu DB.
2. Sửa SP cũ null → phải chọn loại trước khi lưu.
3. Filter list theo từng loại + «Chưa phân loại».
4. Tab Vàng/Bạc (price-row metal) vẫn hoạt động độc lập.
