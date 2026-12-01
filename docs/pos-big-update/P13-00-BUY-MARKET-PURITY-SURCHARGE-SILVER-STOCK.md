# P13 — Mua vàng/bạc thị trường: HL thực tế, Khoản thu thêm, Kho bạc gộp

> Ghi nhận yêu cầu: **2026-12-01** · Người ghi: agent theo PO  
> Trạng thái: **R3 Khoản thu thêm mua TT — đã code 2026-12-02** (UI + `pos_buy_charges` + RPC). R1/R2 còn mở §5.  
> Contract: [`../SYSTEM_DEVELOPMENT_RULES.md`](../SYSTEM_DEVELOPMENT_RULES.md) · Backup: [`00-BACKUP-ROLLBACK.md`](./00-BACKUP-ROLLBACK.md)  
> Liên quan: [`P4-01-BUY-FLOW.md`](./P4-01-BUY-FLOW.md) · [`P4-02-SELL-FLOW.md`](./P4-02-SELL-FLOW.md) (mẫu «Khoản thu thêm» bán) · [`P1-06-MARKET-GOLD.md`](./P1-06-MARKET-GOLD.md) · kho gộp display [`../` → `src/modules/inventory/market-gold-stock-display.ts`]

**Ràng buộc PO:** không tự ý thêm note / helper text trên UI khi triển khai. Chỉ làm đúng rule đã chốt trong file này. Mọi câu hỏi mở ghi ở §5 — hỏi PO trước khi code.

---

## 1. Yêu cầu (nguyên văn đã ghi nhận)

### R1 — Hàm lượng thực tế do NV nhập (vàng/bạc thị trường)

Khi **mua vào vàng thị trường / bạc thị trường**, hàm lượng hiển thị **từ đầu tới cuối** là **hàm lượng thực tế** do nhân viên nhập (không thay bằng nhãn class 9999 / 999 / 9 / SILVER, không hard-code tuổi card nếu NV đã nhập khác).

Phạm vi hiển thị (kỳ vọng end-to-end, chi tiết màn hình khi implement đối chiếu checklist §6):

- Form / modal mua thị trường
- Dòng «Phiếu mua» / cart mua
- Bước quy trình mua (nếu có cột HL)
- Chứng từ in liên quan phiếu mua (nếu đang in HL)
- Snapshot lưu trên dòng mua / SKU tạo từ mua TT (nếu đã có field)

### R2 — Kho hàng: bạc lệch brand/danh mục → gộp 1 dòng «Bạc»

Hiện trạng lệch (PO mô tả): nhiều SKU bạc đang gắn **Thương hiệu = «Vàng thị trường»**, **Danh mục = «Khác»**.

Yêu cầu:

1. Đổi các bạc đó về **Thương hiệu = «Bạc»**, **Danh mục = «Bạc Thị Trường»**.
2. **Quy hết lại thành 1 mã / 1 dòng hiển thị** trên Kho hàng — cùng kiểu đã làm với vàng thị trường (gộp class 9999 / 999 / 9 mỗi nhóm 1 dòng).
3. Trên Kho hàng chỉ thấy **một** nhóm bạc thị trường với:
   - Thương hiệu: **Bạc**
   - Danh mục: **Bạc Thị Trường**

Ghi chú kỹ thuật (chưa chốt đường triển khai — xem §5):

- Hiện `toStockDisplayRows` đã có nhóm display `SILVER` → label «Bạc thị trường» (display-only).
- PO muốn brand/danh mục hiển thị đúng **«Bạc» / «Bạc Thị Trường»** và gộp 1 mã — có thể cần **data fix** (brand/category thật trên product/SKU) **và/hoặc** chỉnh aggregate display; không tự ý chọn một trong hai khi chưa xác nhận §5.

### R3 — Khoản thu thêm khi mua vàng/bạc thị trường

- **Chỉ** khi mua **vàng thị trường / bạc thị trường**: thêm mục **«Khoản thu thêm» + «Thêm khoản»** giống pattern bên **Bán hàng** (`PosCartPanel` — tên khoản + số tiền VND nguyên).
- Khi thu mua **sản phẩm đã có trong cửa hàng** (ví dụ «BÁNH SINH NHẬT 24K», «BÔNG TAI 610», …): **giữ nguyên** cách tính tổng tiền hiện tại — **không** thêm khối khoản thu thêm.
- **Tổng tiền trên Phiếu mua (mua TT có khoản):**  
  `Tổng cộng = Tiền hàng (các dòng mua) + Khoản thu thêm (nếu có)`.  
  Hiển thị / lưu / chi tiền / YC quỹ đều phải khớp tổng này (server là nguồn).

