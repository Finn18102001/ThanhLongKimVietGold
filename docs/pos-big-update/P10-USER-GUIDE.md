# Hướng dẫn sử dụng — Quỹ tiền & Quỹ vàng (P10)

> Dành cho **quản lý cửa hàng / nhân viên Quỹ tiền / nhân viên Quỹ vàng** (không cần kiến thức kỹ thuật).  
> Cập nhật: **2026-12-14** · Nghiệp vụ hiện hành: [`P10-04`](./P10-04-FUND-MODEL-UPDATE-DECISIONS.md) · Luồng 2 bước: [`P10-03`](./P10-03-TWO-STEP-CONFIRM-FLOW.md)

---

## Mục lục

1. [Quỹ nhân viên là gì?](#1-quỹ-nhân-viên-là-gì)
2. [Ai làm việc gì?](#2-ai-làm-việc-gì)
3. [Khi nào dùng / khi nào không](#3-khi-nào-dùng--khi-nào-không)
4. [Chuẩn bị trước khi mở ngày (Admin)](#4-chuẩn-bị-trước-khi-mở-ngày-admin)
5. [Tạo tài khoản Quỹ tiền / Quỹ vàng](#5-tạo-tài-khoản-quỹ-tiền--quỹ-vàng)
6. [Cấp vàng cho nhân viên Quỹ vàng](#6-cấp-vàng-cho-nhân-viên-quỹ-vàng)
7. [Chuyển vàng giữa hai Quỹ vàng](#7-chuyển-vàng-giữa-hai-quỹ-vàng)
8. [Bán hàng — đủ 2 bước](#8-bán-hàng--đủ-2-bước)
9. [Mua vào — đủ 2 bước](#9-mua-vào--đủ-2-bước)
10. [Quỹ tiền — xác nhận hoặc từ chối phiếu yêu cầu](#10-quỹ-tiền--xác-nhận-hoặc-từ-chối-phiếu-yêu-cầu)
11. [Cọc / thu thêm / chi thêm](#11-cọc--thu-thêm--chi-thêm)
12. [Hủy đơn đang chờ / hủy sau khi xong](#12-hủy-đơn-đang-chờ--hủy-sau-khi-xong)
13. [Tra cứu phiếu thu–chi (Admin)](#13-tra-cứu-phiếu-thu–chi-admin)
14. [Không được làm / dễ nhầm](#14-không-được-làm--dễ-nhầm)
15. [Checklist nhanh](#15-checklist-nhanh)
16. [Câu hỏi thường gặp](#16-câu-hỏi-thường-gặp)
17. [Phụ lục — Việc đã ngừng dùng](#17-phụ-lục--việc-đã-ngừng-dùng)

---

## 1. Quỹ nhân viên là gì?

Khi cửa hàng **bật Quỹ nhân viên**, mỗi giao dịch bán / mua có tiền được tách thành **hai người làm hai việc**:

| Bước | Ai | Việc thực tế |
|------|----|--------------|
| **1. Tiền** | **Quỹ tiền** (hoặc quản lý) | Xác nhận đã **thu** hoặc **chi** tiền thật với khách |
| **2. Vàng / hàng** | **Quỹ vàng** | Sau khi tiền đã chốt → **trả vàng** (bán) hoặc **nhập kho / Phiếu 02** (mua) |

**Ví dụ bán:** Nhân viên vàng tạo đơn và in phiếu yêu cầu thu → nhân viên tiền nhận tiền khách và bấm xác nhận → nhân viên vàng mới được trả vàng cho khách.

**Ví dụ mua:** Nhân viên vàng làm phiếu mua và in phiếu yêu cầu chi → nhân viên tiền chi tiền cho khách và xác nhận → nhân viên vàng mới nhập hàng vào kho (Phiếu 02).

> Một người **không** vừa chốt tiền vừa trả vàng trong cùng một nút. Hai bước phải lần lượt.

---

## 2. Ai làm việc gì?

| Vai trò | Được làm | Không được làm |
|---------|----------|----------------|
| **Quỹ vàng (QV)** | Tạo đơn bán / phiếu mua; **In phiếu** yêu cầu thu/chi; sau khi tiền đã xác nhận → **trả vàng** hoặc **Phiếu 02** | Chọn / xác nhận hình thức thanh toán; bấm «đã thu tiền» thay Quỹ tiền |
| **Quỹ tiền (QT)** | Xem hàng đợi phiếu yêu cầu; chọn tiền mặt / chuyển khoản / thẻ; chọn **Đủ** hoặc **Cọc**; **Xác nhận** hoặc **Từ chối** | Trả vàng; tạo đơn bán / mua thay Quỹ vàng |
| **Quản lý (Admin)** | Bật tính năng; tạo tài khoản quỹ; **cấp / thu hồi vàng** cho NV; xác nhận tiền như Quỹ tiền; xem sổ phiếu thu–chi | (Không cần) cấp tiền riêng cho từng Quỹ tiền nữa — xem [§17](#17-phụ-lục--việc-đã-ngừng-dùng) |

### Mã phiếu hay gặp (đọc trên giấy / màn hình)

| Trên phiếu | Nghĩa đơn giản |
|------------|----------------|
| `YC-THU-…` | Yêu cầu **thu** tiền (thường gắn hóa đơn bán) |
| `YC-CHI-…` | Yêu cầu **chi** tiền (thường gắn phiếu mua) |
| `CTCV-…` | Chuyển **vàng / hàng** từ quỹ vàng này sang quỹ vàng khác |
| `QT-…` | Mã tài khoản **Quỹ tiền** của một nhân viên |
| `QV-…` | Mã tài khoản **Quỹ vàng** của một nhân viên |
| «Chờ thanh toán» | Đã in phiếu yêu cầu, **chưa** được Quỹ tiền xác nhận |

---

## 3. Khi nào dùng / khi nào không

### Dùng khi

- Cửa hàng đã **bật Quỹ nhân viên** (Admin làm ở **Cài đặt**).
- Muốn tách rõ: ai cầm tiền, ai cầm vàng.
- Bán / mua theo quy trình 2 bước ở trên.

### Không dùng khi

| Tình huống | Cách làm |
|------------|----------|
| Quỹ nhân viên **tắt** | Bán / mua như trước (một người chốt tiền + hàng trên cùng màn) |
| Chỉ cần xem lịch sử tiền cửa hàng | Menu **Quản lý dòng tiền** / sổ cửa hàng — khác với menu Quỹ tiền NV |
| Chuyển tiền nội bộ giữa hai nhân viên Quỹ tiền | **Đã ngừng** tạo mới — xem [§17](#17-phụ-lục--việc-đã-ngừng-dùng) |

---

## 4. Chuẩn bị trước khi mở ngày (Admin)

1. Đăng nhập tài khoản **quản lý**.
2. Vào **Cài đặt** → bật **Quỹ nhân viên** (nếu chưa bật).
3. Bảo nhân viên **đăng xuất rồi đăng nhập lại** nếu chưa thấy menu **Quỹ tiền** / **Quỹ vàng**.
4. Kiểm tra mỗi người cần dùng đã có tài khoản quỹ (mục 5).
5. **Cấp vàng / hàng** cho từng Quỹ vàng đủ bán trong ca (mục 6).

| Menu trên hệ thống | Ai vào | Việc chính |
|--------------------|--------|------------|
| **Quỹ tiền** (Quỹ tiền NV) | QT + Admin | Xác nhận / từ chối phiếu yêu cầu thu–chi |
| **Quỹ vàng** (Quỹ vàng NV) | QV + Admin | Tồn theo NV; cấp/thu hồi; chuyển vàng; theo dõi |
| **Bán hàng** | QV (+ Admin) | Tạo đơn → In phiếu → sau đó trả vàng |
| **Mua vào** | QV (+ Admin) | Làm phiếu → In phiếu → sau đó Phiếu 02 |
| **Quản lý phiếu thu/chi** | Admin | Chỉ **xem / lọc / in lại** — không chốt tiền tại đây |

> Mỗi nhân viên thường có **một** Quỹ tiền và/hoặc **một** Quỹ vàng do Admin tạo và gắn.

---

## 5. Tạo tài khoản Quỹ tiền / Quỹ vàng

### 5.1 Tạo Quỹ tiền

1. Vào menu **Quỹ tiền**.
2. Khối **Tạo tài khoản NV** → chọn nhân viên **chưa** có Quỹ tiền.
3. Đặt **tên tài khoản** (nên ghi rõ tên người).
4. Bấm **Tạo Quỹ tiền** → hệ thống cấp mã dạng `QT-…`.
5. Nhân viên đó đăng nhập lại sẽ thấy menu Quỹ tiền.

### 5.2 Tạo Quỹ vàng

1. Vào menu **Quỹ vàng**.
2. Tạo tương tự → mã dạng `QV-…`.
3. **Tùy chọn khi tạo (một số cửa hàng):** «Dùng tồn kho của cửa hàng»  
   - **Bật:** người đó bán theo tồn kho chung cửa hàng (giống lúc chưa tách quỹ).  
   - **Tắt (mặc định):** chỉ bán được hàng Admin đã **cấp** cho quỹ của họ.

### 5.3 Xem sổ theo dõi

- Chọn một tài khoản → xem **biến động** (ai làm, trước/sau, nội dung).
- **Không xóa cứng** lịch sử. Tài khoản test thường được **ẩn** theo quy trình nội bộ, không «xóa sổ».

---

## 6. Cấp vàng cho nhân viên Quỹ vàng

Admin cấp hàng từ **kho cửa hàng** sang từng Quỹ vàng (để nhân viên bán đúng phần mình đang giữ).

1. Vào **Quỹ vàng** → chọn quỹ nhân viên nhận.
2. Chọn một hoặc nhiều sản phẩm + số lượng.
3. Bấm **Cấp (Cộng NV)** → xác nhận.
4. Hệ thống kiểm tra còn hàng trong kho cửa hàng; nếu đủ → tồn trên quỹ nhân viên tăng.

**Thu hồi:** chọn hàng trên quỹ NV → **Thu hồi** → hàng về lại phần quản lý cửa hàng.

### Thứ tự gợi ý trong ngày

```text
1) Admin cấp đủ hàng cho từng Quỹ vàng
2) Quỹ vàng bán trong ca (chỉ hàng đã được cấp — trừ khi TK được phép dùng kho CH)
3) Cuối ca / đổi ca: thu hồi phần chưa bán (nếu cửa hàng yêu cầu)
```

> **Lưu ý:** Hàng **mua từ khách** vào kho cửa hàng **không** tự thành hàng Quỹ vàng được bán. Muốn bán lại phải qua bước **cấp** (hoặc TK được cấu hình dùng kho cửa hàng).

---

## 7. Chuyển vàng giữa hai Quỹ vàng

Dùng khi đổi ca / hỗ trợ quầy: chuyển hàng từ quỹ A sang quỹ B.

1. Vào **Quỹ vàng** → tab **Chuyển vàng**.
2. Chọn quỹ gửi, quỹ nhận, sản phẩm, số lượng, ghi chú nếu cần.
3. Bấm chuyển → có mã `CTCV-…`.
4. **Tồn hai quỹ đổi ngay** (không chờ bên nhận bấm xác nhận trên máy).
5. Có thể **xem trước / in giấy** chứng từ chuyển vàng.

Khác với phiếu yêu cầu thu–chi: CTCV **không** gắn hóa đơn khách; chỉ chuyển nội bộ giữa hai quỹ vàng.

---

## 8. Bán hàng — đủ 2 bước

Đăng nhập **Quỹ vàng** → menu **Bán hàng**.

### Bước A — Quỹ vàng tạo đơn và in phiếu

1. Chọn khách, thêm sản phẩm, kiểm tra tổng tiền như bình thường.
2. Khi Quỹ nhân viên đang bật: trên form **không** chọn «Hình thức thanh toán» / «Trạng thái thu» — phần tiền do Quỹ tiền làm sau.
3. Mở khung xác nhận đơn → bấm **In phiếu** (chưa bấm F9 trên đơn mới).
4. Hệ thống tạo hóa đơn + phiếu `YC-THU-…` đang **chờ**, trạng thái **«Chờ thanh toán»**.
5. Màn **xem trước phiếu** → kiểm tra đúng → **In** giấy.
6. Đơn vào **«Đơn đã lưu»**. Quỹ vàng **được tiếp khách khác**, không ngồi chờ Quỹ tiền.

### Bước B — Quỹ tiền xác nhận đã thu

Làm theo [mục 10](#10-quỹ-tiền--xác-nhận-hoặc-từ-chối-phiếu-yêu-cầu).

### Bước C — Quỹ vàng trả vàng

1. Mở lại đơn trong **«Đơn đã lưu»**.
2. Chỉ khi phiếu thu đã **được xác nhận**, nút **Xác nhận & thanh toán (F9)** mới bật.
3. F9 lúc này = **trả vàng / xuất hàng** (không phải bước chọn tiền).
4. Xong → màn thành công / in **hóa đơn bán** cuối như quy trình cũ.

```text
Quỹ vàng: tạo + In phiếu  →  Quỹ tiền: xác nhận thu  →  Quỹ vàng: F9 trả vàng
```

---

## 9. Mua vào — đủ 2 bước

Đăng nhập **Quỹ vàng** → menu **Mua vào**.

### Bước A — Làm phiếu đến bước hóa đơn mua

1. Chọn khách, dòng hàng, các bước nấu / bỏ nấu theo quy trình cửa hàng đến khi có hóa đơn mua.
2. Không chọn hình thức / trạng thái thu trên form Quỹ vàng.

### Bước B — In phiếu yêu cầu chi

1. Bấm **In phiếu** → tạo `YC-CHI-…` đang chờ + «Chờ thanh toán».
2. Xem trước → In giấy.
3. Phiếu nằm mục **«Đơn mua đang chờ xác nhận»** dưới form — quầy trống nhận khách khác.
4. Lúc này **chưa** nhập kho và **chưa** ghi nhận đã chi tiền.

### Bước C — Quỹ tiền xác nhận đã chi

Làm theo [mục 10](#10-quỹ-tiền--xác-nhận-hoặc-từ-chối-phiếu-yêu-cầu) (phiếu **chi**).

### Bước D — Quỹ vàng hoàn tất Phiếu 02

1. Mở lại đơn từ danh sách chờ.
2. Bấm **Kiểm tra trạng thái** nếu cần — đến khi phiếu chi đã xác nhận.
3. Bật **Xác nhận hóa đơn → Phiếu 02** → nhập kho + số Phiếu 02.
4. In Phiếu 02 / hóa đơn mua theo nhu cầu cửa hàng.

```text
Quỹ vàng: In phiếu YC-CHI  →  Quỹ tiền: xác nhận chi  →  Quỹ vàng: Phiếu 02 (nhập kho)
```

---

## 10. Quỹ tiền — xác nhận hoặc từ chối phiếu yêu cầu

Đăng nhập **Quỹ tiền** (hoặc quản lý) → menu **Quỹ tiền**.

### 10.1 Hàng đợi

- Có phần **YC thu** và **YC chi** đang chờ.
- Mỗi phiếu thường hiện: mã YC, hóa đơn / phiếu mua, khách, số tiền yêu cầu, người tạo (Quỹ vàng).

### 10.2 Xác nhận

1. Mở phiếu đang chờ.
2. Chọn **Hình thức**: Tiền mặt / Chuyển khoản / Thẻ (bắt buộc).
3. Chọn **Đủ** hoặc **Cọc / một phần** + nhập số tiền nếu một phần.
4. Bấm **Xác nhận**.
5. Hệ thống ghi nhận thu/chi vào **sổ tiền cửa hàng** (tiền mặt hoặc ngân hàng tùy hình thức).  
   Quỹ tiền là người **xác nhận**, không cần «có đủ tiền trong quỹ riêng» mới được chi.
6. In / ký giấy phiếu yêu cầu nếu cửa hàng yêu cầu.

### 10.3 Từ chối

1. Nhập **lý do** (bắt buộc).
2. Từ chối → phiếu bị từ chối; chứng từ gắn theo quy tắc hủy chờ thanh toán.
3. Phiếu biến khỏi hàng đợi chờ.

### 10.4 Ai bấm trước khi đang chờ?

| Ai xong trước | Người còn lại thấy gì |
|---------------|------------------------|
| Quỹ vàng **hủy** đơn chờ trước | Quỹ tiền không xác nhận được — báo đơn đã hủy |
| Quỹ tiền **xác nhận** trước | Quỹ vàng không hủy kiểu «chờ thanh toán» được — phải tiếp tục trả vàng / Phiếu 02 |

---

## 11. Cọc / thu thêm / chi thêm

- Đặt cọc hay thu / chi thêm vẫn theo quy tắc hoàn thành hóa đơn **như trước**.
- **Mỗi lần** phát sinh một khoản tiền mới → một phiếu yêu cầu mới → **chỉ Quỹ tiền / quản lý** xác nhận khoản đó.
- Quỹ vàng không «gom» nhiều lần tiền vào một lần bấm xác nhận tiền.

---

## 12. Hủy đơn đang chờ / hủy sau khi xong

| Tình huống | Ai làm | Cách |
|------------|--------|------|
| Bán / mua còn **Chờ thanh toán** (chưa xác nhận tiền) | Quỹ vàng (nút Hủy trên chi tiết — mua) hoặc Quỹ tiền **Từ chối** | Nhập lý do; **chưa** ghi nhận tiền / chưa nhập–xuất kho theo bước cuối |
| Hóa đơn / phiếu **đã xong** (đã xác nhận tiền + đã trả vàng / đã Phiếu 02) | Theo quyền hủy của quản lý | Đảo đúng sổ đã ghi; **không** xóa lịch sử gốc |
| Chuyển vàng (`CTCV`) nhầm | Đã chạy thì xử lý theo quy trình đảo của quản lý | Giữ sổ để đối chiếu |

Khi hủy đơn mua còn chờ: lý do **ít nhất vài ký tự** (hệ thống bắt buộc). Nếu Quỹ tiền vừa xác nhận trước lúc bạn hủy, màn hình báo trạng thái đã đổi — đóng thông báo, tải lại, tiếp tục bước vàng / Phiếu 02.

---

## 13. Tra cứu phiếu thu–chi (Admin)

Menu **QUẢN TRỊ → Quản lý phiếu thu/chi**.

- Chỉ **xem, lọc, phân trang, in lại** — **không** xác nhận / từ chối tại đây.
- Thường thấy: mã YC, Thu/Chi, trạng thái, số tiền, chứng từ, người tạo, người cầm Quỹ tiền / Quỹ vàng, người xác nhận hoặc từ chối, thời gian.
- Bấm một dòng → xem chi tiết + in lại phiếu A4.

Dùng khi cần đối soát «ai tạo / ai cầm quỹ / ai chốt».

---

## 14. Không được làm / dễ nhầm

| Không / dễ sai | Đúng |
|----------------|------|
| Quỹ vàng tự chọn «đã thu đủ» trên form bán khi Quỹ NV đang bật | Chỉ **In phiếu** → chờ Quỹ tiền |
| Bấm F9 trả vàng khi phiếu thu chưa xác nhận | Đợi Quỹ tiền xong rồi mới F9 |
| Nghĩ «In phiếu» = đã giao vàng / đã nhập kho | In phiếu chỉ gửi yêu cầu tiền + lưu đơn chờ |
| Cấp vàng khi kho cửa hàng không còn đủ | Nhập kho trước hoặc giảm số lượng cấp |
| Kỳ vọng hàng mua từ khách tự bán được ngay trên Quỹ vàng | Phải **cấp** (trừ TK được phép dùng kho CH) |
| Dùng màn Quản lý phiếu thu/chi để chốt tiền | Chốt ở menu **Quỹ tiền** |
| Tạo chuyển tiền giữa hai Quỹ tiền (CTCT) mới | Đã **ngừng** — xem §17 |

---

## 15. Checklist nhanh

### Mở ngày (Admin)

- [ ] Quỹ nhân viên **đã bật**
- [ ] Mỗi QT / QV cần dùng đã có tài khoản và login thấy menu
- [ ] Đã **cấp vàng** đủ cho từng Quỹ vàng (nếu dùng chế độ cấp theo quỹ)

### Một đơn bán

- [ ] Quỹ vàng: tạo đơn → **In phiếu** → xem/in giấy → đơn vào «Đơn đã lưu»
- [ ] Quỹ tiền: xác nhận YC-THU (hình thức + Đủ/Cọc)
- [ ] Quỹ vàng: mở lại đơn → **F9 trả vàng** → in hóa đơn cuối

### Một phiếu mua

- [ ] Quỹ vàng: tới bước hóa đơn → **In phiếu** → vào list chờ
- [ ] Quỹ tiền: xác nhận YC-CHI
- [ ] Quỹ vàng: Kiểm tra trạng thái → **Xác nhận HĐ → Phiếu 02** → in Phiếu 02

---

## 16. Câu hỏi thường gặp

**Hỏi: Không thấy menu Quỹ tiền / Quỹ vàng?**  
Đáp: Quỹ nhân viên chưa bật, hoặc nhân viên chưa được tạo tài khoản quỹ, hoặc chưa đăng nhập lại sau khi bật.

**Hỏi: Nút F9 / Phiếu 02 bị xám, bấm không được?**  
Đáp: Phiếu yêu cầu tiền chưa được Quỹ tiền xác nhận. Đợi xác nhận hoặc bấm «Kiểm tra trạng thái» (mua).

**Hỏi: Không cấp được vàng cho NV?**  
Đáp: Kho cửa hàng thiếu đúng sản phẩm / số lượng. Nhập kho hoặc giảm số lượng cấp.

**Hỏi: Quỹ tiền xác nhận báo đơn đã bị Quỹ vàng hủy?**  
Đáp: Quỹ vàng đã hủy lúc còn chờ thanh toán. Không xác nhận lại phiếu đó.

**Hỏi: Quỹ vàng hủy báo hóa đơn đã đổi trạng thái?**  
Đáp: Quỹ tiền đã xác nhận trước. Tải lại đơn và làm tiếp trả vàng / Phiếu 02.

**Hỏi: Xác nhận tiền có bị chặn vì «Quỹ tiền hết tiền» không?**  
Đáp: **Không** theo quy tắc hiện tại. Tiền ghi vào sổ **cửa hàng**; Quỹ tiền là người xác nhận thao tác.

**Hỏi: Đổi hàng (Mua đổi / Bán đổi) thì sao?**  
Đáp: Phần chênh tiền vẫn đi qua xác nhận Quỹ tiền như bán/mua. Kho cập nhật khi đổi hoàn tất — **không** đợi Quỹ tiền mới mới nhập/xuất hàng đổi. Chi tiết đổi hàng xem hướng dẫn P14.

---

## 17. Phụ lục — Việc đã ngừng dùng

Các thao tác dưới đây **không tạo mới** (còn có thể thấy trên lịch sử cũ):

| Việc cũ | Hiện trạng |
|---------|------------|
| Admin **nạp / rút / cấp tiền** vào từng Quỹ tiền NV | Ngừng — không dùng để mở ca |
| **Chuyển tiền** giữa hai Quỹ tiền (`CTCT-…`) | Ngừng tạo mới |
| Admin **nạp / rút vàng tay** vào «bể Admin» trước khi cấp | Ngừng — cấp thẳng theo tồn **kho cửa hàng** |

Nếu trên màn hình còn khối giao diện cũ nhưng bấm bị từ chối: đó là đúng hướng — dùng quy trình mục 4–10 của tài liệu này.

---

## Sơ đồ nhớ nhanh

```text
        Quản lý: bật Quỹ NV · tạo QT/QV · cấp vàng · tra cứu phiếu
                          │
          ┌───────────────┴───────────────┐
          ▼                               ▼
   Quỹ tiền                         Quỹ vàng
   Xác nhận / từ chối               Tạo bán·mua · In phiếu
   phiếu YC-THU / YC-CHI            Sau khi tiền OK → trả vàng / Phiếu 02
          ▲                               │
          └──────── In phiếu YC ──────────┘
```

Hết hướng dẫn vận hành P10 cho người dùng. Chi tiết quyết định kỹ thuật: các file `P10-0x-*.md` cùng thư mục.
