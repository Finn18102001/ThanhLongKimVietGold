# P14-01 — Plan triển khai Mua đổi / Bán đổi (trước khi code)

> Tạo: **2026-12-04** · Trạng thái: **IMPLEMENTATION DONE (pending hard-test)**  
> SRS / quyết định: [`P14-00-BUY-SELL-EXCHANGE-RECEIVE.md`](./P14-00-BUY-SELL-EXCHANGE-RECEIVE.md) (§0 D1–D5, Q1–Q11, U14)  
> Contract: [`../SYSTEM_DEVELOPMENT_RULES.md`](../SYSTEM_DEVELOPMENT_RULES.md) · Backup: [`00-BACKUP-ROLLBACK.md`](./00-BACKUP-ROLLBACK.md)  
> Test case (sau code, **không** hard-test ngay): [`P14-02-TEST-CASES.md`](./P14-02-TEST-CASES.md) — tạo khi Implementation xong; tối đa **500** case.

**Ví dụ outcome đúng:** Tab «Mua đổi» / «Bán đổi» → Modal chỉ SKU cửa hàng (Case F, skip nấu) → 1 RPC atomic tạo phiếu mua + phiếu bán + `exchange_group_id` + IN/OUT + YC \|NET\| (nếu ≠0) → in biên bản + HĐ bán + Phiếu mua/02.

**NOT trong plan này:** Hard-test DevTools; Website; P9 §5; melt/TT; router `/exchange` mới.

**Done (plan):**
- [x] Gate: đủ quyết định để bắt đầu FE/BE/DB
- [x] Phases + thứ tự apply chống xung đột
- [x] File/RPC/DB inventory
- [x] Conflict / regression matrix
- [ ] PO duyệt plan → mới Phase A+
- [ ] Sau Implementation → viết P14-02 (≤500 TC), **chưa** hard-test

---

## 0. Gate: đã đủ bắt đầu chưa?

| Nhóm | Trạng thái |
|------|------------|
| UI entry (D1/D1b) | Đủ |
| P10 ≠ kho (D2) | Đủ |
| Chứng từ + link (Q1=A) | Đủ |
| YC net (Q2=C, Q2b) | Đủ |
| Atomic RPC (Q3=A) | Đủ |
| Phạm vi hàng Case F + cấm TT + skip nấu (Q5/Q11/D4/D5) | Đủ |
| In / void / Flag / nháp (Q7–Q9, U14) | Đủ |
| Audit §17 file-by-file | **Chưa chạy** — làm **Phase 0** trong plan (read-only, 0.5–1 ngày) trước migration |

**Kết luận:** Đủ để **lập plan + Phase 0 Audit + Implementation**. Không đủ bỏ Phase 0 (tránh sửa nhầm chữ ký RPC / điểm OUT Flag ON).

---

## 1. Nguyên tắc chống xung đột

1. **Không** sửa lõi `pos_private.complete_sale` / `complete_buy_melt` để “nhét” exchange — chỉ **RPC mới** gọi helper nội bộ / tái dùng path đã có.
2. **Không** đổi hành vi mua thường / bán thường / YC full thường.
3. Module isolation: UI chỉ `purchase/**` + `pos/**`; YC net qua contract `fund-cash` nếu cần; invoice chỉ metadata link.
4. Migration: 1 chuỗi có thứ tự; mỗi bước backup `tlkv_backup_20261110` theo §3; GRANT §32.1 nếu bảng mới.
5. Server Action: `ActionResult` (§30.1).
6. Flag OFF: **chặn** Đổi (Q9) — không dual-path payment.
7. Apply theo **phase**; merge/commit theo phase; không một PR khổng lồ đụng 4 module cùng lúc nếu có thể tách.

---

## 2. Kiến trúc mục tiêu (đã chốt)

```text
UI (Flag ON only)
  /purchase tab «Mua đổi» ─┐
  /pos     tab «Bán đổi»  ─┴─ full panel + card pick (U14; không Modal)
                              ├─ phía khách: Case F catalog (D4/D5) — cấm TT/melt
                              ├─ phía CH: SKU tồn bán
                              └─ NET = BUY − SELL (Q10)

Submit → public.pos_complete_exchange_* (Q3)
  BEGIN
    tạo pos_buys + lines (skip-melt / complete ngắn Case F)
    tạo pos_sales + lines (path bán AS-IS helpers)
    gắn exchange_group_id hai phía (Q1)
    apply_stock IN CUSTOMER_BUY + OUT SALE
    nếu |NET|>0: 1 YC THU hoặc CHI amount=|NET| (Q2)
    nếu NET=0: không YC (Q2b)
  COMMIT

P10: confirm YC net như hàng đợi hiện tại (không gate kho)
Void: pos_void_exchange → cả cặp; fail nếu IN đã bán tiếp (Q8)
In: biên bản đổi + HĐ bán + Phiếu mua/02; A4 nếu NET≠0 (Q7)
```

---

## 3. Phases (thứ tự bắt buộc)

### Phase 0 — Audit Read-only (§17) — **0 code**

