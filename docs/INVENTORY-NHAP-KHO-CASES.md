# TLKV — Toàn bộ case nhập kho (theo code hiện tại)

> Ngày lập: 2026-11-26  
> Phạm vi: **chỉ các luồng làm tăng tồn** (inventory IN) đang có trong code + RPC.  
> Nguồn: `src/modules/inventory`, `label-print`, `purchase`, `invoice` + `docs/SYSTEM_DEVELOPMENT_RULES.md` §9–§10, §21, §21.1–§21.2 + sổ P1/P7/P8/P9.  
> **Không** suy đoán case chưa có UI/RPC.

---

## 0. Nguyên tắc chung (mọi case)

| # | Rule | Nguồn |
|---|---|---|
| G1 | Không `UPDATE stock` từ UI. Mọi tăng tồn qua business event + `pos_private.apply_stock_change` / ledger. | SYSTEM §9, Rule 3 |
| G2 | Phiếu nhập NCC chỉ tăng tồn khi `goods_status = RECEIVED` (không cộng theo expected khi chưa nhận). | SYSTEM §21 |
| G3 | Số cộng kho = **received_qty** (integer > 0), không tự cộng expected. | SYSTEM §21 |
| G4 | Tiền = integer VND. | Rule 7 |
| G5 | Ledger type chính khi nhập từ NCC / Order / draft / label: `PURCHASE_RECEIVED`. Mua từ khách: cùng type + reference `CUSTOMER_BUY`. | `complete_buy`, labels |
| G6 | Nhập kho Order / tem / draft: quyền **ADMIN ghi** (`assertAdminWrite` / `require_admin`). | P1-01, actions |
| G7 | Idempotency: cùng `idempotency_key` → replay, không cộng tồn lần 2. | P1-01 R5, RPC |
| G8 | Tab **Nhập vàng / Nhập bạc** (P9) áp trên 3 khu vực Order / In tem kiêm nhập / Draft — không module mới. | SYSTEM §21.2, P9 |

### Ledger types liên quan “nhập / tăng tồn”

| Type | Ý nghĩa | Case |
|---|---|---|
| `PURCHASE_RECEIVED` | Nhập hàng NCC / Order / draft / mua khách (code hiện ghi type này) | A–G |
| `STOCK_ADJUSTMENT_IN` | Điều chỉnh tăng / chênh kiểm kê (approve) | H–I |
| `PREORDER_FULFILL` | *Không phải nhập kho* — giao đơn đặt (xuất / fulfill); chỉ liệt kê để tránh nhầm | — |

### Không phải nhập kho (cấm hiểu nhầm)

| Hành động | Có tăng tồn? |
|---|---|
| In tem / mint MSP / tạo draft tem | **Không** |
| Thêm giỏ POS / tạo đơn | **Không** |
| Đặt hàng kho với `goods_status = NOT_RECEIVED` | **Không** (chỉ tạo phiếu) |
| Các bước melt mua khách trước “Xác nhận HĐ” | **Không** (§21.1) |

---

## 1. Bản đồ UI → RPC

| # | Loại nhập kho | UI / route | Server action | RPC |
|---|---|---|---|---|
| A | Nhập catalog (SKU có sẵn) | `/inventory/receive` — tab Catalog | `receivePurchase` | `pos_receive_purchase` |
| B | Nhập Order (tạo SKU mới) | `/inventory/receive` — tab Order | `receivePurchase` | `pos_receive_order_purchase` |
| C1 | Đặt hàng kho (chưa nhận) | `/inventory/order` | `receivePurchase` | `pos_receive_purchase` (`NOT_RECEIVED`) |
| C2 | Nhận hàng phiếu đã đặt | Hóa đơn › phiếu nhập | `receiveOrderedStockReceipt` | `pos_receive_ordered_purchase` |
| D | In tem kiêm nhập (Order 1 dòng) | `/label-print` Combined / LabelReceive | `receiveLabelOrderPurchase` | `pos_receive_label_order_purchase` → wraps `pos_receive_order_purchase` |
| E | Nhập từ tem draft (P7) | `/inventory/receive` — DraftReceivePanel | `receiveLabelDraftAction` | `pos_receive_label_draft` |
| F | Mua từ khách (catalog / melt) | `/purchase` | `completeBuy` / `completeBuyMelt` | `pos_complete_buy` / melt complete |
| G | Mua vàng thị trường | `/purchase` MarketGoldModal | cùng complete buy | `pos_complete_buy` (market path) |
| H | Điều chỉnh tăng | `/inventory/adjust` | `pos_adjust_stock` (via inventory actions) | `pos_adjust_stock` |
| I | Kiểm kê duyệt → tăng (nếu thừa) | `/inventory/count` | `approveStockCount` | `pos_approve_stock_count` |

