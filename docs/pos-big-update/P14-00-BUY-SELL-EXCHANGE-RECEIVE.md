# P14 — Mua/Bán đổi kiêm nhập kho (đánh giá khả thi + quyết định đã chốt)

> Ghi nhận SRS: **2026-12-02** · Người ghi: agent theo PO  
> Trạng thái: **Implementation done (pending hard-test)** · Plan: [`P14-01`](./P14-01-IMPLEMENTATION-PLAN.md) · TC: [`P14-02`](./P14-02-TEST-CASES.md) (500 case, chưa hard-test)  
> Contract: [`../SYSTEM_DEVELOPMENT_RULES.md`](../SYSTEM_DEVELOPMENT_RULES.md) · Inventory cases: [`../INVENTORY-NHAP-KHO-CASES.md`](../INVENTORY-NHAP-KHO-CASES.md)  
> Liên quan: [`P4-01-BUY-FLOW.md`](./P4-01-BUY-FLOW.md) · [`P4-02-SELL-FLOW.md`](./P4-02-SELL-FLOW.md) · [`P10-01-AS-IS-AND-DECISIONS.md`](./P10-01-AS-IS-AND-DECISIONS.md) · [`P10-03-TWO-STEP-CONFIRM-FLOW.md`](./P10-03-TWO-STEP-CONFIRM-FLOW.md)

**Ràng buộc PO (SRS §17 / §20):** Audit Read-only trước Implementation. **Cấm** code / migration / backfill / đổi RPC / RLS / Production khi chưa có báo cáo Audit + phê duyệt riêng.

**Ví dụ outcome đúng (để PO sửa sớm nếu lệch):** Tab «Mua đổi» / «Bán đổi» (full panel, chọn card) → **1 phiếu mua + 1 phiếu bán** linked `exchange_group_id` → 1 RPC atomic IN+OUT → YC chỉ theo **|NET|** (NET≠0); NET=0 không YC; in biên bản đổi + HĐ bán + Phiếu mua/02 bắt buộc; A4 chỉ khi NET≠0. Kho **không** đợi confirm YC P10 (D2).

**NOT trong giai đoạn note này:** Implementation UI/RPC; router `/exchange` mới; đổi luồng mua/bán thường; mở quyền mới khi chưa Audit.

**Done checklist (giai đoạn note):**
- [x] Đánh giá khả thi + % impact / % hoàn thành từ base hiện có
- [x] Phân loại SRS: đã clear / chưa clear (impact lớn)
- [x] Câu hỏi PO đủ context + solution đề xuất (ít code, tái sử dụng)
- [x] PO chốt UI tab+Modal (không router mới) + P10 ≠ nhập kho (2026-12-02)
- [x] PO chốt Q1–Q11 + U14 (2026-12-04) — **không còn câu hỏi mở trong nhóm này**
- [ ] Audit Read-only đầy đủ §17 (file/RPC/mapping) — **chưa** (bước kế tiếp)
- [ ] Implementation — **chưa được phép**

---

## 0. Quyết định PO đã chốt

### 0.1 UI / P10 / tem (2026-12-02)

| ID | Quyết định | Hệ quả kỹ thuật |
|----|------------|-----------------|
| **D1 — UI** | Dựa template có sẵn; thêm **1 tab** trong **Mua vào** và **Bán hàng**; **không** tạo router/menu module mới. Tab Đổi = **full panel** (chọn card catalog + dòng đối trừ), **không** Modal/popup. **Đơn hàng, Phiếu mua** (và luồng HĐ bán tương ứng) **vẫn dùng bình thường**. | Allowed: `src/modules/purchase/**`, `src/modules/pos/**`. Forbidden: `src/app/(admin)/exchange/**`, module `exchange` riêng, route mới, Modal làm màn đổi. |
| **D1b — Tên tab (chốt nhãn)** | **Mua vào** → tab **«Mua đổi»** (đầy đủ: *Mua đổi kiêm nhập kho*). **Bán hàng** → tab **«Bán đổi»** (đầy đủ: *Bán đổi kiêm nhập kho*). | Nhãn ngắn trên tab; `aria-label` / tiêu đề panel dùng tên đầy đủ. |
| **D2 — P10 vs kho** | P10 chỉ lo **YC xác nhận thu/chi**. **Không** dùng P10 làm điều kiện nhập kho. **Nhập/xuất kho** theo complete mua (Case F) / complete bán (SALE) trong orchestrator (Q3) — tách bạch quỹ tiền. | Không thiết kế “QV confirm → mới IN kho đổi”. Không chặn IN/OUT vì YC chưa confirm **ngoài** rule AS-IS từng nhánh. |
| **D3 — Lịch sử in tem** | Chỉ **lưu** và cho **in lại** các tem đã **in thành công**. In **không thành công** → **không** ghi vào lịch sử. | **Đã code 2026-12-02:** `printLabelNodes` → confirm thành công → mới `recordLabelPrint`. In tem **không** đổi tồn. |