| # | Việc | Output |
|---|------|--------|
| 0.1 | Map điểm IN Case F skip-melt (RPC/fields bắt buộc) | Bảng field + function names |
| 0.2 | Map điểm OUT bán Flag ON (`confirm_gold` / custody) vs Flag OFF | Chốt orchestrator gọi nhánh nào khi Flag ON |
| 0.3 | Map void_buy / void_sale_invoice + đảo YC | Thứ tự khóa; điều kiện đủ tồn |
| 0.4 | Cột có sẵn trên `pos_buys` / `pos_sales` / invoice cho link? | Quyết định: cột mới vs bảng `pos_exchange_groups` |
| 0.5 | Pattern tab/Modal trong PurchaseWorkspace / PosTerminal | File reuse list |
| 0.6 | Gap YC net vs `source_type` buy\|sale hiện tại | Design: YC gắn group hay gắn 1 phía “tiền” |

**Exit:** Checklist §17.6 trong P14-00 §9 đã trả lời bằng bằng chứng file/RPC. PO OK → Phase A.

#### Phase 0 findings (2026-12-04 — bắt đầu Implementation)

| # | Kết luận |
|---|----------|
| 0.1 Skip-melt | `pos_buy_skip_melt` yêu cầu `allow_direct_buy` trên mọi dòng. **Đổi (D5):** RPC exchange **không** bắt `allow_direct_buy` — chỉ cấm market / thiếu `sku_id`; set `skip_melt=true` + complete ngắn. |
| 0.2 OUT Flag ON | Bán thường: OUT lúc `employee_sale_confirm_gold` sau QT. **Đổi (D2+Q3):** OUT **trong** `pos_complete_exchange` (không đợi YC). |
| 0.3 Void | `void_buy` / `void_sale_invoice` riêng → RPC `pos_void_exchange` gọi cả hai + đóng YC net. |
| 0.4 Link | Không có cột sẵn → **`pos_exchange_groups`** + `exchange_group_id` trên `pos_buys` / `pos_sales`. |
| 0.5 YC | `source_type` chỉ `buy`\|`sale`. NET>0 → YC-CHI gắn **buy**; NET<0 → YC-THU gắn **sale**; amount=\|NET\|. |
| 0.6 UI | Tab trong `PurchaseWorkspace` / `PosTerminal`; Modal `shared` UI thuần hoặc copy 2 module. |

---

### Phase A — DB / schema (migration only)

| # | Việc | Ghi chú xung đột |
|---|------|------------------|
| A1 | Snapshot functions sẽ replace → `tlkv_backup_20261110` | Bắt buộc trước ALTER/replace |
| A2 | Bảng hoặc cột link: ưu tiên `exchange_group_id uuid` trên `pos_buys` + `pos_sales` (+ index); hoặc `pos_exchange_groups` nếu Audit cần metadata NET/snapshot | GRANT §32.1 nếu CREATE TABLE |
| A3 | (Tuỳ Audit) cột `is_exchange boolean` / `exchange_role` buy\|sell_side | Không đụng Website tables |
| A4 | Không backfill dữ liệu cũ | — |

**Exit:** Migration apply staging/local-prod theo quy trình team; `42501` không xảy ra.

---

### Phase B — RPC orchestrator + void (BE core)

| # | Việc | Forbidden |
|---|------|-----------|
| B1 | `pos_private.complete_exchange` + `public.pos_complete_exchange` (tên chốt ở Audit) | Sửa signature `pos_complete_sale` / `pos_complete_buy_melt` cho mọi caller |
| B2 | Trong transaction: tạo buy Case F skip-melt + sale lines + stock IN/OUT + YC net | Gọi tuần tự 2 public RPC từ UI |
| B3 | Idempotency: 1 `exchange_idempotency_key` → derive key con | — |
| B4 | Validate: Flag ON; không `is_market_gold`; SKU active catalog; đủ tồn phía bán; giá theo quyền AS-IS | Mở melt / TT |
| B5 | `pos_void_exchange`: void cả cặp; fail rõ nếu SKU IN đã bán tiếp | Void một phía từ UI |
| B6 | Grant execute authenticated (+ service_role nếu pattern hiện có) | Grant anon |

**Exit:** SQL test tay 3 case NET>, <, =0 trong transaction (ghi mã chứng từ để void sau). Chưa UI.

---

### Phase C — Server Actions + types (BE app)

| Module | File dự kiến | Việc |
|--------|--------------|------|
| `purchase` | `actions.ts`, `types.ts`, `query.ts` | `completeExchangeAction` / list by group; filter catalog Case F |
| `pos` | `actions.ts`, `types.ts` | Cùng contract submit từ tab Bán đổi |
| `fund-cash` | chỉ nếu tạo YC cần helper mới | Không đổi confirm full thường |
| `invoice` / form02 | metadata hiển thị group (mỏng) | Không đổi công thức in lõi |

Mọi action: `ActionResult`. Revalidate `ROUTES.purchase` / `ROUTES.pos` / fund.

---

### Phase D — UI FE