---

## 2. Case A — Nhập catalog (SKU đã có)

### Nghiệp vụ

Nhập thêm số lượng vào **SKU tồn tại** từ nhà cung cấp. Không tạo product/SKU mới.

### UI

- `ReceiveForm` — `lineMode = "catalog"`.
- Tab kim loại: **Nhập vàng / Nhập bạc** (`ReceiveMetalTabs`).
- Luôn `goods_status = RECEIVED` khi submit từ form này.

### Cho phép khi

- ADMIN ghi.
- Chọn `sku_id` hợp lệ.
- `received_qty` integer > 0; `cost_price_dong` integer ≥ 0.
- NCC (`supplier_name`), lý do (`reason`).
- Thanh toán: `UNPAID` | `PARTIAL` | `FULL` + method (CASH/TRANSFER/CARD tùy form).
- Bạc: nếu điền giá bán > 0 → sau nhập gọi `applySkuSellPricing*` với `SILVER` + `manual_sell_dong` (POS hiện giá).

### Không cho phép / chặn

- STAFF / ADMIN_VIEWER không ghi.
- Thiếu SKU / SL / giá vốn không hợp lệ → lỗi client hoặc RPC.
- Không cộng tồn nếu RPC fail (transaction).

### Hậu quả kho / chứng từ

- Phiếu `pos_purchase_receipts` + lines.
- Ledger `PURCHASE_RECEIVED` +received_qty.
- Có thể ghi chi tiền / công nợ NCC theo `paid_dong`.

### File

- UI: `src/modules/inventory/components/ReceiveForm.tsx`
- Action: `src/modules/inventory/actions.ts` → `receivePurchase` (không có `order_product`)

---

## 3. Case B — Nhập Order (tạo SKU mới + cộng kho)

### Nghiệp vụ

Mỗi lần nhập tạo **1 SKU Order mới** (`sku_prefix` + số tự tăng, VD `TLKVTS000012`); N chiếc cùng SKU; tồn += N.

### UI

- `ReceiveForm` — `lineMode = "order"`.
- Bắt buộc: tên SP, brand; category lọc theo brand–category link (P5).
- P9: trọng lượng, HL, spot buy, công nhập → tính giá vốn; công bán → `labor_fee_dong`; chế độ giá bán link / heso / manual (P9.4).
- Tab Nhập vàng / Nhập bạc.

### Cho phép khi

- ADMIN ghi.
- Prefix 2–12 ký tự alphanumeric.
- Brand–category pair **đã liên kết** (UI lọc; RPC/backend có thể reject cặp chưa link).
- `received_qty` > 0; giá vốn integer ≥ 0.
- `goods_status = RECEIVED`.
- Pay mode như case A.

### Công thức giá vốn vàng (P9 — thắng gợi ý P8)

```text
Tiền vàng nhập = TL × (HL/100 hoặc thập phân theo UI) × giá nguyên liệu / chỉ
Tổng tiền nhập (giá vốn) = Tiền vàng nhập + Tiền công nhập
```

Bạc: giá mua / bán **nhập tay**; không autofill bảng giá.

### Hậu quả

- Tạo product/SKU Order (+ trigger active khi có PURCHASE_RECEIVED).
- Ledger `PURCHASE_RECEIVED`.
- Có thể set `price_row_id`, `labor_fee_dong`, `manual_sell_dong`, `invoice_show_labor` (P9/P9.4) qua follow-up actions sau RPC.