### 0.2 Q1–Q11 + U14 (chốt chính thức 2026-12-04)

| Câu | Quyết định cuối cùng | Trạng thái |
|-----|----------------------|------------|
| **Q1** | **1 phiếu mua + 1 phiếu bán thật**, liên kết `exchange_group_id` | **Đã chốt A** |
| **Q2** | Tạo YC theo phần **NET thực tế** cần thu/chi (không 2 YC full; không YC đủ TOTAL_BUY/TOTAL_SELL) | **Đã chốt C** |
| **Q2b** | **NET = 0:** không tạo YC 0đ; hai chứng từ mua+bán vẫn hoàn tất | **Đã chốt** |
| **Q3** | **Một RPC / một transaction** nguyên tử cho cả mua, bán và tồn kho (IN+OUT) | **Đã chốt A** |
| **Q5** | Chỉ nhận hàng phía khách theo **Case F** (skip-melt / catalog sẵn) | **Đã chốt** |
| **Q7** | In đủ chứng từ bắt buộc theo bảng §0.3; phiếu YC A4 chỉ khi NET ≠ 0 | **Đã chốt** |
| **Q8** | Hủy **đồng thời** cả mua và bán; **chặn** nếu hàng nhập đã bán tiếp | **Đã chốt** |
| **Q9** | `employee_fund` **OFF** → **vẫn dùng Đổi**; tiền \|NET\| như mua/bán Flag OFF (ghi `pos_*_payments` → CASH-001/BANK); **không** YC; **không** custody QV. Flag ON giữ YC \|NET\| + custody như hiện tại | **Đã chốt lại 2026-12-05** |
| **Q10** | `NET = TOTAL_BUY − TOTAL_SELL` (một công thức canonical) | **Đã chốt** |
| **Q11** | Chỉ SKU **catalog đang bán / Case F** (không mint mã mới; không vàng TT phase 1) | **Đã chốt** |
| **U14** | Dữ liệu trước xác nhận chỉ lưu trong **UI state** (không draft DB / hold bán) | **Đã chốt** |

### 0.2b Phạm vi hàng & path mua (bổ sung PO 2026-12-04)

| ID | Quyết định | Hệ quả |
|----|------------|--------|
| **D4 — Chỉ hàng cửa hàng** | Feature Đổi **chỉ** dùng SP/SKU **của cửa hàng** (catalog đang bán). **Cấm** giao dịch **vàng thị trường / bạc thị trường** trên Mua đổi / Bán đổi. | UI không hiện / không chọn dòng TT; server reject `is_market_gold` / market class. Khớp và siết **Q11**. |
| **D5 — Skip nấu (Case F ngắn)** | Path mua phía khách giao = **bỏ qua bước nấu** (tương đương skip-melt / complete ngắn Case F). Lý do nghiệp vụ: hàng khách **đã mua tại cửa hàng** đem đổi / nhập lại / mua–bán thêm — **không** phải hàng ngoài cửa hàng cần nấu/melt 1–7. | Orchestrator gọi path catalog Case F; **không** mở melt drawer / cam kết nấu / KL sau nấu. Khớp và siết **Q5**. |

### 0.3 Quy tắc chứng từ in (Q7)

Sau khi giao dịch đổi hoàn tất:

| Chứng từ | Yêu cầu |
|----------|---------|
| Biên bản đổi — 2 bảng sản phẩm + NET | **Bắt buộc** |
| Hóa đơn bán | **Bắt buộc** |
| Phiếu mua / Phiếu 02 | **Bắt buộc** |
| Phiếu yêu cầu thu/chi A4 | **Chỉ khi NET ≠ 0** |

### 0.4 Công thức NET (Q10 / Q2 / Q2b)

```text
NET = TOTAL_BUY − TOTAL_SELL
```

