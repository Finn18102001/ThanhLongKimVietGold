# P14 — Mua/Bán đổi kiêm nhập kho (đánh giá khả thi + open questions)

> Ghi nhận SRS: **2026-12-02** · Người ghi: agent theo PO  
> Trạng thái: **SRS tổng hợp + feasibility note — chưa Audit code đầy đủ §17, chưa Implementation**  
> Contract: [`../SYSTEM_DEVELOPMENT_RULES.md`](../SYSTEM_DEVELOPMENT_RULES.md) · Inventory cases: [`../INVENTORY-NHAP-KHO-CASES.md`](../INVENTORY-NHAP-KHO-CASES.md)  
> Liên quan: [`P4-01-BUY-FLOW.md`](./P4-01-BUY-FLOW.md) · [`P4-02-SELL-FLOW.md`](./P4-02-SELL-FLOW.md) · [`P10-01-AS-IS-AND-DECISIONS.md`](./P10-01-AS-IS-AND-DECISIONS.md) · [`P10-03-TWO-STEP-CONFIRM-FLOW.md`](./P10-03-TWO-STEP-CONFIRM-FLOW.md)

**Ràng buộc PO (SRS §17 / §20):** Audit Read-only trước Implementation. **Cấm** code / migration / backfill / đổi RPC / RLS / Production khi chưa có báo cáo Audit + phê duyệt riêng.

**Ví dụ outcome đúng (để PO sửa sớm nếu lệch):** Trên `/purchase` hoặc `/pos` bật tab «Đổi kiêm nhập kho» → Modal chọn SKU phía còn lại → vẫn tạo/ dùng **Đơn hàng / Phiếu mua (và HĐ bán)** như nghiệp vụ thường; YC thu/chi xác nhận **như P10 hiện tại**; kho IN/OUT theo điểm complete mua/bán (Case F / SALE) — **không** gắn nhập kho vào bước xác nhận YC P10.

**NOT trong giai đoạn note này:** Implementation UI/RPC; router `/exchange` mới; đổi luồng mua/bán thường; mở quyền mới; tạo ledger type mới nếu chưa Audit chứng minh cần.

**Done checklist (giai đoạn note):**
- [x] Đánh giá khả thi + % impact / % hoàn thành từ base hiện có
- [x] Phân loại SRS: đã clear / chưa clear (impact lớn)
- [x] Câu hỏi PO đủ context + solution đề xuất (ít code, tái sử dụng)
- [x] PO chốt UI tab+Modal (không router mới) + P10 ≠ nhập kho (2026-12-02)
- [ ] Audit Read-only đầy đủ §17 (file/RPC/mapping) — **chưa** (bước kế tiếp; còn mở Q còn lại §5)
- [ ] Implementation — **chưa được phép**

---

## 0. Quyết định PO đã chốt (2026-12-02)

| ID | Quyết định | Hệ quả kỹ thuật |
|----|------------|-----------------|
| **D1 — UI** | Dựa template có sẵn; thêm **1 tab** trong **Mua vào** và **Bán hàng**; **không** tạo router/menu module mới. Phần khác biệt = **Modal Dialog** chọn/điền thông tin đổi (SKU phía đối trừ, SL, giá…). **Đơn hàng, Phiếu mua** (và luồng HĐ bán tương ứng) **vẫn dùng bình thường** cho req này. | Allowed: `src/modules/purchase/**`, `src/modules/pos/**` (+ shared UI nhỏ nếu đã có pattern Modal). Forbidden: `src/app/(admin)/exchange/**`, module `exchange` riêng, route mới. |
| **D1b — Tên tab (chốt nhãn)** | **Mua vào** → tab **«Mua đổi»** (đầy đủ: *Mua đổi kiêm nhập kho*). **Bán hàng** → tab **«Bán đổi»** (đầy đủ: *Bán đổi kiêm nhập kho*). | Dùng nhãn ngắn trên tab; tooltip/`aria-label` / tiêu đề Modal dùng tên đầy đủ. Không đặt tên tab khác trừ khi PO đổi D1b. |
| **D2 — P10 vs kho** | P10 chỉ lo **YC xác nhận thu/chi** gắn mua/bán (vàng/tiền theo quỹ). **Không** dùng P10 làm điều kiện nhập kho. YC vẫn confirm như nghiệp vụ mua/bán thường. **Nhập/xuất kho** theo rule complete mua (Case F) / complete bán (SALE) hiện có — tách bạch quỹ tiền. | Không thiết kế “QV confirm → mới IN kho đổi”. Không chặn IN/OUT vì YC chưa confirm **ngoài** rule AS-IS từng nhánh mua/bán đã có. Atomicity IN+OUT vẫn cần (Q3) nhưng **không** gắn pipeline kho vào confirm YC. |
| **D3 — Lịch sử in tem** | Chỉ **lưu** và cho **in lại** các tem đã **in thành công**. In **không thành công** → **không** ghi vào lịch sử. | **Đã code 2026-12-02:** `printLabelNodes` → Promise/`afterprint`; rồi `confirm` thành công; **mới** `recordLabelPrint` / draft print log. Hủy confirm hoặc không mở dialog → không ghi lịch sử. In tem vẫn **không** đổi tồn. |

