# P5-01 — Loại vàng/bạc (`metal_class`) trên POS

> Chốt: 2026-11-30 · Round 1: **chỉ POS** (chưa Website `/admin`).

## 1. Yêu cầu đã chốt

| # | Quyết định |
|---|------------|
| Q1 | Thêm chiều cố định 4 giá trị trên `products.metal_class` (nullable). Không CRUD bảng. |
| Q2 | SP cũ thiếu = **chưa biết**; không backfill; không chặn bán/mua. |
| Q3 | Độc lập Danh mục / chip POS / link bảng giá / trang `/sanpham/vang-tich-luy`. |
| Q4 | **Bắt buộc** khi tạo mới: POS `/products` + nhập kho tạo SP (Order / In tem / Nhập vàng·bạc Order). |
| Q5 | Filter thêm mọi tab catalog POS (Bán, Mua, Kho, In tem, list SP). |
| Q6 | Excel/báo cáo: thêm cột; tem in: chỉ form nhập, không in lên tem. |
| Q7 | Round này **không** sửa Website `/admin`. |

Giá trị DB → hiển thị:

| DB | UI |
|----|----|
| `GOLD_INVESTMENT` | Vàng tích trữ |
| `GOLD_JEWELRY` | Vàng trang sức |
| `SILVER_INVESTMENT` | Bạc tích trữ |
| `SILVER_JEWELRY` | Bạc trang sức |

## 2. Business rule

| # | Rule |
|---|------|
| R1 | Tạo SP mới (POS product + order receive) phải có `metal_class` hợp lệ. |
| R2 | Sửa SP: nếu đổi `metal_class` thì phải thuộc 4 giá trị; để trống khi edit = giữ hoặc clear theo form (form bắt chọn khi create; edit cho phép đổi). |
| R3 | Filter chỉ ảnh hưởng hiển thị lưới; không đổi giá / kho / chứng từ / RPC bán·mua. |
| R4 | Chip nhóm POS giữ `browseGroupFromProduct`. |

## 3. Module boundary

| Allowed | `product`, `pos`, `purchase` (lưới), `inventory`, `label-print`, `reporting` (cột Excel), `shared/lib/metal-class.ts`, migration, file này, README |
| Forbidden | Website `js/**` `admin/**` `routes/**`; RPC bán/mua/hóa đơn; đổi pricing |

## 4. DB

- `alter table public.products add column if not exists metal_class text` + CHECK 4 giá trị.
- Bảng `products` đã GRANT — không tạo bảng mới (§32.1: không grant mới).
- `pos_private.create_order_jewelry_sku` thêm `p_metal_class`; `pos_receive_order_purchase` truyền từ `order_product.metal_class`.
- `pos_list_product_admin` thêm `p_metal_class` + trả field trong JSON.

## 5. Logic cũ giữ nguyên

P5-00 filter Brand/Category/Type; P8/P9 nhận hàng giá; chip nhóm; mua vàng TT.

## 6. Hard-test

1. Tạo SP `/products` thiếu Loại vàng/bạc → lỗi; chọn đủ → lưu `metal_class`.
2. Nhập Order (Kho / In tem) thiếu → lỗi; đủ → product có `metal_class`.
3. Lọc Bán/Mua/Kho/In tem theo từng loại; SP null không hiện khi đang lọc một loại.
4. Excel có cột Loại vàng/bạc; tem in không thêm dòng HL mới trên giấy.

## 7. Lịch sử thay đổi

| Ngày | Nội dung |
|------|----------|
| 2026-11-30 | Round 1 POS: migration `products.metal_class` + `create_order_jewelry_sku` / receive / `pos_list_product_admin`; form SP + Order nhận hàng bắt buộc; filter Bán/Mua/Kho/In tem/list SP; Excel tồn kho thêm cột. Chưa Website `/admin`. |