| NET | Nghĩa tiền | YC |
|-----|------------|-----|
| **> 0** | Cửa hàng trả tiền cho khách | YC-CHI amount = \|NET\| |
| **< 0** | Khách trả tiền cho cửa hàng | YC-THU amount = \|NET\| |
| **= 0** | Không phát sinh thanh toán chênh lệch | **Không** tạo YC |

---

## 1. Tóm tắt đánh giá khả thi

| Câu hỏi | Kết luận ngắn |
|---------|----------------|
| SRS có khả thi trên hệ thống hiện tại? | **Có — khả thi cao nếu làm theo hướng composition** (1 phiếu mua + 1 phiếu bán liên kết), **không** xây nghiệp vụ tiền/kho thứ hai. |
| Đây là UI/UX mới? | **Có nhưng mỏng:** tab trên Mua/Bán + Modal đối trừ (D1). Không màn/route riêng. Giá / YC / Đơn hàng / Phiếu mua **reuse**. |
| Rủi ro chính? | **Orchestration + atomicity** hai chiều IN/OUT + link chứng từ + **void đồng bộ**. P10 chỉ ảnh hưởng **tiền/YC**, không phải cổng nhập kho (D2). |
| Có blocker kiến trúc? | **Không.** D1/D2 + **Q1–Q11/U14 đã chốt 2026-12-04**. Blocker còn lại: **Audit §17** + phê duyệt Implementation. |

### 1.1 % Impact (ước lượng kỹ thuật)

| Hạng mục | % / mức | Ý nghĩa |
|----------|---------|---------|
| **Impact bề mặt code** (file/module phải đụng) | **~30–40%** (giảm nhờ D1: tab+Modal, không router mới) | Đụng `purchase` + `pos` UI; Modal reuse picker/pricing; backend link + atomicity vẫn là phần nặng. |
| **Impact rủi ro dữ liệu** (kho + quỹ + void) | **Cao (~70–80% rủi ro nằm ở đây)** | Một lỗi partial → lệch tồn hoặc lệch QT dù UI đẹp. |
| **Impact regression mua/bán thường** | **Trung bình–Cao nếu sửa thẳng RPC cũ** | Solution khuyến nghị: **không** nhét exchange vào `complete_sale`/`complete_buy` trừ khi có cờ/orchestrator riêng — giảm regression. |
| **Impact Website / bảng chung** | **Thấp** (nếu chỉ Case F SKU có sẵn + không mint SKU mới) | Tránh đụng `products`/`brands`/`gold_price_rows`. |

> Đọc “impact 35–45%” = **khối lượng thay đổi mới**; **không** có nghĩa “an toàn 55%”. Quyết định Q1–Q11/U14 đã chốt; rủi ro còn ở Audit/implement atomicity + YC net.

### 1.2 % khả năng hoàn thành 100% Acceptance (SRS §19) từ base hiện có

| Giả định | % hoàn thành AC |
|----------|-----------------|
| **Chỉ reuse nguyên trạng**, gọi tuần tự `completeBuy` + `completeSale` từ UI, không orchestrator DB, không link chứng từ | **~25–35%** | UI đối trừ làm được; **fail** AC nhất quán kho, idempotency, void, YC net, biên bản liên kết. |
| **Sau Audit + PO trả §5 + thin orchestrator RPC** (1 transaction Postgres: tạo/link buy+sale + NET YC + IN/OUT cùng commit) | **~70–80%** AC kỹ thuật | Còn lại: biên bản in, edge melt/đá/tem, hard-test void, Flag OFF/ON. |
| **Hoàn thành 100% AC vận hành (gồm void/return/tem/quyền/Flag OFF)** | **~45–55% hôm nay** → **~85–90% sau 1 vòng Audit + chốt §5 + Phase 1–4** | Không cam kết 100% trước khi Audit §17 và hard-test P10 Flag ON. |

**Tái sử dụng ước lượng (building blocks):**