---

## 1. Tóm tắt đánh giá khả thi

| Câu hỏi | Kết luận ngắn |
|---------|----------------|
| SRS có khả thi trên hệ thống hiện tại? | **Có — khả thi cao nếu làm theo hướng composition** (1 phiếu mua + 1 phiếu bán liên kết), **không** xây nghiệp vụ tiền/kho thứ hai. |
| Đây là UI/UX mới? | **Có nhưng mỏng:** tab trên Mua/Bán + Modal đối trừ (D1). Không màn/route riêng. Giá / YC / Đơn hàng / Phiếu mua **reuse**. |
| Rủi ro chính? | **Orchestration + atomicity** hai chiều IN/OUT + link chứng từ + **void đồng bộ**. P10 chỉ ảnh hưởng **tiền/YC**, không phải cổng nhập kho (D2). |
| Có blocker kiến trúc? | **Không.** UI entry + P10≠kho đã chốt (D1/D2). Còn blocker quyết định: mô hình chứng từ, YC net vs full, melt path — xem §5. |

### 1.1 % Impact (ước lượng kỹ thuật)

| Hạng mục | % / mức | Ý nghĩa |
|----------|---------|---------|
| **Impact bề mặt code** (file/module phải đụng) | **~30–40%** (giảm nhờ D1: tab+Modal, không router mới) | Đụng `purchase` + `pos` UI; Modal reuse picker/pricing; backend link + atomicity vẫn là phần nặng. |
| **Impact rủi ro dữ liệu** (kho + quỹ + void) | **Cao (~70–80% rủi ro nằm ở đây)** | Một lỗi partial → lệch tồn hoặc lệch QT dù UI đẹp. |
| **Impact regression mua/bán thường** | **Trung bình–Cao nếu sửa thẳng RPC cũ** | Solution khuyến nghị: **không** nhét exchange vào `complete_sale`/`complete_buy` trừ khi có cờ/orchestrator riêng — giảm regression. |
| **Impact Website / bảng chung** | **Thấp** (nếu chỉ Case F SKU có sẵn + không mint SKU mới) | Tránh đụng `products`/`brands`/`gold_price_rows`. |

> Đọc “impact 35–45%” = **khối lượng thay đổi mới**; **không** có nghĩa “an toàn 55%”. Rủi ro nghiệp vụ vẫn cao nếu atomicity/YC/void chưa chốt.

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
| YC-THU (sale) / YC-CHI (buy) | Có, **riêng lẻ** | Confirm **như mua/bán thường** (D2). Net vs full vẫn mở (Q2) |
| Quỹ vàng / YC P10 | Có | Chỉ xác nhận mua/bán–tiền/vàng quỹ; **không** gate nhập kho đổi (D2) |
| In tem | Có | Label-print / buy label paths — không hệ tem mới |
| Link buy↔sale / NET_AMOUNT chứng từ | **Chưa có** | Cần thiết kế mỏng |
| Atomic dual IN+OUT một commit | **Chưa có** | Hai RPC độc lập hôm nay |
| Void đồng bộ hai phía | **Chưa có** | `pos_void_buy` / `void_sale_invoice` riêng |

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
- NET=0 / 1 YC net: vẫn mở ở Q2 — **không** đồng nghĩa gắn kho vào QT.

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