Tham chiếu bán (logic cũ phải tôn trọng khi copy pattern):

- Khoản cấp **phiếu**, không gắn từng dòng hàng.
- Tên bắt buộc, số tiền > 0; không dùng khoản âm để giảm giá.
- Server là nguồn tổng; frontend chỉ preview / gửi lệnh.
- **Không** tự thêm note / helper text trên UI (chỉ label «Khoản thu thêm» / «Thêm khoản» như bán).

---

## 2. Business rules (đánh số — kiểm chứng được)

| # | Rule | Kiểm chứng |
|---|------|------------|
| BR-1 | Mua TT (vàng hoặc bạc): giá trị HL hiển thị = giá trị NV đã nhập (chuỗi/số thực tế), xuyên suốt các bước còn mở của phiếu. | So sánh ô nhập với cart / detail / print / DB snapshot cùng phiếu |
| BR-2 | Không thay HL đã nhập bằng label class thị trường trên UI mua TT. Class 9999/999/9/SILVER vẫn dùng để **định giá / nhóm kho** nếu rule cũ yêu cầu — tách bạch với **chuỗi HL hiển thị**. | Audit chỗ map `gold_age` / purity / class |
| BR-3 | Kho: mọi SKU bạc thuộc nhóm thị trường (sau khi xác định tiêu chí §5) hiển thị **một** dòng gộp; brand «Bạc», category «Bạc Thị Trường». | StockTable sau filter/gộp |
| BR-4 | Export / ledger / RPC tồn **không** bị phá bởi gộp display (giống rule vàng gộp 9999/999/9: export dùng raw rows). | So với `market-gold-stock-display.ts` comment hiện có |
| BR-5 | Phiếu mua có dòng vàng/bạc **thị trường** (chi tiết phiếu hỗn hợp: §5 Q3): có UI + lưu **Khoản thu thêm**. | Cart mua + create buy RPC |
| BR-6 | Phiếu mua **chỉ dòng catalog cửa hàng** (không TT): không hiện «Khoản thu thêm»; tổng = logic hiện tại. | Cart mua catalog |
| BR-7 | Mua TT: `tổng Phiếu mua = tiền hàng + tổng khoản thu thêm (≥ 0)`. Integer VND; backend xác nhận; preview UI khớp server. | So sánh cart / detail / complete buy / YC amount |
| BR-8 | Tiền khoản thu thêm mua TT: audit/trace được (tên + số tiền từng khoản). | DB / ActionResult khi chốt schema |
| BR-9 | **Không** thêm note / tooltip / helper copy mới trên UI ngoài label/control đã có ở bán («Khoản thu thêm», «Thêm khoản») trừ khi PO yêu cầu thêm sau. | Review PR UI |

---

## 3. Module boundary

### Allowed (khi được phép code sau khi chốt §5)

| Module | Việc dự kiến |
|--------|----------------|
| `purchase` | HL end-to-end; UI + state khoản thu thêm chỉ cho mua TT; actions/query/types |
| `inventory` | Display gộp bạc + (nếu chốt) data brand/category; `market-gold-stock-display.ts`, `StockTable` |
| `pos` | **Chỉ đọc** pattern khoản thu thêm (không sửa bán trừ khi share contract bắt buộc) |
| Migration / RPC mua | Chỉ khi BR-5 cần cột/bảng lưu charges mua |

### Forbidden (không đụng trừ khi PO mở scope)

- Website catalog / `js/gold-data.js`
- Đổi công thức giá mua TT đã chốt (tuổi % × card) trừ khi R1 bắt buộc tách HL hiển thị khỏi biến tính giá — ghi rõ trong PR
- P9 §5 (sửa giá bán ngoài CRUD) — vẫn **hoãn**
- Tự thêm note UI, badge giải thích, microcopy dài

### Shared

- Chỉ utility tiền/format đã có; **không** nhét business mua TT vào `src/shared/**`

---