| Building block | Sẵn sàng reuse? | Ghi chú AS-IS |
|----------------|-----------------|---------------|
| Multi-line buy (`pos_buy_items`) | Có | Case F + market + đá (P4) |
| Multi-line sale (`pos_sale_items`) | Có | POS cart + charges |
| Giá mua/bán + exception ±300k/chỉ | Có | Không tạo quyền sửa giá mới |
| Stock IN Case F | Có | `PURCHASE_RECEIVED` + ref `CUSTOMER_BUY` lúc complete |
| Stock OUT bán | Có | Theo AS-IS bán (Flag OFF complete / Flag ON confirm_gold nếu đang vậy) — **độc lập ý nghĩa “nhập kho”** (D2) |
| YC-THU / YC-CHI | Có, **riêng lẻ** hôm nay | **Đổi (Q2=C):** chỉ 1 YC theo \|NET\|; NET=0 không YC. Confirm vẫn qua P10; **không** gate kho (D2) |
| Quỹ vàng / YC P10 | Có | Chỉ xác nhận tiền/vàng quỹ; **không** gate nhập kho đổi (D2) |
| In tem | Có | Label-print / buy label paths — không hệ tem mới |
| Link buy↔sale / `exchange_group_id` | **Chưa có** | **Q1=A đã chốt** — cần migration/cột link |
| Atomic dual IN+OUT một commit | **Chưa có** | **Q3=A đã chốt** — RPC orchestrator mới |
| Void đồng bộ hai phía | **Chưa có** | **Q8 đã chốt** — `pos_void_exchange` (cả cặp; fail nếu IN đã bán tiếp) |

---

## 2. AS-IS nhanh (để map SRS — chưa thay Audit §17 đầy đủ)

### 2.1 Mua vào

- UI: `src/modules/purchase/**` (`PurchaseWorkspace`, melt drawer, Case F catalog).
- Complete: `pos_complete_buy` / `pos_complete_buy_melt` → kho IN khi complete (SYSTEM §21.1, Case F).
- Flag ON: YC-CHI trước hoàn tất Phiếu 02; hủy trước YC không đảo kho.

### 2.2 Bán ra

- UI: `src/modules/pos/**` (`PosTerminal`, cart, charges).
- Complete: `pos_complete_sale` → Flag OFF payment+OUT; Flag ON YC-THU + custody / OUT khi QV confirm gold.

### 2.3 Quỹ (P10) — đã chốt tách với kho (D2)

- P10 = hàng đợi **YC thu/chi** + xác nhận quỹ gắn chứng từ mua/bán.
- **Không** diễn giải P10 như bước “nhập kho” / điều kiện tăng tồn.
- Đổi hàng: YC vẫn confirm **như mua/bán bình thường**; tồn vẫn qua `apply_stock_change` tại complete mua/bán (Case F / SALE).
- YC đổi = theo \|NET\| (Q2=C); NET=0 không YC (Q2b) — **không** đồng nghĩa gắn kho vào QT.

### 2.4 Hệ quả cho đổi hàng

- **UI (D1):** tab trên Mua vào / Bán hàng + Modal; chứng từ vận hành vẫn là Đơn hàng / Phiếu mua / HĐ bán.
- **Kho:** vẫn cần chống partial IN/OUT khi một giao dịch đổi tạo cả hai phía (Q3). Điểm ghi kho = điểm complete **của từng nghiệp vụ mua/bán đã có**, không phải “sau khi QT bấm YC”.
- **Không** thiết kế pipeline “đợi P10 rồi mới nhập kho đổi”.

---

## 3. Phân loại SRS — đã clear

| # | Nội dung đã clear | Nguồn |
|---|-------------------|--------|
| C1 | Hai chế độ: Mua đổi / Bán đổi; không thay mua/bán thường | SRS §1–2, §6.1 |
| C2 | Khách giao = giá mua hệ thống; cửa hàng giao = giá bán hệ thống; sửa theo quyền hiện tại | SRS §3.1 |
| C3 | `NET_AMOUNT = TOTAL_BUY − TOTAL_SELL` (cửa hàng trả khách nếu >0; khách trả nếu <0) | SRS §3.2 |
| C4 | Nhiều SKU hai phía; không bắt hai tổng bằng nhau | SRS §3.2, §6.2 |
| C5 | Không UPDATE stock từ UI; chỉ business event + ledger | SRS §5.1 G1, SYSTEM §9/§11 |
| C6 | Khách giao catalog = Case F; không cộng tồn trước complete | SRS §5.3, INVENTORY Case F |
| C7 | Cửa hàng giao: check tồn; OUT theo rule bán hiện tại | SRS §5.4–5.5 |
| C8 | Timeline tồn: chọn/giỏ/nháp/chờ QT một phần = 0; chỉ complete hợp lệ mới IN/OUT | SRS §5.6 |
| C9 | Không mint SKU mới chỉ vì đổi; tem reuse luồng hiện có; in tem ≠ tăng tồn | SRS §2.3, §10 |
| C10 | Không đổi công thức giá vàng/bạc/đá/công/hệ số; không đổi NCC/Order/quyền nếu chưa Audit | SRS §2.3 |
| C11 | Tiền integer VND; snapshot giá trên chứng từ | SRS §3.1, Rule 7 |
| C12 | Void/return không invent rule mới trước Audit | SRS §14 |
| C13 | Implementation sau Audit + duyệt; Phase 1 logic → UI → confirm → verify | SRS §17–18 |
| C14 | UI = tab trong Mua vào / Bán hàng + Modal; **không** router/module route mới; Đơn hàng & Phiếu mua dùng bình thường | PO D1 2026-12-02 |
| C15 | P10 chỉ YC xác nhận mua/bán (thu/chi); **nhập kho không thuộc P10**; YC confirm như bthg | PO D2 2026-12-02 |
| C16 | Tên tab: **Mua đổi** / **Bán đổi** (đầy đủ …kiêm nhập kho) | PO D1b 2026-12-02 |
| C17 | Lịch sử tem: chỉ bản in **thành công**; fail không lưu; reprint chỉ từ lịch sử thành công | PO D3 2026-12-02 |