## 4. Phân loại SRS — chưa clear / impact lớn

| # | Điểm mơ hồ | Impact | Vì sao nguy hiểm |
|---|------------|--------|------------------|
| U1 | **1 chứng từ hay 2?** (buy+sale linked vs document `exchange` mới) | Rất cao | Quyết định schema, YC, void, báo cáo, in biên bản |
| U2 | **YC tiền:** 1 YC net (THU hoặc CHI) vs 2 YC (THU đủ bán + CHI đủ mua) rồi đối trừ tay | Rất cao | Lệch quỹ / double money / QT không hiểu |
| U3 | ~~Gắn kho vào QT/QV P10~~ → **Đã chốt D2:** kho ≠ P10. Còn lại: **atomic** IN+OUT khi complete hai phía (không partial) | Cao | Vẫn cần orchestrator/transaction (Q3), nhưng **không** đợi YC để nhập kho |
| U4 | **Mua đổi catalog:** đi melt 1–7 hay skip-melt / intake→complete như mua trang sức sẵn? | Cao | UI + RPC path khác nhau; tem/Phiếu 02 |
| U5 | **Hóa đơn in:** thêm biên bản đổi hay chỉ Đơn hàng + Phiếu mua / HĐ bán như thường? | Trung–Cao | PO D1: chứng từ thường vẫn dùng; biên bản gộp còn mở |
| U6 | ~~Router `/exchange`~~ → **Đã chốt D1:** tab + Modal trong `pos`/`purchase` | — | Hạ xuống implementation detail trong module hiện có |
| U7 | **Flag OFF:** đổi hàng có hỗ trợ khi `employee_fund` tắt không? | Cao | Payment CASH-001 vs YC |
| U8 | **NET=0:** có tạo YC amount 0 / skip queue / chỉ ghi metadata? | Trung | SRS nói không tạo thu/chi giả |
| U9 | **Đối trừ công thức UI Bán đổi** §8.4 ghi “Tổng bán − Tổng mua” trong khi §3.2 cố định BUY−SELL | Trung | Dễ bug sign / nhãn “ai trả ai” |
| U10 | **Market gold / đá / khoản thu thêm** có được phép trong đổi không? | Trung | Phạm vi Case F “đang bán” vs TT |
| U11 | **Void một phía** khi phía kia đã bán tiếp SKU nhập | Cao | Rule void hiện tại theo từng chứng từ |
| U12 | **Idempotency key:** 1 key giao dịch đổi hay 2 key buy+sale? | Cao | Ghi lặp tồn/tiền |
| U13 | **QV / giao nhận vàng:** có bước UI riêng cho đổi ngoài AS-IS mua/bán không? (D2: không dùng QV làm cổng nhập kho) | Trung | Tránh nhầm SRS §11.4 với gate kho |
| U14 | **Nháp đổi:** lines phía Modal lưu tạm ở state UI / hold bán / draft mua? | Trung | D1: không route mới; cần chỗ gắn nháp trên tab hiện có |
| U15 | **Acceptance “Mua đổi tái sử dụng nghiệp vụ hiện tại”** = composition 2 chứng từ hay 1 pipeline mới gọi chung hàm giá? | Cao | Scope code |

---

## 5. Câu hỏi PO (đủ context) + solution đề xuất

> Mỗi câu: **context AS-IS** → **hỏi** → **đề xuất mặc định (ít impact)**. PO sửa đề xuất trước khi Audit sâu / code.

### Q1 — Mô hình chứng từ (U1 / U15)

**Context:** Hệ thống chỉ có `pos_buys` + `pos_sales` (+ invoice). YC chỉ `source_type` = `buy`|`sale`. Không có bảng exchange.

**Hỏi:** Chốt mô hình nào?
- **A)** 1 phiếu mua + 1 phiếu bán + bảng/cột link (`exchange_group_id` / `linked_sale_id` / `linked_buy_id`)
- **B)** Document type mới `pos_exchanges` chứa 2 phía, bên dưới vẫn gọi stock helpers
- **C)** Chỉ 1 phía là “chủ” (vd luôn sale) và phía kia là lines phụ — không tạo buy thật

