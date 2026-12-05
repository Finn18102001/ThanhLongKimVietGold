# P14 hard-test — danh sách chứng từ để void (2026-12-05)

Actor create: `testquyvang@gmail.com` · `QV-000005`  
Khách: `KH003292` · TÒNG THỊ THỦY  
YC confirm: `testquytien@gmail.com` · `QT-000005` — **đã CONFIRMED** (2026-12-05): YC-THU-000034 / 000035 / 000036 → QT-000005 CASH

**Custody seed (trước test):** QV-000005 được cấp hardtest qua ledger `ADMIN_CAPITAL_IN` + `ADMIN_ALLOCATE` — **404 SKU / 640 chiếc** (BLV 0.1 & 0.2 = 20 mỗi SKU; SKU còn tồn kho = min(5, tồn)).

---

## Case A — Mua đổi: khách 0.5 chỉ → bán 0.2 / nhận ~0.3

| Mục | Giá trị |
|-----|---------|
| Mô tả | Mua `tlkv-blv-0.2` KL=0.2 @ 1.216.000/chỉ; bán `tlkv-blv-0.1` + `tlkv-blv-0.2` (xấp xỉ 0.3; catalog không có SKU 0.3/0.5) |
| **Đổi** | **DOI-000001** |
| exchange_group_id | `d6e766f5-12c5-4574-9425-70f2ebdd5928` |
| **Phiếu mua** | **BUY-000612** |
| **Đơn hàng / HĐ** | **HD004840** |
| Sale | SALE-004263 |
| **YC** | **YC-THU-000034** (NET khách trả CH 3.449.800) |
| buyTotal / sellTotal | 243.200 / 3.693.000 |

Void: `pos_void_exchange` theo DOI-000001 / group (cả cặp). Nếu đã confirm YC thì đảo quỹ theo quy trình P10.

---

## Case B — Mua đổi chuẩn 0.1 ↔ 0.1

| Mục | Giá trị |
|-----|---------|
| **Đổi** | **DOI-000002** |
| exchange_group_id | `4cacf7ef-329c-4b7c-8c15-7d46f852e005` |
| **Phiếu mua** | **BUY-000613** |
| **Đơn hàng / HĐ** | **HD004841** |
| Sale | SALE-004264 |
| **YC** | **YC-THU-000035** (NET khách trả CH 1.109.400) |
| Note | HARDTEST P14 Mua đổi chuẩn 0.1↔0.1 |

---

## Case C — Bán đổi (cùng RPC `pos_complete_exchange`)

| Mục | Giá trị |
|-----|---------|
| Mô tả | Mua `tlkv-blv-0.2` KL=0.2 @ 1.216.000/chỉ; bán `tlkv-blv-0.1` @ 1.231.000/chiếc |
| **Đổi** | **DOI-000003** |
| exchange_group_id | `ab74a27e-555b-4cfe-94a8-437d99bd2840` |
| **Phiếu mua** | **BUY-000614** |
| **Đơn hàng / HĐ** | **HD004842** |
| Sale | SALE-004265 |
| **YC** | **YC-THU-000036** (NET khách trả CH 987.800) |
| Note | HARDTEST P14 Bán đổi BLV 0.2 mua / 0.1 bán |

---

## Tóm tắt nhanh để void

| # | DOI | BUY | HĐ | YC-THU | Sale | Void |
|---|-----|-----|-----|--------|------|------|
| A | DOI-000001 | BUY-000612 | HD004840 | YC-THU-000034 | SALE-004263 | VOIDED (admin, reason `test`) |
| B | DOI-000002 | BUY-000613 | HD004841 | YC-THU-000035 | SALE-004264 | VOIDED (admin, reason `test`) |
| C | DOI-000003 | BUY-000614 | HD004842 | YC-THU-000036 | SALE-004265 | VOIDED (admin, reason `test`) |
| D | DOI-000004 | BUY-000615 | HD004843 | YC-THU-000037 | SALE-004266 | VOIDED (UI Hủy đổi, YC còn PENDING) |

---

## Hoàn data sau hard-test

1. **Chứng từ đổi:** DOI-000001…004 đã VOIDED.
2. **YC tiền:** 000034…036 REVERSED; 000037 REJECTED.
3. **Thu hồi vàng QV-000005 (2026-12-05):** đã chạy batch `hardtest_reclaim` — Staff ADMIN_ALLOCATE OUT + QV-ADMIN IN + ADMIN_CAPITAL_OUT (đảo CAPITAL_IN seed). Custody QV-000005 = **0 SKU / 0 chiếc**. Grant hardtest **không** đụng `pos_inventory_stock` (Kho CH); hoàn đúng chiều seed (pool).
4. **Tiền QT-000005:** không cần hoàn thêm.

---

## Ghi chú nghiệp vụ quan sát

1. Không có SKU bông lúa 0.3 / 0.5 — case “có 0.5 bán 0.2 nhận 0.3” phải map bằng KL sửa trên dòng mua + ghép SKU bán.
2. Card catalog đang hiện **12.160.000**/chỉ trong khi board `gold_price_rows.buy` = **1.216.000** — hard-test phải sửa giá mua về board trước khi complete (±300k).
3. Void list này dùng chung DB production — hủy sớm sau khi PO xong quan sát.