### File

- `ReceiveForm.tsx` (nhánh order)
- RPC: `pos_receive_order_purchase`
- Doc: P1-00, P8, P9, P9.4

---

## 4. Case C — Đặt hàng cho kho + nhận sau

### C1. Tạo đơn đặt (có thể chưa nhận hàng)

**UI:** `/inventory/order` — `WarehouseOrderForm`.

**Cho phép:**

- Nhiều dòng SKU catalog đã có.
- `goods_status`: **Chưa nhận** (`NOT_RECEIVED`) hoặc **Đã nhận** (`RECEIVED`).
- Pay: UNPAID / PARTIAL / FULL; expected receive date; note; payment method.
- Giá vốn dòng: `unit_cost_dong_per_chi × weight_chi` hoặc fallback `lastCostDong`.

**Kho:**

- `NOT_RECEIVED` → **không** tăng tồn.
- `RECEIVED` ngay → tăng tồn như nhập catalog (cùng `pos_receive_purchase`).

### C2. Nhận hàng trên phiếu đã `NOT_RECEIVED`

**UI:** Hóa đơn / drawer phiếu nhập — `receiveOrderedStockReceipt`.

**RPC:** `pos_receive_ordered_purchase(p_receipt_id, …)`.

**Cho phép khi:** phiếu còn `NOT_RECEIVED`, chưa hủy.

**Hậu quả:** `goods_status → RECEIVED`, ledger `PURCHASE_RECEIVED` theo received qty trên phiếu.

### File

- `WarehouseOrderForm.tsx`, `OrderPage.tsx`
- `src/modules/invoice/actions.ts` → `receiveOrderedStockReceipt`
- `StockReceiptDrawer.tsx`

---

## 5. Case D — In tem kiêm nhập kho (Order 1 lô)

### Nghiệp vụ

Trên màn In tem: nhập Order (1 item) → tạo SKU + cộng kho + **thanh toán đủ** phiếu → chọn sẵn SKU để in tem. **Không** tự mint MSP.

### UI

- `CombinedReceivePrintPanel` / `LabelReceiveSection` (tuỳ workspace).
- ADMIN only.
- P9 tab vàng/bạc trên combined flow.
- Tuổi vàng optional (≤ 3 decimal, 0 < age ≤ 1000).

### Cho phép khi

- Validate như P1-01: NCC, SL, giá vốn, CASH|TRANSFER only.
- Backend tự `paid = cost × qty` (client không gửi số tiền tự do).
- Idempotent key.

### Không cho phép

- STAFF không thấy section.
- CARD / payment method khác CASH|TRANSFER.
- Tuổi vàng sai format.

### Hậu quả

- Wrap `pos_receive_order_purchase` qua `pos_receive_label_order_purchase`.
- Ghi `products.gold_age` lần đầu (không overwrite trên replay).
- Ledger `PURCHASE_RECEIVED`; chi tiền đủ.

### File

- `src/modules/label-print/receive-actions.ts`
- Migration `20261110163201_label_print_receive_order.sql`
- Doc: `P1-01-RECEIVE-LABEL.md`

---

## 6. Case E — Nhập từ tem draft (P7)

### Nghiệp vụ

Tem đã in/draft (`pos_label_drafts`) → chọn draft → form nhập → tạo SKU/Unit/piece gắn draft → cộng kho **qty = 1** / draft.

### UI

- `/inventory/receive` — `DraftReceivePanel` (phía trên `ReceiveForm`).
- Tab Nhập vàng / Nhập bạc: **user chọn**, không lọc list draft theo tab, không suy luận kim loại từ brand.

### Cho phép khi

- Draft status phù hợp (PRINTED / sẵn sàng nhận — theo RPC).
- ADMIN ghi.
- Brand, category, giá vốn; bạc cần giá bán > 0 nếu yêu cầu hiện POS.
- Payment CASH|TRANSFER.
- Diff cảnh báo nếu sửa lệch snapshot draft (UI).

### Hậu quả