| # | Việc |
|---|------|
| D1 | `PurchaseWorkspace`: tab **Mua đổi** (full panel); ẩn khi Flag OFF |
| D2 | `PosTerminal`: tab **Bán đổi** (full panel); ẩn khi Flag OFF |
| D3 | Panel đổi: chọn **card** catalog + 2 phía dòng (SL/giá), TOTAL_BUY/SELL/NET; **không** Modal |
| D4 | Picker: **loại trừ** market gold/silver; chỉ Case F / tồn bán |
| D5 | Submit → 1 action; loading; lỗi RPC map tiếng Việt |
| D6 | Sau OK: mở in biên bản đổi + deep-link/in HĐ bán + Phiếu mua/02; A4 nếu NET≠0 |
| D7 | Nháp = React state only (U14); F5 mất |

**Không** shared business trong `src/shared/**` (chỉ Modal UI thuần nếu copy 2 nơi).

---

### Phase E — In ấn

| # | Việc |
|---|------|
| E1 | Component biên bản đổi (2 bảng + NET) — module `purchase` hoặc `invoice` theo Audit |
| E2 | Reuse HĐ bán / Phiếu mua / Phiếu 02 / YC A4 hiện có |
| E3 | Không ± kho khi in |

---

### Phase F — Docs + test case file (không hard-test)

| # | Việc |
|---|------|
| F1 | Cập nhật P14-00 status “Implementation done (pending hard-test)” |
| F2 | Viết [`P14-02-TEST-CASES.md`](./P14-02-TEST-CASES.md) — **tối đa 500** case, bám SRS + §0 |
| F3 | README dòng P14 |
| F4 | **Dừng** — không DevTools hard-test cho đến khi PO yêu cầu |

---

## 4. File / vùng được phép đụng (khi apply)

| Allowed | Có kiểm soát | Forbidden |
|---------|--------------|-----------|
| `src/modules/purchase/**` | `fund-cash/**` (YC net create) | `src/app/(admin)/exchange/**` |
| `src/modules/pos/**` | `invoice/**`, `form02/**` (metadata/in) | Website / `products` mint |
| `supabase/migrations/*p14*` | — | Sửa P9 §5 / Order NCC |
| `docs/pos-big-update/P14*` | — | Đổi RPC mua/bán thường chữ ký public đang dùng rộng |

---

## 5. Ma trận xung đột / regression

| Rủi ro | Cách tránh |
|--------|------------|
| Bán thường F9 / YC full đổi hành vi | Orchestrator riêng; không patch nhánh không có `exchange_group_id` |
| Mua melt 7 bước bị đụng | Đổi chỉ gọi skip-melt Case F; không mở melt UI |
| Double YC (full + net) | Q2=C: chỉ tạo YC net; assert không tạo 2 YC TOTAL |
| Partial IN không OUT | 1 transaction Q3 |
| Flag OFF lỡ mở Đổi | Gate UI + RPC |
| TT lọt vào đổi | Filter UI + reject server `is_market_gold` |
| Void một phía lệch tồn | Chỉ `pos_void_exchange` trên UI đổi |
| GRANT thiếu | §32.1 cùng migration |

---

## 6. Thứ tự commit đề xuất (sau khi PO duyệt plan)

1. `docs`: P14-01 plan (+ README)  
2. `db`: Phase A migration link  
3. `db`: Phase B RPC complete + void  
4. `app`: Phase C actions/types  
5. `ui`: Phase D tabs + Modal  
6. `print`: Phase E biên bản  
7. `docs`: P14-02 test cases (≤500) — **không** kèm hard-test  

Mỗi commit message nêu phase; dễ revert.

---

## 7. Definition of Done (Implementation — chưa hard-test)

- [ ] Flag ON: tạo đổi NET>, <, =0 đúng YC / không YC  
- [ ] Atomic: không partial tồn  
- [ ] Cấm TT + skip nấu  
- [ ] Void cặp + chặn đã bán tiếp  
- [ ] In đủ Q7  
- [ ] Mua/bán thường regression smoke (manual tối thiểu hoặc checklist TC)  
- [ ] P14-02 đã viết ≤500 case  
- [ ] **Chưa** bắt buộc DevTools hard-test  

---

## 8. Cấu trúc file test case (P14-02) — viết sau Phase F

- Mục tiêu: **400–500** case (không vượt 500).  
- Nhóm gợi ý (số lượng phân bổ khi viết):

| Nhóm | Ước lượng case |
|------|----------------|
| UI tab/Modal/Flag OFF | ~40 |
| Validation SKU/TT/tồn/giá | ~80 |
| NET / YC (>, <, =0, amount) | ~60 |
| Kho IN/OUT / atomic / idempotency | ~70 |
| P10 confirm / reject YC net | ~40 |
| In ấn Q7 | ~40 |
| Void / đã bán tiếp | ~50 |
| QV custody (nếu Flag ON bán) | ~40 |
| Regression mua/bán thường | ~40 |
| Edge quyền / session / double-submit | ~40 |

Mỗi case: ID · precondition · steps · expected · chứng từ cần ghi (nếu có).

---

## 9. Lịch sử

| Ngày | Nội dung |
|------|----------|
| 2026-12-04 | Tạo P14-01 theo yêu cầu PO: đủ gate bắt đầu; plan trước apply; TC file sau code, chưa hard-test. |
