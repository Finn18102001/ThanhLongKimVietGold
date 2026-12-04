# P10 — Hướng dẫn sử dụng Quỹ tiền / Quỹ vàng

> Dành cho **Admin**, **Quỹ tiền (QT)**, **Quỹ vàng (QV)** khi Feature Flag `pos_employee_fund_enabled` **BẬT**.  
> Cập nhật: **2026-12-04** · Tham chiếu: [`P10-04`](./P10-04-FUND-MODEL-UPDATE-DECISIONS.md) (**thắng** § tiền NV / CTCT) · [`P10-03`](./P10-03-TWO-STEP-CONFIRM-FLOW.md) · Hard-test: [`POS-DEV-BUILD.md`](./POS-DEV-BUILD.md)

**Flag TẮT** = POS/Mua/Cashflow cửa hàng như cũ (không dùng menu Quỹ tiền NV / Quỹ vàng NV). Tài liệu này mô tả **Flag BẬT**.

> **P10-04 (2026-12-04):** QT xác nhận YC ghi **`CASH-001`/`BANK-001`** (không phụ thuộc số dư QT). **§4 Nạp/cấp tiền QT** và **§5 CTCT** — **ngừng dùng** (chỉ tra cứu lịch sử). QV chỉ bán SKU đã được Admin cấp (custody); mua không tự mở bán. **§7 Nạp/rút vàng Admin tay — ngừng dùng** (cấp theo Kho CH, auto bù pool). CTCV + P10-03 giữ.

---

## Mục lục