- RPC `pos_receive_label_draft`.
- Draft → `RECEIVED`; gắn `receipt_id` / unit / piece.
- Ledger `PURCHASE_RECEIVED` (+1).
- Follow-up apply sell labor / manual sell / show-labor giống Order.

### File

- `DraftReceivePanel.tsx`, `draft-receive-actions.ts`
- Doc: `P7-00-PRERECEIPT-LABELING.md`, SYSTEM §21.2

---

## 7. Case F — Mua hàng từ khách (catalog / trang sức / melt)

### Nghiệp vụ

Mua vào từ khách hàng (module `purchase`), **không** phải phiếu NCC. Kho chỉ tăng khi **hoàn tất** bước xác nhận hóa đơn / complete buy (SYSTEM §21.1).

### UI

- `/purchase` — workflow tiếp nhận → … → xác nhận HĐ / Phiếu 02 (melt) hoặc complete buy thường.
- Actions: `completeBuy`, `completeBuyMelt`.

### Cho phép khi

- Luồng mua hợp lệ (KH, dòng hàng, giá, quỹ P10 nếu bật).
- Không cộng kho ở bước trước complete.

### Hậu quả kho

- `apply_stock_change(..., 'PURCHASE_RECEIVED', …, 'CUSTOMER_BUY', buy_id, …)`.
- Có thể mint / gắn SKU theo loại dòng (trang sức / sau nấu).
- Void buy đảo tồn nếu đủ điều kiện.

### File

- `src/modules/purchase/**`
- RPC `pos_private.complete_buy` / melt complete (migrations P10/P4)
- Doc: SYSTEM §21.1, `SRS_PURCHASE_Mua_Hang_Tu_Khach.md`

---

## 8. Case G — Mua vàng thị trường

### Nghiệp vụ

Biến thể của mua từ khách: dòng `isMarketGold`, class giá thị trường (2 mã / class), ±300k theo SRS mua khách.

### UI

- `MarketGoldModal` trên `/purchase`.

### Kho

- Cùng path complete buy → `PURCHASE_RECEIVED` + reference `CUSTOMER_BUY` khi complete.
- Không nhập qua `ReceiveForm`.

### File

- `MarketGoldModal.tsx`, purchase actions, market gold migrations

---

## 9. Case H — Điều chỉnh kho tăng (`STOCK_ADJUSTMENT_IN`)

### Nghiệp vụ

Sửa lệch tồn có **lý do**; delta dương → tăng tồn.

### UI

- `/inventory/adjust` — `AdjustWorkspace`.
- Chỉ role được mutate (ADMIN ghi); viewer chỉ xem.

### Cho phép khi

- Chọn SKU; nhập delta ≠ 0; lý do bắt buộc.
- RPC `pos_adjust_stock`.

### Hậu quả

- Ledger `STOCK_ADJUSTMENT_IN` (hoặc `_OUT` nếu âm).
- **Không** tạo `pos_purchase_receipts`.

### File

- `AdjustWorkspace.tsx`, `actions.ts` (`pos_adjust_stock`)

---

## 10. Case I — Kiểm kê duyệt (chênh thừa → điều chỉnh tăng)

### Nghiệp vụ

Phiên kiểm kê: đếm thực tế → submit → **approve** → hệ thống sinh điều chỉnh theo lệch (thừa = IN, thiếu = OUT).

### UI

- `/inventory/count` — `StockCountWorkspace`.
- RPC: `pos_create_stock_count` → `pos_update_stock_count_item` → `pos_submit_stock_count` → `pos_approve_stock_count`.

### Cho phép khi

- Phiên ở trạng thái chờ duyệt; quyền approve đúng role (theo RPC).

### Hậu quả

- Điều chỉnh qua ledger adjustment (không phải phiếu NCC).
- Tham chiếu inbound types khi đối soát ngày: `PURCHASE_RECEIVED`, `STOCK_ADJUSTMENT_IN`, `PREORDER_FULFILL` (count-actions filter — fulfill không phải nhập NCC).

### File

- `count-actions.ts`, `StockCountWorkspace.tsx`

---

## 11. Ma trận so sánh nhanh