**Đề xuất: A.** Ít code nhất đúng tinh thần SRS “không nghiệp vụ thứ hai”: reuse toàn bộ validation/giá/void path; chỉ thêm link + orchestrator. B tốn schema/UI báo cáo. C phá Case F / CUSTOMER_BUY và Phiếu 02.

### Q2 — Tiền net / YC (U2 / U8) — còn mở; căn D2

**Context:** D2: YC xác nhận **như mua/bán bình thường**; P10 không liên quan nhập kho. AS-IS: bán → YC-THU; mua → YC-CHI (full từng chứng từ).

**Hỏi:** Khi đổi tạo cả phiếu mua + đơn bán, QT thấy gì?
- **A)** Một YC net `|NET|` (THU hoặc CHI) — ít phiếu, khác AS-IS từng chứng từ
- **B)** Hai YC full như thường (THU = TOTAL_SELL, CHI = TOTAL_BUY) — khớp nhất “confirm như bthg” (D2), UI Modal chỉ hiển thị NET tham khảo
- **C)** Hybrid: vẫn 2 chứng từ nhưng chỉ phát YC cho phía có tiền thực chi/thu sau đối trừ

**Khi NET = 0?** Hai chứng từ 0đ YC / skip YC / vẫn đủ bước trạng thái chứng từ?

**Đề xuất cập nhật (ưu tiên D2):** **B** — giữ YC theo từng Đơn hàng / Phiếu mua như hiện tại; Modal chỉ phục vụ chọn hàng + hiển thị đối trừ. Ít đụng P10 nhất. Chỉ chọn A/C nếu PO muốn một lần thu/chi net (cần migration `source_type` / rule mới).

### Q3 — Atomicity kho (U3 / U12)

**Context:** `apply_stock_change` idempotent theo key; nhưng `complete_buy` và `complete_sale` / `confirm_gold` là transaction **riêng**. UI gọi tuần tự → partial commit.

**Hỏi:** Chấp nhận mức nào?
- **A)** Bắt buộc 1 RPC Postgres `pos_complete_exchange_*` (BEGIN… buy side + sale side + stock + YC …COMMIT)
- **B)** Saga: complete A → complete B → nếu B lỗi thì void A tự động
- **C)** Cho phép tạm lệch + job đối soát (không khuyến nghị)

**Đề xuất: A.** Đúng Rule 6 (no partial money/stock). Saga (B) phức tạp void nửa chừng + race tồn. Idempotency: **1 `exchange_idempotency_key`** điều phối; bên trong derive key con buy/sale ổn định.

### Q4 — P10 vs kho (U3 / U13) — **CHỐT D2 2026-12-02**

**Context PO:** P10 chỉ YC xác nhận mua/bán (thu/chi); **không liên quan nhập kho**. YC vẫn cho xác nhận như bình thường. Nhập kho không đi qua P10.

**Chốt:**
- YC thu/chi: reuse luồng mua/bán hiện tại (confirm QT như bthg).
- Kho IN (khách giao / Case F) và OUT (cửa hàng giao / SALE): theo **điểm complete nghiệp vụ mua/bán AS-IS**, không thiết kế “confirm YC → mới nhập kho đổi”.
- Không dùng QV confirm như cổng nhập kho cho phía mua.

**Còn mở (không phủ định D2):** atomicity khi một thao tác đổi phải ghi cả IN và OUT — xem Q3 (tránh partial giữa hai phía), vẫn **tách** khỏi bước bấm YC.

### Q5 — Melt / Case F path (U4)

**Context:** Mua catalog có thể skip-melt hoặc melt 1–7 tùy loại hàng.

**Hỏi:** Mua đổi (khách giao catalog đang bán) **bắt buộc** path nào?
- Chỉ Case F skip-melt / complete ngắn?
- Vẫn cho melt nếu hàng hỏng/nấu?
- Cấm vàng thị trường trong đổi (P13) ở phase 1?

**Đề xuất Phase 1:** **Chỉ Case F catalog `sku_id` sẵn, skip-melt / complete ngắn** — khớp ví dụ bông lúa SRS. Market gold / melt đầy đủ = Phase sau (giảm impact). Đá: theo P4 nếu dòng catalog có đá — reuse form mua, không form mới.

### Q6 — Module & UI entry (U6 / U14) — **CHỐT D1 2026-12-02**