---

## 4. Phân loại SRS — điểm từng mở → đã chốt (2026-12-04)

| # | Điểm | Chốt |
|---|------|------|
| U1 / U15 | 1 vs 2 chứng từ / composition | **Q1=A:** 1 mua + 1 bán + `exchange_group_id` |
| U2 / U8 | YC full vs net; NET=0 | **Q2=C** YC theo \|NET\|; **Q2b** NET=0 không YC |
| U3 / U12 | Atomic IN+OUT + idempotency | **Q3=A** 1 RPC/transaction; 1 `exchange_idempotency_key` (derive key con) |
| U4 | Melt vs Case F | **Q5:** chỉ Case F |
| U5 | Bộ chứng từ in | **Q7** + §0.3 |
| U6 | Router mới | **D1** (2026-12-02) |
| U7 | Flag OFF | **Q9 (2026-12-05):** vẫn Đổi; settle \|NET\| AS-IS; không YC/custody |
| U9 | Dấu NET UI | **Q10:** canonical BUY−SELL |
| U10 | TT / ngoài catalog | **Q11:** chỉ Case F catalog đang bán |
| U11 | Void | **Q8:** void cả cặp; chặn nếu IN đã bán tiếp |
| U13 | QV = cổng kho? | **D2:** không |
| U14 | Nháp Modal | **U14:** chỉ UI state |

---

## 5. Nhật ký câu hỏi → quyết định (không còn mở)

> Lịch sử hỏi A/B/C giữ để Audit; **quyết định cuối** ở §0.2–§0.4. Không hỏi lại trừ khi PO đổi.

| Câu | Đã chốt |
|-----|---------|
| **Q1** | **A** — 1 phiếu mua + 1 phiếu bán + `exchange_group_id` |
| **Q2** | **C** — YC theo \|NET\| thực thu/chi (không 2 YC full TOTAL) |
| **Q2b** | NET=0 → không YC 0đ; 2 chứng từ vẫn hoàn tất |
| **Q3** | **A** — 1 RPC/transaction mua+bán+kho |
| **Q4** | **D2** (2026-12-02) — P10 ≠ cổng nhập kho |
| **Q5** | Chỉ Case F |
| **Q6** | **D1** (2026-12-02) — tab + Modal; không router |
| **Q7** | §0.3 — biên bản + HĐ bán + Phiếu mua/02 bắt buộc; A4 khi NET≠0 |
| **Q8** | Void đồng thời cả cặp; chặn nếu hàng nhập đã bán tiếp |
| **Q9** | Flag OFF → vẫn Đổi; settle \|NET\| AS-IS mua/bán (không YC, không custody). Flag ON → YC \|NET\| + custody |
| **Q10** | `NET = TOTAL_BUY − TOTAL_SELL` |
| **Q11** | Chỉ SKU catalog đang bán / Case F |
| **U14** | Nháp chỉ UI state |

---

## 6. Solution kiến trúc (đã gắn D1/D2 + Q1–Q11/U14)