| Case | Tạo SKU mới? | Tăng tồn khi nào? | Ledger | Phiếu NCC? | Pay linh hoạt? |
|---|---|---|---|---|---|
| A Catalog | Không | Submit RECEIVED | PURCHASE_RECEIVED | Có | UNPAID/PARTIAL/FULL |
| B Order | Có | Submit | PURCHASE_RECEIVED | Có | như A |
| C1 Đặt chưa nhận | Không | Không | — | Có (NOT_RECEIVED) | như A |
| C2 Nhận phiếu đặt | Không | receive_ordered | PURCHASE_RECEIVED | Cập nhật | đã ghi lúc tạo |
| D Tem kiêm nhập | Có | Submit | PURCHASE_RECEIVED | Có (PAID đủ) | CASH/TRANSFER only |
| E Draft P7 | Có (+ unit/piece) | Submit | PURCHASE_RECEIVED | Có | CASH/TRANSFER |
| F Mua khách | Tùy dòng | Complete buy | PURCHASE_RECEIVED + CUSTOMER_BUY ref | Không (buy) | Quỹ / payable |
| G Market gold | Tùy | Complete buy | như F | Không | như F |
| H Adjust + | Không | Adjust | STOCK_ADJUSTMENT_IN | Không | N/A |
| I Count approve | Không | Approve lệch | ADJUSTMENT_* | Không | N/A |

---

## 12. Biến thể kim loại (P9) — áp trên A/B/D/E

| Tab | Giá vốn | Giá bán gợi ý | Link bảng giá |
|---|---|---|---|
| Nhập vàng | TL × HL × spot + công nhập | link / heso(`board_sell`) / manual (P9.4) | Tùy chọn |
| Nhập bạc | Nhập tay | Nhập tay `manual_sell` | Có thể còn link DB nhưng **không autofill** |

Công nhập ≠ công bán. Checkbox hiện dòng công trên HĐ chọn **lúc nhập** (P9.4) — snapshot, không đổi tổng HĐ.

---

## 13. Đảo / hủy (không phải nhập, nhưng ảnh hưởng tồn đã nhập)

| Thao tác | RPC / action | Hiệu ứng kho |
|---|---|---|
| Đảo phiếu nhập NCC | `pos_void_purchase_receipt` / `reverseStockReceipt` | Ledger đảo (PURCHASE_VOID / tương đương), tồn giảm |
| Hủy mua khách | void buy RPCs | Đảo inbound CUSTOMER_BUY nếu đủ tồn |

---

## 14. Checklist tra cứu khi debug “nhập kho”

1. Xác định **case A–I** từ UI/route.  
2. Xem `goods_status` / buy status trước khi đổ lỗi “không thấy tồn”.  
3. Ledger: filter `PURCHASE_RECEIVED` hoặc `STOCK_ADJUSTMENT_IN` + reference.  
4. Replay: cùng idempotency_key → không cộng lần 2.  
5. Shared DB: đổi schema `pos_skus` / `pos_purchase_*` → impact Website nếu đụng bảng chung (thường thấp hơn `products`/`brands`/`gold_price_rows`).

---

## 15. Nguồn code chính

```text
src/modules/inventory/
  ReceivePage.tsx, ReceiveForm.tsx, DraftReceivePanel.tsx
  WarehouseOrderForm.tsx, AdjustWorkspace.tsx, StockCountWorkspace.tsx
  actions.ts, draft-receive-actions.ts, count-actions.ts
src/modules/label-print/
  receive-actions.ts, CombinedReceivePrintPanel.tsx, LabelReceiveSection.tsx
src/modules/purchase/
  PurchaseWorkspace.tsx, MarketGoldModal.tsx, BuyWorkflowPanel.tsx, actions.ts
src/modules/invoice/
  actions.ts (receiveOrderedStockReceipt, reverseStockReceipt)
  components/StockReceiptDrawer.tsx
docs/SYSTEM_DEVELOPMENT_RULES.md §21*
docs/pos-big-update/P1-01, P7-00, P8-00, P9-00, P9-04
```