1. [Khái niệm & vai trò](#1-khái-niệm--vai-trò)
2. [Bật Flag & vào menu](#2-bật-flag--vào-menu)
3. [Admin — CRUD tài khoản Quỹ tiền](#3-admin--crud-tài-khoản-quỹ-tiền)
4. [Admin — Nạp / rút vốn & cấp tiền cho NV](#4-admin--nạp--rút-vốn--cấp-tiền-cho-nv)
5. [Chuyển tiền giữa các Quỹ tiền (CTCT)](#5-chuyển-tiền-giữa-các-quỹ-tiền-ctct)
6. [Admin — CRUD tài khoản Quỹ vàng](#6-admin--crud-tài-khoản-quỹ-vàng)
7. [Admin — Cấp / thu hồi vàng cho NV](#7-admin--cấp--thu-hồi-vàng-cho-nv)
8. [Chuyển vàng giữa các Quỹ vàng (CTCV)](#8-chuyển-vàng-giữa-các-quỹ-vàng-ctcv)
9. [Bán hàng (Quỹ vàng → Quỹ tiền → trả vàng)](#9-bán-hàng-quỹ-vàng--quỹ-tiền--trả-vàng)
10. [Mua vào (Quỹ vàng → Quỹ tiền → Phiếu 02)](#10-mua-vào-quỹ-vàng--quỹ-tiền--phiếu-02)
11. [Quỹ tiền — xác nhận / từ chối YC](#11-quỹ-tiền--xác-nhận--từ-chối-yc)
12. [Hủy đơn chờ thanh toán & hủy sau khi xong](#12-hủy-đơn-chờ-thanh-toán--hủy-sau-khi-xong)
13. [Tra cứu Admin — Quản lý phiếu thu/chi](#13-tra-cứu-admin--quản-lý-phiếu-thuchi)
14. [Checklist nhanh & lỗi thường gặp](#14-checklist-nhanh--lỗi-thường-gặp)

---

## 1. Khái niệm & vai trò

| Vai trò | Làm gì | Không làm gì |
|---------|--------|--------------|
| **Quỹ vàng (QV)** | Tạo HĐ bán / phiếu mua, **In phiếu** yêu cầu thu/chi, trả vàng / xác nhận Phiếu 02 sau khi QT đã xác nhận | Không chọn hình thức TT / trạng thái thu trên form; không xác nhận thu–chi tiền |
| **Quỹ tiền (QT)** | Nhận hàng đợi YC-THU / YC-CHI; chọn TM/CK/Thẻ + Đủ/Cọc + số tiền; **Xác nhận** hoặc **Từ chối** | Không trả vàng; không tạo HĐ bán/mua thay QV |
| **Admin** | Bật Flag; tạo TK QT/QV; **cấp/thu hồi vàng** theo Kho CH; xác nhận YC như QT; CTCV; xem **Quản lý phiếu thu/chi** | Không cấp/nạp tiền QT mới; không CTCT mới; không nạp/rút vàng Admin tay (P10-04) |

### Chứng từ thường gặp

| Mã | Ý nghĩa |
|----|---------|
| `YC-THU-…` | Yêu cầu **thu** tiền (thường gắn HĐ bán) |
| `YC-CHI-…` | Yêu cầu **chi** tiền (thường gắn phiếu mua) |
| `CTCT-…` | Chứng từ **chuyển tiền** giữa hai Quỹ tiền (chờ bên nhận xác nhận) |
| `CTCV-…` | Chứng từ **chuyển vàng** giữa hai Quỹ vàng (cập nhật tồn **ngay**) |
| `QT-…` / `QV-…` | Mã tài khoản Quỹ tiền / Quỹ vàng nhân viên |
| `UNPAID` / «Chờ thanh toán» | Sau In phiếu Flag ON — chưa được QT xác nhận |

### Hai bước bắt buộc (bán & mua)

```text
QV tạo + In phiếu YC (PENDING)
        ↓
QT/Admin xác nhận tiền (CONFIRMED)  —  hoặc Từ chối / QV hủy khi còn chờ
        ↓
QV hoàn tất phần vàng / kho
  · Bán: F9 «Xác nhận & thanh toán» = trả vàng
  · Mua: «Xác nhận hóa đơn → Phiếu 02» = nhập kho
```

---

## 2. Bật Flag & vào menu

1. Đăng nhập **Admin** → menu **Cài đặt**.
2. Bật **`pos_employee_fund_enabled`** (Quỹ nhân viên).
3. Đăng xuất / đăng nhập lại các tài khoản QT/QV nếu menu chưa hiện.
4. Menu:

| Menu | Ai thấy | Đường dẫn |
|------|---------|-----------|
| Quỹ tiền / Quỹ tiền NV | Admin + NV được gán TK Quỹ tiền | `/fund-cash` |
| Quỹ vàng / Quỹ vàng NV | Admin + NV được gán TK Quỹ vàng | `/fund-gold` |
| Quản lý phiếu thu/chi | Admin (đọc) | `/cash-vouchers` |
| Bán hàng / Mua vào | QV (và Admin) | `/pos` · `/purchase` |

Mỗi nhân viên **một** tài khoản Quỹ tiền và/hoặc **một** Quỹ vàng (Admin tạo và gán).

---

## 3. Admin — CRUD tài khoản Quỹ tiền

Vào **Quỹ tiền NV** (`/fund-cash`).

### 3.1 Tạo tài khoản

1. Khối **Tạo tài khoản NV** → chọn nhân viên chưa có QT.
2. Điền **tên tài khoản** (gợi ý gắn tên NV).
3. Bấm **Tạo Quỹ tiền** → hệ thống cấp mã `QT-…`.
4. NV đó sau khi login sẽ thấy menu Quỹ tiền (Flag ON).

### 3.2 Xem / theo dõi

- Danh sách tài khoản: Quỹ Admin (`ADMIN_POOL`) + các `QT-…` STAFF.
- Mỗi TK có số dư **Tổng**, tách **TM** (tiền mặt) và **CK** (chuyển khoản / thẻ).
- Chọn một TK → xem **sổ biến động** (ledger): before/after, nội dung, người thao tác.

### 3.3 Ẩn / không dùng

- Không xóa cứng lịch sử. Tài khoản test thường **ẩn** sau hard-test (theo quy trình Admin nội bộ).
- NV Quỹ vàng dedicated không nằm trong picker tạo QT (tránh gán nhầm).

### 3.4 Không được làm

- Nhân viên **không** tự cộng/trừ số dư Quỹ tiền.
- Không dùng màn **Quản lý dòng tiền** cửa hàng (`CASH-001`/`BANK-001`) thay cho quỹ NV khi Flag ON (hai hệ song song; Flag OFF mới dùng quỹ cửa hàng AS-IS).

---

## 4. Admin — Nạp / rút vốn & cấp tiền cho NV

> **NGỪNG DÙNG (P10-04 · 2026-12-04).** Không tạo nạp/rút/phân bổ tiền QT mới. Số dư STAFF đã/ sẽ cutover về Admin rồi 0. Giữ mục này chỉ để hiểu lịch sử ledger cũ.

Trên cùng màn **Quỹ tiền NV** (chỉ Admin ghi được — **trước P10-04**).

### 4.1 Nạp / rút vốn Quỹ Admin

Quỹ Admin là “bể” tiền trước khi cấp cho NV.

1. Khối **Nạp / rút vốn Quỹ Admin**.
2. Chọn **Nạp** (IN) hoặc **Rút** (OUT).
3. Chọn loại tiền: **TM** hoặc **CK**.
4. Nhập số tiền (VND nguyên) + lý do nếu cần.
5. Xác nhận → số dư Quỹ Admin (đúng bucket TM/CK) đổi ngay; có dòng ledger.

**Lưu ý:** Rút / phân bổ ra NV bị chặn nếu bucket TM hoặc CK của Quỹ Admin **không đủ**. Cần Nạp đúng loại trước.

### 4.2 Phân bổ (cấp) / thu hồi tiền NV

1. Khối **Phân bổ / thu hồi NV**.
2. Chọn tài khoản `QT-…` nhận/trả.
3. **Cộng NV** = lấy từ Quỹ Admin → cộng vào QT (cùng loại TM/CK).  
   **Thu hồi** = trừ QT → trả về Quỹ Admin.
4. Nhập số tiền + loại TM/CK → ghi đối ứng hai phía (không mất tiền “ảo”).

### 4.3 Thứ tự khuyến nghị khi mở ca / cấp vốn

```text
1) Nạp vốn Quỹ Admin (TM và/hoặc CK đủ dùng trong ngày)
2) Phân bổ (Cộng NV) từng QT theo hạn mức
3) NV QT dùng số dư để xác nhận YC-CHI / nhận YC-THU
```

---

## 5. Chuyển tiền giữa các Quỹ tiền (CTCT)

> **NGỪNG DÙNG (P10-04 · 2026-12-04).** Không tạo CTCT mới. Có thể tra cứu chứng từ cũ nếu còn trong hệ thống.

Dùng khi chuyển tiền **QT A → QT B** (hoặc qua Admin), **không** dùng YC-THU/CHI — **trước P10-04**.

### 5.1 Tạo chuyển (bên gửi)

1. Vào Quỹ tiền → khu **Chuyển tiền** / danh sách CTCT.
2. Chọn tài khoản nhận, số tiền, loại **TM hoặc CK**, nội dung.
3. Tạo chứng từ → mã `CTCT-…`, trạng thái **PENDING**.
4. **Xem trước A4** → In phiếu chuyển tiền → ký giấy nếu cần.

### 5.2 Xác nhận (bên nhận)

1. Đăng nhập tài khoản **nhận** (hoặc Admin).
2. Mở CTCT PENDING → **Xác nhận**.
3. Hệ thống mới trừ bên gửi / cộng bên nhận **một lần** (idempotent — bấm lại không cộng trùng).

### 5.3 Hủy PENDING

- Chỉ khi còn **PENDING** (chưa confirm): bên gửi/Admin có thể hủy → không đổi số dư.
- Đã CONFIRMED: không “xóa”; nếu sai phải xử lý theo quy trình đảo/void Admin (giữ lịch sử gốc).

**Khác YC:** CTCT không gắn HĐ bán/mua; chỉ chuyển nội bộ quỹ NV.

---

## 6. Admin — CRUD tài khoản Quỹ vàng

Vào **Quỹ vàng NV** (`/fund-gold`).

### 6.1 Tạo tài khoản

1. Khối **Tạo tài khoản NV** → chọn NV chưa có QV.
2. Đặt tên → **Tạo Quỹ vàng** → mã `QV-…`.

### 6.2 Các tab vận hành

| Tab | Việc làm |
|-----|----------|
| **Tồn kho** | Xem số lượng từng SKU trên quỹ đang chọn |
| **Kiểm kê** | Ghi số đếm thực tế; **chỉ ghi nhận chênh lệch** — **không** tự sửa tồn quỹ |
| **Lịch sử biến động** | Sổ nạp/rút/phân bổ/chuyển/bán/mua/đảo |
| **Ca làm việc** | Tóm tắt nhập–xuất trong ca (theo dõi) |
| **Chuyển vàng** | Tạo CTCV + in A4 |

Quỹ vàng P10 là **custody theo dõi** theo tài khoản NV (không thay màn **Quản lý vàng** nghĩa vụ chi khách/NCC).

---

## 7. Admin — Cấp / thu hồi vàng cho NV

> **P10-04 Q2-B (2026-12-04):** Không còn UI **Nạp / rút vàng Quỹ Admin**. Cấp theo tồn **Kho CH**; khi xác nhận hệ thống tự bù `QV-ADMIN` rồi OUT pool + IN NV.

### 7.1 Phân bổ / thu hồi vàng NV

1. Chọn `QV-…`, tick nhiều SKU + SL từng dòng.
2. **Cấp (Cộng NV)** = gate theo tồn Kho CH → confirm tự bù pool → custody NV tăng.  
   **Thu hồi** = trừ custody NV (trả pool).
3. Không cần nạp Admin tay trước khi cấp.

### 7.2 Thứ tự khuyến nghị

```text
1) Cấp SKU từ Kho CH sang từng QV (xác nhận YC)
2) QV bán trong ca → custody + kho cửa hàng OUT cùng lúc
3) Thu hồi phần chưa bán về pool khi kết ca / đổi ca
```

---

## 8. Chuyển vàng giữa các Quỹ vàng (CTCV)

1. Tab **Chuyển vàng** → chọn quỹ gửi, quỹ nhận, SKU, số lượng, nội dung.
2. Bấm chuyển → mã `CTCV-…`.
3. **Tồn hai quỹ cập nhật ngay** (không chờ bên nhận bấm xác nhận trên hệ thống — khác CTCT tiền).
4. **Xem trước / In A4** chứng từ chuyển vàng (bố cục giống CTCT, cột SKU/SL thay tiền).

Có thể xem lại CTCV trong danh sách chuyển để in lại.

---

## 9. Bán hàng (Quỹ vàng → Quỹ tiền → trả vàng)

Đăng nhập tài khoản **Quỹ vàng** (hoặc Admin làm giúp QV). Menu **Bán hàng**.

### 9.1 Tạo đơn

1. Chọn khách, thêm SP, kiểm tra tổng tiền như AS-IS.
2. Flag ON: **không** hiện / không chọn «Hình thức thanh toán» và «Trạng thái thu» trên form QV.
3. Mở modal xác nhận đơn.

### 9.2 In phiếu (gửi QT)

1. Bấm **In phiếu** (không dùng F9 trên đơn mới).
2. Hệ thống tạo HĐ + `YC-THU-…` **PENDING**, đánh dấu chứng từ **«Chờ thanh toán»** (`UNPAID`).
3. Màn **xem trước phiếu YC A4** → kiểm tra → In giấy.
4. Đơn vào **«Đơn đã lưu»** — QV được làm khách khác, **không** ngồi chờ QT.

### 9.3 QT xác nhận tiền

Xem [§11](#11-quỹ-tiền--xác-nhận--từ-chối-yc). Sau CONFIRMED, QV mới mở lại đơn.

### 9.4 QV trả vàng (F9)

1. Mở đơn từ **«Đơn đã lưu»**.
2. Khi YC-THU đã **CONFIRMED**, nút **Xác nhận & thanh toán (F9)** mới bật.
3. F9 = **trả vàng / trừ kho–custody** (không phải bước chọn tiền).
4. Sau thành công → màn thành công / in **hóa đơn bán** cuối như AS-IS.

### 9.5 Cọc / trả một phần

- Mỗi lần phát sinh khoản tiền → một YC tương ứng → chỉ **QT/Admin** confirm tiền.
- Rule hoàn thành HĐ (cọc / một phần / đủ) **giữ AS-IS**; P10 chỉ tách ai xác nhận tiền và khi nào trả vàng.

---

## 10. Mua vào (Quỹ vàng → Quỹ tiền → Phiếu 02)

Đăng nhập **Quỹ vàng**. Menu **Mua vào**.

### 10.1 Làm phiếu đến bước hóa đơn

1. Chọn khách, dòng hàng, nấu/bỏ nấu theo quy trình hiện tại đến bước có hóa đơn mua (`INVOICE_ISSUED` / tương đương).
2. Flag ON: không chọn hình thức / trạng thái thu trên form QV.

### 10.2 In phiếu YC-CHI

1. Bấm **In phiếu** → tạo `YC-CHI-…` PENDING + «Chờ thanh toán».
2. Xem trước A4 → In.
3. Drawer đóng; phiếu nằm **«Đơn mua đang chờ xác nhận»** phía dưới form — quầy trống nhận khách khác.
4. **Chưa** nhập kho / chưa trừ Quỹ tiền lúc In phiếu.

### 10.3 QT xác nhận chi

QT xác nhận YC-CHI (chọn TM/CK/Thẻ, Đủ/Cọc, số tiền) → trừ đúng bucket Quỹ tiền → CONFIRMED.

### 10.4 QV hoàn tất Phiếu 02

1. Mở lại đơn từ list chờ.
2. **Kiểm tra trạng thái** (poll) đến khi YC CONFIRMED.
3. Bật **Xác nhận hóa đơn → Phiếu 02** → nhập kho AS-IS + số Phiếu 02.
4. In Phiếu 02 / hóa đơn mua theo nhu cầu.

### 10.5 Hủy khi còn chờ QT

- Mở chi tiết đơn `UNPAID` + YC còn **PENDING** → nút **Hủy** → **nhập lý do bắt buộc** (≥ 3 ký tự).
- Thành công: phiếu mua `CANCELLED`, YC `REJECTED` (tương đương QT từ chối) — **không** đảo kho (chưa nhập).
- Nếu QT đã xác nhận trước: báo «Hóa đơn đã được thay đổi trạng thái…» → đóng alert → UI tải trạng thái mới → tiếp tục flow mua (không bắt mở lại từ đầu).
- Đơn đã QT confirm: **không** hiện nút Hủy kiểu chờ TT.

---

## 11. Quỹ tiền — xác nhận / từ chối YC

Đăng nhập **Quỹ tiền** (hoặc Admin). Menu **Quỹ tiền**.

### 11.1 Hàng đợi

- Tab / card **YC thu** và **YC chi** (PENDING).
- Mỗi card: mã YC, HĐ/BUY, khách, số tiền yêu cầu, người tạo (QV).

### 11.2 Xác nhận

1. Mở card PENDING.
2. Chọn **Hình thức**: Tiền mặt / Chuyển khoản / Thẻ (bắt buộc Flag ON).
3. Chọn **Đủ** hoặc **Cọc / một phần** + số tiền nếu một phần.
4. **Xác nhận** → ± Quỹ tiền đúng TM/CK; cập nhật `payment_status` / đã thu–chi trên chứng từ; YC → CONFIRMED.
5. In lại / ký giấy phiếu YC nếu cửa hàng yêu cầu.

### 11.3 Từ chối

1. Nhập **lý do** (bắt buộc trên UI đầy đủ).
2. Từ chối → YC REJECTED + hủy chứng từ gắn theo A2 (bán void / mua cancel awaiting hoặc void nếu đã hoàn tất tùy trạng thái).
3. Card biến khỏi hàng đợi PENDING.

### 11.4 Race với QV hủy

| Ai thắng | Người kia thấy |
|----------|----------------|
| QV hủy trước | QT confirm: «Hóa đơn đã được Quỹ vàng hủy, không thể xác nhận thanh toán.» — không ghi quỹ |
| QT confirm trước | QV hủy: «Hóa đơn đã được thay đổi trạng thái…» — không hủy được |

---

## 12. Hủy đơn chờ thanh toán & hủy sau khi xong

| Tình huống | Ai | Cách |
|------------|----|------|
| Bán/mua còn **Chờ thanh toán** (YC PENDING) | QV (mua: nút Hủy trên chi tiết) / QT Reject | Lý do bắt buộc; không ghi nhận tiền |
| HĐ bán / phiếu mua **đã hoàn tất** (đã confirm + đã trả vàng / nhập kho) | Theo quyền void Admin/MD | Đảo đúng QT đã post (`REVERSED`); hoàn custody QV nếu đã trả vàng; **không** xóa lịch sử gốc |
| CTCT/CTCV nhầm | PENDING CTCT: hủy; CTCV đã chạy: xử lý đảo theo quy trình Admin | Giữ audit |

---

## 13. Tra cứu Admin — Quản lý phiếu thu/chi

Menu **QUẢN TRỊ → Quản lý phiếu thu/chi** (`/cash-vouchers`).

- Chỉ **xem / lọc / phân trang** (không confirm/reject tại đây).
- Cột chính: mã YC, Thu/Chi, trạng thái, số tiền, chứng từ (HD/BUY), **người tạo**, **người cầm Quỹ tiền**, **người cầm Quỹ vàng**, **người xác nhận/từ chối**, thời gian.
- Filter: khoảng ngày, mã phiếu/chứng từ, loại, trạng thái, email người tạo / xác nhận, tên–mã QT/QV.
- Click dòng → drawer chi tiết + in lại phiếu YC A4.

Dùng để đối soát “ai cầm quỹ / ai tạo / ai chốt” khi kiểm soát nội bộ.

---

## 14. Checklist nhanh & lỗi thường gặp

### Checklist mở ngày (Admin)

- [ ] Flag Quỹ NV **ON**
- [ ] Quỹ Admin tiền: (P10-04 — không nạp mới; chỉ tra cứu lịch sử)
- [ ] Phân bổ tiền QT: ngừng dùng (P10-04)
- [ ] Cấp vàng từ Kho CH cho từng QV (không nạp Admin tay)
- [ ] QT/QV login được menu tương ứng

### Checklist 1 giao dịch bán

- [ ] QV: tạo đơn → **In phiếu** → xem A4 → đơn vào «Đơn đã lưu»
- [ ] QT: confirm YC-THU (method + Đủ/Cọc)
- [ ] QV: mở lại đơn → F9 trả vàng → in HĐ cuối

### Checklist 1 giao dịch mua

- [ ] QV: tới bước HĐ → **In phiếu** → list «Đơn mua đang chờ…»
- [ ] QT: confirm YC-CHI
- [ ] QV: Kiểm tra trạng thái → **Xác nhận HĐ → Phiếu 02** → in Phiếu 02

### Lỗi thường gặp

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|------------|------------------------|------------|
| Không thấy menu Quỹ tiền/vàng | Flag OFF hoặc NV chưa được tạo/gán TK | Admin bật Flag + tạo QT/QV |
| F9 / Phiếu 02 bị disable | YC chưa CONFIRMED | Đợi QT confirm hoặc «Kiểm tra trạng thái» |
| Không phân bổ được tiền | Quỹ Admin hết đúng bucket TM/CK | Nạp vốn đúng loại rồi phân bổ lại |
| Không phân bổ được vàng | Kho CH hết / thiếu SL SKU | Nhập kho hoặc giảm SL cấp |
| QT confirm báo QV đã hủy | QV hủy đơn chờ TT trước | Không thử confirm lại; YC đã REJECTED |
| QV hủy báo đổi trạng thái | QT đã confirm trước | Reload đơn; tiếp tục trả vàng / Phiếu 02 |
| CTCT đã tạo nhưng nhận chưa có tiền | Bên nhận chưa **Xác nhận** | Đăng nhập quỹ nhận → Confirm CTCT |

### Tài khoản hard-test (dev)

Xem bảng trong [`POS-DEV-BUILD.md`](./POS-DEV-BUILD.md) (`testquytien@…`, `testquyvang@…`, Admin `tuananh18101@…`). Local dùng chung DB production — ghi mã chứng từ test để void/đảo sau hard-test.

---

## Phụ lục — Sơ đồ tổng

```text
                    ┌──────────── Admin ────────────┐
                    │ Flag · CRUD QT/QV             │
                    │ Nạp/rút · Phân bổ tiền/vàng   │
                    │ CTCT (xác nhận) · CTCV        │
                    │ /cash-vouchers (tra cứu)      │
                    └──────────────┬────────────────┘
           cấp tiền │              │ cấp vàng
                    ▼              ▼
              ┌──────────┐   ┌──────────┐
              │ Quỹ tiền │   │ Quỹ vàng │
              │ YC confirm│◄──│ In phiếu │
              │ CTCT nhận │   │ Bán/Mua  │
              └─────▲────┘   └────┬─────┘
                    │             │ sau CONFIRMED
                    └─────────────┘
                      trả vàng / Phiếu 02
```

Hết hướng dẫn vận hành P10. Chi tiết quyết định kỹ thuật / migration: các file `P10-0x-*.md` cùng thư mục.
