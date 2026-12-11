# Hướng dẫn sử dụng — Mua đổi & Bán đổi

> Dành cho **nhân viên quầy / thu ngân / quản lý cửa hàng** (không cần kiến thức kỹ thuật).  
> Cập nhật: **2026-12-11** · Tham chiếu nghiệp vụ: [`P14-00`](./P14-00-BUY-SELL-EXCHANGE-RECEIVE.md)

---

## Mục lục

1. [Đổi hàng là gì?](#1-đổi-hàng-là-gì)
2. [Khi nào dùng Mua đổi / Bán đổi?](#2-khi-nào-dùng-mua-đổi--bán-đổi)
3. [Vào màn hình nào?](#3-vào-màn-hình-nào)
4. [Các bước làm đổi hàng](#4-các-bước-làm-đổi-hàng)
5. [Chênh lệch tiền (NET) — đọc như thế nào?](#5-chênh-lệch-tiền-net--đọc-như-thế-nào)
6. [Sau khi bấm «Hoàn tất đổi»](#6-sau-khi-bấm-hoàn-tất-đổi)
7. [In chứng từ](#7-in-chứng-từ)
8. [Hủy giao dịch đổi](#8-hủy-giao-dịch-đổi)
9. [Không được làm / dễ nhầm](#9-không-được-làm--dễ-nhầm)
10. [Checklist nhanh](#10-checklist-nhanh)

---

## 1. Đổi hàng là gì?

**Đổi hàng** = trong **một lần** giao dịch:

| Phía | Ý nghĩa thực tế | Hệ thống ghi nhận |
|------|-----------------|-------------------|
| **Hàng khách mang đến** | Khách giao lại món đã mua tại cửa hàng | **Mua vào** (cửa hàng nhận hàng) |
| **Hàng cửa hàng** | Cửa hàng giao món mới cho khách | **Bán ra** (cửa hàng xuất hàng) |

Hai phía chạy **cùng lúc**. Không cần làm riêng một phiếu mua rồi một đơn bán thủ công.

**Ví dụ:** Khách mang nhẫn 0,5 chỉ (đã mua tại CH) đổi lấy mặt dây 0,3 chỉ → cửa hàng nhận nhẫn, giao mặt dây, rồi **thu hoặc trả phần chênh tiền** theo bảng ở mục 5.

---

## 2. Khi nào dùng Mua đổi / Bán đổi?

### Dùng khi

- Khách **đổi** hàng cửa hàng: giao món cũ / mang đến, nhận món khác.
- Hàng khách mang đến là **sản phẩm trong danh mục cửa hàng** (đã bán tại CH / có mã SKU cửa hàng).
- Cần ghi nhận **cả mua lẫn bán** trong một lần thao tác.

### Không dùng khi

| Tình huống | Làm thế nào thay thế |
|------------|----------------------|
| Chỉ **mua vào** (khách bán vàng cho CH, không lấy hàng đổi) | Tab **Mua vào** thường |
| Chỉ **bán ra** (khách mua mới, không giao hàng đổi) | Tab **Bán hàng** thường |
| Vàng / bạc **thị trường** (ngoài catalog cửa hàng) | **Không** đổi — dùng mua thường theo quy trình nấu / TT |
| Hàng ngoài cửa hàng cần **nấu / kiểm định** dài | **Không** đổi — dùng mua thường (có bước nấu) |

> Tab **Mua đổi** và **Bán đổi** cùng một kiểu màn hình đổi. Chọn tab nào cũng được — thao tác giống nhau.

---

## 3. Vào màn hình nào?

| Muốn bắt đầu từ | Menu | Tab |
|-----------------|------|-----|
| Phía mua / nhận hàng khách | **Mua vào** | **Mua đổi** |
| Phía bán / giao hàng CH | **Bán hàng** | **Bán đổi** |

Hai tab này **không** thay thế mua thường / bán thường. Đơn hàng và Phiếu mua vẫn dùng bình thường sau khi đổi xong.

---

## 4. Các bước làm đổi hàng

Làm lần lượt:

### Bước 1 — Chọn khách hàng

1. Mở tab **Mua đổi** hoặc **Bán đổi**.
2. Bấm **Chọn khách hàng** (góc trên).
3. Chọn đúng khách đang giao dịch.

> Nên chọn khách trước khi thêm hàng để chứng từ gắn đúng người.

### Bước 2 — Chọn «Hàng khách mang đến»

1. Bật nút **Hàng khách mang đến**.
2. Ở danh sách sản phẩm bên trái, tìm / quét tem / chọn **món khách giao**.
3. Mỗi lần chọn, món vào cột phải (phía mua vào).
4. Kiểm tra / sửa nếu cần:
   - **KL (chỉ)** — khối lượng
   - **Giá / chỉ** — giá mua hệ thống gợi ý (chỉ sửa khi được phép)
   - **SL** — số lượng
5. Xóa dòng sai bằng biểu tượng thùng rác.

Có thể chọn **nhiều món** phía khách.

### Bước 3 — Chọn «Hàng cửa hàng»

1. Bật nút **Hàng cửa hàng**.
2. Chọn món **cửa hàng giao cho khách** (chỉ hiện hàng còn tồn khi chọn phía bán).
3. Kiểm tra / sửa nếu cần:
   - **Giá / chiếc**
   - **SL** (không vượt quá tồn)
4. Có thể chọn **nhiều món** phía cửa hàng.

### Bước 4 — Xem tổng & chênh lệch

Ở cột phải luôn có:

- **Tổng mua** = tiền cửa hàng tính cho hàng khách mang đến  
- **Tổng bán** = tiền khách phải trả cho hàng cửa hàng giao  
- Dòng chênh lệch (NET) — xem mục 5

Có thể ghi **Ghi chú phiếu** (không bắt buộc).

### Bước 5 — Hoàn tất

1. Xác nhận lại hai phía đã đủ món, giá, KL, SL.
2. Bấm **Hoàn tất đổi**.
3. Đợi thông báo thành công (mã đổi / phiếu mua / đơn hàng).
4. **Không** F5 / đóng tab khi đang «Đang xử lý…».

Nếu lỗi (thiếu tồn, thiếu hàng một phía, giá không hợp lệ…): đọc chữ đỏ trên màn hình, sửa rồi bấm lại.

---

## 5. Chênh lệch tiền (NET) — đọc như thế nào?

Hệ thống tự tính:

```text
Chênh lệch = Tổng mua − Tổng bán
```

| Màn hình hiện | Ý nghĩa vận hành |
|---------------|------------------|
| **Cửa hàng trả khách …** | Tổng mua > tổng bán → CH **trả thêm** tiền cho khách |
| **Khách trả cửa hàng …** | Tổng bán > tổng mua → khách **trả thêm** tiền cho CH |
| **NET 0** | Hai bên cân bằng tiền → **không** thu/chi thêm |

**Ví dụ nhanh**

| Tổng mua (hàng khách) | Tổng bán (hàng CH) | Kết quả |
|-----------------------|--------------------|---------|
| 5.000.000 | 3.000.000 | Cửa hàng trả khách 2.000.000 |
| 3.000.000 | 5.000.000 | Khách trả cửa hàng 2.000.000 |
| 4.000.000 | 4.000.000 | NET 0 — không thu/chi thêm |

Hai tổng **không bắt buộc bằng nhau**. Chỉ cần đúng món và đúng số tiền chênh.

### Tiền sau khi hoàn tất (tóm tắt)

- Có chênh lệch → thu / chi **đúng số chênh** (không thu đủ tổng bán rồi chi đủ tổng mua riêng lẻ).
- NET 0 → không tạo yêu cầu thu/chi 0đ.
- Khi cửa hàng đang dùng **Quỹ nhân viên**: phần chênh đi theo quy trình xác nhận thu/chi như mua/bán (QT xác nhận). Kho vẫn cập nhật khi đổi hoàn tất — **không** đợi QT mới mới nhập/xuất hàng.

---

## 6. Sau khi bấm «Hoàn tất đổi»

Một lần đổi thành công tạo **cặp chứng từ**:

| Chứng từ | Ý nghĩa |
|----------|---------|
| **Phiếu mua** | Hàng khách mang đến đã nhập |
| **Đơn hàng / Hóa đơn bán** | Hàng cửa hàng đã xuất |
| **Mã nhóm đổi** | Liên kết hai phiếu trên (hủy phải hủy cả cặp) |

Kho: hàng khách **vào kho**, hàng CH **ra kho** trong cùng lần hoàn tất.

---

## 7. In chứng từ

Sau khi đổi xong, in đủ bộ vận hành:

| Chứng từ | Bắt buộc? |
|----------|-----------|
| **Biên bản đổi** (hai bảng sản phẩm + chênh lệch) | Có |
| **Hóa đơn / Đơn hàng bán** | Có |
| **Phiếu mua / Phiếu 02** | Có |
| **Phiếu yêu cầu thu/chi (A4)** | Chỉ khi **có chênh lệch** (NET ≠ 0) |

Trên màn đổi sau thành công thường có nút nhanh:

- **In Phiếu mua**
- **In Đơn hàng**

In tem: dùng luồng in tem hiện có; **in tem không làm tăng tồn**.

---

## 8. Hủy giao dịch đổi

- Mở **Phiếu mua** (hoặc đơn liên quan) của lần đổi → chọn **Hủy đổi** (không hủy một phía).
- Hệ thống hủy **cả phiếu mua + đơn bán** cùng nhóm.
- **Không hủy được** nếu hàng đã nhập từ lần đổi đó **đã bán tiếp** cho khách khác — phải xử lý nghiệp vụ trước (liên hệ quản lý).

---

## 9. Không được làm / dễ nhầm

| Không làm | Lý do |
|-----------|--------|
| Dùng đổi cho vàng/bạc **thị trường** | Chỉ đổi hàng **catalog cửa hàng** |
| Mở bước **nấu** trên tab đổi | Đổi dùng path nhận nhanh (hàng đã mua tại CH) |
| Làm mua thường + bán thường rồi “đối trừ tay” thay vì tab đổi | Dễ lệch kho / tiền / chứng từ |
| F5 khi đang soạn đổi | Nháp chỉ trên màn hình — mất hết khi tải lại trang |
| Hủy riêng một phiếu mua hoặc một đơn bán của cặp đổi | Phải **Hủy đổi** cả cặp |
| Sửa giá vượt quyền / vượt mức cho phép | Giống quy tắc mua/bán thường |

### Phân biệt nhanh với mua/bán thường

| | Mua/Bán thường | Mua đổi / Bán đổi |
|--|----------------|-------------------|
| Một chiều | Chỉ mua **hoặc** chỉ bán | **Cả hai** trong một lần |
| Nấu | Có thể có (hàng ngoài / TT) | **Không** — chỉ hàng catalog CH |
| Tiền | Thu/chi theo tổng phiếu | Chỉ thu/chi **phần chênh** |

---

## 10. Checklist nhanh

Trước khi bấm **Hoàn tất đổi**:

- [ ] Đã chọn **đúng khách**
- [ ] Đã có ít nhất 1 món **Hàng khách mang đến**
- [ ] Đã có ít nhất 1 món **Hàng cửa hàng** (còn tồn)
- [ ] KL / giá / SL đã kiểm
- [ ] Dòng chênh lệch (trả khách / khách trả / NET 0) **đúng ý nghiệp vụ**
- [ ] Ghi chú (nếu cần)

Sau khi thành công:

- [ ] In **biên bản đổi**
- [ ] In **đơn hàng / HĐ bán**
- [ ] In **phiếu mua / Phiếu 02**
- [ ] Nếu có chênh tiền → theo dõi thu/chi (và in A4 nếu quy trình cửa hàng yêu cầu)
- [ ] Giao hàng / nhận hàng vật lý khớp chứng từ

---

## Phụ lục — Câu hỏi thường gặp

**Hỏi: Mua đổi và Bán đổi khác nhau thế nào?**  
Trả lời: Cùng một chức năng đổi. Chỉ khác chỗ vào menu (**Mua vào** hay **Bán hàng**). Thao tác trên màn giống nhau.

**Hỏi: Phải chọn đủ hai phía không?**  
Có. Thiếu một phía thì không hoàn tất được.

**Hỏi: Tổng mua và tổng bán phải bằng nhau không?**  
Không. Hệ thống tính chênh và hướng dẫn ai trả ai.

**Hỏi: Khách chỉ đổi ngang giá (NET 0) thì sao?**  
Vẫn hoàn tất bình thường; không phát sinh thu/chi thêm.

**Hỏi: Làm nhầm, muốn hủy?**  
Dùng **Hủy đổi** trên chứng từ của nhóm đổi. Nếu hàng nhập đã bán tiếp thì hệ thống sẽ chặn — báo quản lý.

**Hỏi: Đổi xong kho đã đổi chưa khi Quỹ tiền chưa xác nhận?**  
Kho đã cập nhật khi **Hoàn tất đổi**. Phần xác nhận tiền (nếu có) là bước quỹ riêng, không “giữ kho lại”.