```text
[/purchase hoặc /pos — tab «Mua đổi» / «Bán đổi»]
  ├─ Modal (UI state only — U14) → Case F SKU (Q5/Q11)
  ├─ Hiển thị TOTAL_BUY, TOTAL_SELL, NET = BUY − SELL (Q10)
  └─ Submit → RPC pos_complete_exchange_* (Q3=A)
       ├─ 1 phiếu mua + 1 phiếu bán + exchange_group_id (Q1=A)
       ├─ IN Case F + OUT SALE cùng transaction
       └─ Nếu |NET|>0: tạo 1 YC-THU hoặc YC-CHI amount=|NET| (Q2=C)
          Nếu NET=0: không YC (Q2b)

[P10 — chỉ tiền (D2)]
  └─ Confirm YC NET (khi có) như hàng đợi hiện tại — không gate kho

[In sau hoàn tất (Q7)]
  ├─ Bắt buộc: biên bản đổi + HĐ bán + Phiếu mua/Phiếu 02
  └─ A4 YC: chỉ khi NET ≠ 0

[Void (Q8)]
  └─ pos_void_exchange → cả cặp; fail nếu SKU IN đã bán tiếp

[Flag (Q9 — 2026-12-05)]
  ├─ OFF → tab Đổi hiện; RPC không chặn; |NET| → payment AS-IS (không YC); OUT kho CH, không custody
  └─ ON → YC |NET| + custody QV như trước
```

**Nguyên tắc implement:**

1. **Không** router/module page mới (D1).
2. **Không** copy công thức giá — helper/RPC hiện có.
3. **Không** `UPDATE pos_inventory_stock` từ UI/Action.
4. **Không** gắn nhập kho vào confirm YC P10 (D2).
5. **Không** sửa hành vi mua/bán thường trừ hook mỏng `exchange_group_id` + orchestrator được review.
6. YC đổi = **net only** (Q2=C) — khác mua/bán thường (full); không tạo 2 YC full cho cùng một lần đổi.
7. Server Action: `ActionResult` (§30.1). Migration: GRANT §32.1 + backup §3.

---

## 7. Impact analysis (khi triển khai theo đề xuất)

| Vùng | Mức | Ghi chú |
|------|-----|---------|
| `pos` / `purchase` UI | TB | Tab + Modal trên workspace hiện có (D1); regression tab thường |
| RPC `complete_sale` / `complete_buy` | TB nếu chỉ đọc helpers; **Cao** nếu sửa lõi | Ưu tiên function mới gọi private helpers |
| `apply_stock_change` | Thấp | Reuse; atomicity hai phía (Q3) |
| Quỹ tiền YC (P10) | TB–Cao | YC net \|NET\| (Q2=C); confirm P10; **không** đổi nghĩa nhập kho (D2) |
| Quỹ vàng / QV | Thấp–TB (theo D2) | Không thiết kế QV = cổng nhập kho đổi |
| Invoice / Form02 / reporting | TB–Cao | Cột loại nghiệp vụ / group id |
| Label-print | Thấp | Reuse |
| Website | Thấp | Không mint SP mới phase 1 |
| Void/return | Cao | Cần RPC nhóm |

---

## 8. Kế hoạch kiểm thử (sau Implementation — chưa chạy)

Bám SRS §18 Phase 4 + thêm:

- [ ] Flag ON: NET>0 → YC-CHI \|NET\|; NET<0 → YC-THU \|NET\|; NET=0 → **không** YC
- [ ] Flag OFF: tab Đổi hiện; settle |NET| AS-IS; không YC/custody (Q9 2026-12-05)
- [ ] Nhiều SKU hai phía Case F; chặn thiếu tồn; chặn TT / ngoài catalog
- [ ] Kill RPC giữa chừng (simulate) → **0** lệch tồn/tiền (Q3)
- [ ] Double-submit cùng `exchange_idempotency_key`
- [ ] Void exchange cả cặp; void khi SKU IN đã bán tiếp → fail
- [ ] In: biên bản + HĐ bán + Phiếu mua/02; A4 chỉ NET≠0
- [ ] Nháp Modal mất khi F5 (U14 UI state)
- [ ] Regression: bán thường + mua thường + YC F9 không đổi
- [ ] Ghi mã chứng từ test để void

---

## 9. Việc chưa đủ bằng chứng (cần Audit Read-only tiếp)