## 4. DB / API impact (dự kiến — chưa thiết kế chi tiết)

| Hạng mục | Ghi chú |
|----------|---------|
| HL thực tế | Kiểm `pos_buy_items` / field tuổi-HL hiện có; có thể đã lưu nhưng UI override — ưu tiên sửa map hiển thị trước khi thêm cột |
| Brand/category bạc | Có thể cần cập nhật `products` / brand / category (và Website impact nếu đụng `products`/`brands`) — **impact-check Website** trước migration dữ liệu |
| Khoản thu thêm mua | Có thể cần bảng/cột tương tự `charges` bán trên phiếu mua; GRANT §32.1 nếu `CREATE TABLE` |
| Backup | Mọi `CREATE/ALTER`/replace RPC: snapshot `tlkv_backup_20261110` theo `00-BACKUP-ROLLBACK.md` §3 |

---

## 5. Câu hỏi mở (hỏi PO trước khi code)

1. **R2 data vs display:** chỉ sửa **hiển thị Kho**, hay **sửa luôn dữ liệu** brand/category trên product/SKU (và Website)?
2. **Tiêu chí chọn SKU bạc cần đổi:** mọi `is_market_gold` + class SILVER; hay mọi SKU có chữ «bạc» trong tên; hay chỉ đúng cặp brand «Vàng thị trường» + category «Khác»?
3. **R3 phiếu hỗn hợp:** một phiếu vừa có dòng TT vừa có dòng catalog — có hiện «Khoản thu thêm» không? (Gợi ý mặc định để hỏi: chỉ hiện khi phiếu có ≥1 dòng TT; khoản không gắn dòng.)
4. **Khoản thu thêm mua:** có in trên phiếu mua / Phiếu 02 / cam kết không? Có xuất Excel không? (Bán đã có pattern; mua chưa chốt.)
5. **R1 vs công thức giá:** HL NV nhập có **đồng thời** là input tính giá mua TT (thay tuổi canonical card) hay chỉ **hiển thị**, giá vẫn theo rule % tuổi đã chốt?

---

## 6. Logic cũ phải giữ nguyên (regression)

- Mua catalog cửa hàng: tổng tiền, không khoản thu thêm (BR-6).
- Bán hàng: «Khoản thu thêm» hiện tại không đổi hành vi.
- Kho vàng thị trường: vẫn ≤3 dòng gộp 9999 / 999 / 9; export/raw không dùng group rows.
- Rule tiền integer VND; server source of truth; không xóa chứng từ hoàn tất.
- Hủy mua trước/sau YC (P10) không bị regression bởi R3.

---

## 7. Hard-test checklist (khi được phép làm)

- [ ] Mua TT vàng: nhập HL thực tế → cart / detail / (print nếu có) cùng một chuỗi HL.
- [ ] Mua TT bạc: tương tự.
- [ ] Kho: bạc thị trường 1 dòng; brand «Bạc»; danh mục «Bạc Thị Trường»; số lượng = tổng member.
- [ ] Mua TT: thêm ≥1 khoản thu thêm → **Tổng cộng Phiếu mua** = tiền hàng + khoản (server + UI).
- [ ] Mua catalog (BÁNH SINH NHẬT 24K / BÔNG TAI 610…): không có UI khoản thu thêm; tổng như cũ.
- [ ] Không có note UI mới ngoài label đã chốt.
- [ ] Ghi mã chứng từ test để void.

---

## 8. Lịch sử thay đổi

| Ngày | Nội dung |
|------|----------|
| 2026-12-01 | Tạo file: ghi nhận R1 HL thực tế; R2 kho bạc brand/danh mục + gộp 1 mã; R3 khoản thu thêm chỉ mua TT. **Chưa code.** Cấm tự thêm note UI. |
| 2026-12-01 | Bổ sung R3/BR-7: Tổng Phiếu mua (mua TT) = tiền hàng + Khoản thu thêm nếu có. Gắn README. Vẫn **chưa code**. |
| 2026-12-02 | **R3 implemented:** `pos_buy_charges` + `p_charges` trên `pos_create_buy_intake`; UI Mua vào hiện «Khoản thu thêm» khi có dòng TT; catalog không hiện. Phiếu hỗn hợp: hiện khi ≥1 dòng TT (Q3 gợi ý). |