**Context PO:** UI mới dựa template có sẵn; thêm **1 tab** trong Mua vào / Bán hàng; **không** tạo router mới. Đơn hàng, Phiếu mua dùng bình thường; phần thêm = **Modal Dialog** chọn/điền thông tin đổi.

**Chốt:**
- Entry: tab trên `/purchase` và `/pos` (cùng workspace hiện có).
- Modal: chọn SKU phía đối ứng, SL, giá (theo quyền), xem NET; submit gắn vào chứng từ mua/bán thường.
- **Cấm** `src/app/(admin)/exchange` / menu module mới.
- Components Modal có thể đặt `src/modules/purchase/components/*Exchange*` và `src/modules/pos/components/*Exchange*` (hoặc một file shared **chỉ** UI thuần không chứa business kho/tiền) — ưu tiên copy pattern Modal đã có trong từng module.

**Còn mở:** state nháp lines Modal trước khi tạo Đơn hàng/Phiếu mua (U14); có cần tab copy giống nhau hai bên hay một bên primary.

### Q7 — In ấn / biên bản (U5)

**Hỏi:** Nhân viên in những gì khi hoàn tất?
1. Biên bản đổi (2 bảng SKU + NET) — bắt buộc?
2. HĐ bán A5 — vẫn in?
3. Phiếu mua / Phiếu 02 — vẫn in?
4. YC-THU/CHI A4 — chỉ khi |NET|>0?

**Đề xuất:** (1) bắt buộc; (2)(3) giữ như mua/bán thường nếu vẫn tạo 2 chứng từ (Q1=A); (4) theo Q2. Tem: nút reuse label-print trên dòng khách giao nếu rule tem hiện tại yêu cầu — **không** trừ/cộng kho khi in.

### Q8 — Void / return (U11)

**Hỏi:** Void đổi = bắt buộc void **cả hai** buy+sale trong một RPC? Cho phép void một phía khi phía kia chưa đụng kho?

**Đề xuất:** `pos_void_exchange` → void cả hai theo thứ tự an toàn tồn (thường: đảo OUT trước hoặc theo rule đủ tồn; nếu SKU nhập đã bán tiếp → fail rõ như void buy hiện tại). Không cho void một phía từ UI khi còn link active.

### Q9 — Flag OFF (U7)

**Hỏi:** Đổi hàng phase 1 có hỗ trợ Flag OFF (CASH-001) không?

**Đề xuất:** **Phase 1 chỉ Flag ON** (đúng vận hành P10 hiện tại). Flag OFF: ẩn menu đổi hoặc chặn với message — tránh dual payment path. Ghi rõ trên SRS khi chốt.

### Q10 — Sign hiển thị (U9)

**Hỏi:** UI Bán đổi §8.4 dùng “Tổng bán − Tổng mua” — có được hiểu chỉ là **nhãn chiều thanh toán**, trong khi canonical vẫn `NET = BUY − SELL`?

**Đề xuất:** **Canonical một công thức** `NET = TOTAL_BUY − TOTAL_SELL` mọi API/DB. UI chỉ đổi câu chữ: “Khách trả thêm |NET|” khi NET<0; “Cửa hàng trả |NET|” khi NET>0. Không lưu hai công thức.

### Q11 — Phạm vi SKU khách giao (U10)

**Hỏi:** Phase 1 có cho: (a) chỉ SKU active đang bán Case F; (b) hàng ngoài catalog / tạo mã mới; (c) vàng TT?

**Đề xuất:** Chỉ **(a)**. (b)(c) out of scope — khớp SRS §2.3 / §9.3.

---

## 6. Solution kiến trúc khuyến nghị (đã gắn D1/D2; còn phụ thuộc Q1–Q3)

```text
[/purchase hoặc /pos — tab «Đổi kiêm nhập kho»]
  ├─ Form/chứng từ chủ = Đơn hàng / Phiếu mua / HĐ bán (AS-IS)
  ├─ Modal Dialog (template sẵn)
  │    ├─ Chọn SKU phía đối ứng (catalog Case F hoặc tồn bán)
  │    ├─ SL / giá theo quyền / thành tiền
  │    └─ Hiển thị TOTAL_BUY, TOTAL_SELL, NET
  └─ Submit → tạo/cập nhật buy + sale linked (Q1) như nghiệp vụ thường

[P10 — chỉ tiền]
  └─ YC-THU / YC-CHI confirm như mua/bán bthg (D2)
       (NET vs full: Q2 — không gate nhập kho)

[Kho — tách P10 (D2)]
  ├─ IN  tại complete mua / Case F → PURCHASE_RECEIVED + CUSTOMER_BUY
  ├─ OUT tại complete bán / path SALE AS-IS
  └─ Orchestrator (Q3): cùng commit khi một giao dịch đổi cần cả hai phía
       → không đợi QT confirm để ghi kho
```