1. Điểm OUT/IN AS-IS từng nhánh (để orchestrator Q3 khớp, **không** nhầm với confirm YC — D2).
2. Buy skip-melt vs melt: field bắt buộc Case F trên UI hiện tại.
3. Void buy/sale đảo YC + stock — thứ tự khóa dòng.
4. Có cột/metadata nào trên invoice/buy có thể mang `exchange_group_id` không cần bảng mới.
5. Quyền role tạo buy + sale trong cùng session (tab đổi).
6. Pattern Modal/tab sẵn trong `PurchaseWorkspace` / `PosTerminal` để reuse (D1).
7. Báo cáo Excel / DS hóa đơn khi 2 chứng từ linked.
8. Nháp Modal (U14) gắn Đơn hàng / Phiếu mua thế nào.

**Audit deliverable** (khi PO bật): đúng checklist SRS §17.6 (sơ đồ, file, RPC, mapping, reuse vs gap, rủi ro, atomicity, test, unknown). Vẫn **read-only**.

---

## 10. Logic cũ phải giữ nguyên (regression)

- Mua thường / bán thường: giá, validation, YC, kho timing AS-IS.
- Case F / CUSTOMER_BUY; SALE ledger; không UPDATE stock UI.
- P10: YC thu/chi confirm như hiện tại; **không** biến P10 thành cổng nhập kho (D2).
- Đơn hàng / Phiếu mua / HĐ bán tiếp tục là chứng từ vận hành (D1).
- P9/P9.4 công thức; P13 chưa code — không trộn scope.
- Integer VND; ActionResult; GRANT §32.1 khi có bảng mới.

---

## 11. Module boundary (đã chốt D1)

| | |
|--|--|
| **Allowed (khi được code)** | `src/modules/purchase/**` (tab + Modal đổi), `src/modules/pos/**` (tab + Modal đổi), migrations link/orchestrator nếu cần, docs P14 |
| **Có thể đụng có kiểm soát** | `fund-*` tạo/confirm YC net (Q2=C); `invoice` metadata/`exchange_group_id` — qua contract |
| **Forbidden** | Router/page `exchange` mới; module folder `exchange` như app route; sửa công thức giá; mở quyền ADMIN-only; Website catalog; Order/NCC; P9 §5; gắn nhập kho vào confirm YC P10 |

---

## 12. Lịch sử thay đổi

| Ngày | Nội dung |
|------|----------|
| 2026-12-02 | Tạo P14: feasibility + % impact/~% complete; clear vs unclear; Q1–Q11 + solution composition (link buy+sale + orchestrator + YC net). **Chưa Audit đầy đủ §17. Chưa code.** Gắn README. |
| 2026-12-02 | **PO D1:** tab trong Mua/Bán + Modal; không router mới; Đơn hàng/Phiếu mua dùng bthg. **PO D2:** P10 chỉ YC mua/bán; nhập kho không thuộc P10; YC confirm như bthg. Cập nhật C14–C15, Q4/Q6 CHỐT, §6 kiến trúc, boundary. |
| 2026-12-02 | **D1b** tên tab **Mua đổi** / **Bán đổi**. **D3** lịch sử in tem chỉ lưu bản in thành công (gap AS-IS ghi log trước print). Vẫn **chưa code** P14. |
| 2026-12-02 | **D3 implemented** (label-print): in trước → confirm thành công → mới ghi lịch sử (SKU + draft). Product CRUD: Giá bán `DongInput` format; link = không sửa tay. |
| 2026-12-04 | **PO chốt Q1–Q11 + U14** (bảng §0.2–§0.4): Q1=A; Q2=C + Q2b; Q3=A; Q5 Case F; Q7 bộ in; Q8 void cặp; Q9 Flag OFF chặn; Q10 NET=BUY−SELL; Q11 Case F; U14 UI state. **Không còn câu hỏi mở** nhóm này. Bước kế: Audit §17. **Chưa code** Đổi. |
| 2026-12-04 | **D4/D5:** chỉ SP cửa hàng (cấm vàng/bạc TT); path mua = **skip nấu** (Case F ngắn) vì hàng đã mua tại CH đem đổi — không melt 1–7. |
| 2026-12-05 | **Q9 đổi:** Flag OFF vẫn dùng Đổi; settle \|NET\| như mua/bán Flag OFF (payment → quỹ CH); không YC; không custody. Flag ON giữ YC + custody. |
| 2026-12-05 | **Code:** migration `20261205150000_p14_exchange_flag_off_asis_settle` applied Production; UI tab Mua đổi / Bán đổi luôn hiện (không còn gate `employeeFundEnabled`). |