**Nguyên tắc implement:**

1. **Không** router/module page mới (D1).
2. **Không** copy công thức giá — helper/RPC hiện có.
3. **Không** `UPDATE pos_inventory_stock` từ UI/Action.
4. **Không** gắn nhập kho vào confirm YC P10 (D2).
5. **Không** sửa hành vi mua/bán thường trừ hook mỏng link `exchange_group_id` được review.
6. Server Action: `ActionResult` (§30.1). Migration: GRANT §32.1 + backup §3.

---

## 7. Impact analysis (khi triển khai theo đề xuất)

| Vùng | Mức | Ghi chú |
|------|-----|---------|
| `pos` / `purchase` UI | TB | Tab + Modal trên workspace hiện có (D1); regression tab thường |
| RPC `complete_sale` / `complete_buy` | TB nếu chỉ đọc helpers; **Cao** nếu sửa lõi | Ưu tiên function mới gọi private helpers |
| `apply_stock_change` | Thấp | Reuse; atomicity hai phía (Q3) |
| Quỹ tiền YC (P10) | TB–Cao | Confirm như bthg (D2); net vs full còn Q2 — **không** đổi nghĩa nhập kho |
| Quỹ vàng / QV | Thấp–TB (theo D2) | Không thiết kế QV = cổng nhập kho đổi |
| Invoice / Form02 / reporting | TB–Cao | Cột loại nghiệp vụ / group id |
| Label-print | Thấp | Reuse |
| Website | Thấp | Không mint SP mới phase 1 |
| Void/return | Cao | Cần RPC nhóm |

---

## 8. Kế hoạch kiểm thử (sau Implementation — chưa chạy)

Bám SRS §18 Phase 4 + thêm:

- [ ] Flag ON: NET>0 / NET<0 / NET=0
- [ ] Nhiều SKU hai phía; chặn thiếu tồn
- [ ] Kill RPC giữa chừng (simulate) → **0** lệch tồn/tiền
- [ ] Double-submit cùng idempotency key
- [ ] Void exchange sau hoàn tất; void khi SKU IN đã bán tiếp
- [ ] In tem không đổi tồn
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
| **Có thể đụng có kiểm soát** | `fund-*` chỉ nếu Q2 đòi chỉnh YC net; `invoice` nếu thêm metadata link — qua contract |
| **Forbidden** | Router/page `exchange` mới; module folder `exchange` như app route; sửa công thức giá; mở quyền ADMIN-only; Website catalog; Order/NCC; P9 §5; gắn nhập kho vào confirm YC P10 |

---

## 12. Lịch sử thay đổi

| Ngày | Nội dung |
|------|----------|
| 2026-12-02 | Tạo P14: feasibility + % impact/~% complete; clear vs unclear; Q1–Q11 + solution composition (link buy+sale + orchestrator + YC net). **Chưa Audit đầy đủ §17. Chưa code.** Gắn README. |
| 2026-12-02 | **PO D1:** tab trong Mua/Bán + Modal; không router mới; Đơn hàng/Phiếu mua dùng bthg. **PO D2:** P10 chỉ YC mua/bán; nhập kho không thuộc P10; YC confirm như bthg. Cập nhật C14–C15, Q4/Q6 CHỐT, §6 kiến trúc, boundary. |
| 2026-12-02 | **D1b** tên tab **Mua đổi** / **Bán đổi**. **D3** lịch sử in tem chỉ lưu bản in thành công (gap AS-IS ghi log trước print). Vẫn **chưa code** P14. |
| 2026-12-02 | **D3 implemented** (label-print): in trước → confirm thành công → mới ghi lịch sử (SKU + draft). Product CRUD: Giá bán `DongInput` format; link = không sửa tay. |
