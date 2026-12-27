# Hướng dẫn sử dụng — Đa cơ sở (Cơ sở chính + Cơ sở 2, 3…)

> Dành cho **quản trị / quản lý cơ sở / nhân viên quầy** (không cần kiến thức kỹ thuật).  
> Cập nhật: **2026-12-27** · Nghiệp vụ đã chốt: [`P22-00`](./P22-00-MULTI-BRANCH.md)

Hướng dẫn này chỉ nói **phần đa cơ sở**: ai làm ở đâu, xem số liệu cơ sở nào, chuyển vàng giữa các cửa hàng. Cách bán, mua, quỹ nhân viên, đổi hàng… giữ nguyên như trước.

---

## Mục lục

1. [Đa cơ sở là gì?](#1-đa-cơ-sở-là-gì)
2. [Ai làm việc gì?](#2-ai-làm-việc-gì)
3. [Dùng chung và dùng riêng](#3-dùng-chung-và-dùng-riêng)
4. [Đăng nhập và biết mình đang ở cơ sở nào](#4-đăng-nhập-và-biết-mình-đang-ở-cơ-sở-nào)
5. [Quản trị: chọn «cơ sở đang làm việc»](#5-quản-trị-chọn-cơ-sở-đang-làm-việc)
6. [Quản trị: tạo, sửa, ngừng cơ sở](#6-quản-trị-tạo-sửa-ngừng-cơ-sở)
7. [Tạo tài khoản nhân viên và Quản lý cơ sở](#7-tạo-tài-khoản-nhân-viên-và-quản-lý-cơ-sở)
8. [Chuyển nhân viên sang cơ sở khác](#8-chuyển-nhân-viên-sang-cơ-sở-khác)
9. [Bán, mua, kho, hóa đơn tại từng cơ sở](#9-bán-mua-kho-hóa-đơn-tại-từng-cơ-sở)
10. [Khách hàng, Phiếu 02, mã giảm giá](#10-khách-hàng-phiếu-02-mã-giảm-giá)
11. [Luân chuyển vàng giữa các cơ sở](#11-luân-chuyển-vàng-giữa-các-cơ-sở)
12. [Nhận hàng bị thiếu — phiếu lệch](#12-nhận-hàng-bị-thiếu--phiếu-lệch)
13. [Xem báo cáo, Dashboard, hóa đơn, dòng tiền](#13-xem-báo-cáo-dashboard-hóa-đơn-dòng-tiền)
14. [In chứng từ: địa chỉ và hotline](#14-in-chứng-từ-địa-chỉ-và-hotline)
15. [Không được làm / dễ nhầm](#15-không-được-làm--dễ-nhầm)
16. [Checklist nhanh](#16-checklist-nhanh)
17. [Câu hỏi thường gặp](#17-câu-hỏi-thường-gặp)

---

## 1. Đa cơ sở là gì?

Cửa hàng có **một Cơ sở chính** và có thể có thêm **Cơ sở 2, Cơ sở 3…**

Mỗi cơ sở có **kho vàng, tiền, hóa đơn, ca làm, quỹ nhân viên riêng**. Nhân viên Cơ sở 2 **không** bán hàng đang nằm kho Cơ sở chính, và **không** xem doanh thu của cơ sở khác.

**Ví dụ:** Khách mua nhẫn tại Cơ sở 2. Hóa đơn, tồn kho, tiền thu đều thuộc Cơ sở 2. Nhân viên Cơ sở chính không thấy món nhẫn đó trên kho của mình.

Hiện hệ thống đang có:

| Tên trên màn hình | Mã | Tiền tố chứng từ |
|-------------------|----|------------------|
| **Cơ sở chính** | MAIN | Không có (giữ số như cũ, ví dụ `HD006532`) |
| **Cơ sở 2** | CS2 | `CS2-` (ví dụ `CS2-HD000001`) |
| **Cơ sở 3** | CS3 | `CS3-` |

Cách làm việc bán / mua / in tem **không đổi**. Chỉ đổi **cơ sở nào được dùng kho và tiền đó**.

---

## 2. Ai làm việc gì?

| Vai trò trên màn hình | Được làm | Không được làm |
|-----------------------|----------|----------------|
| **Nhân viên** | Bán, mua, xem kho / kiểm kê / lịch sử kho, in tem, khách hàng, hóa đơn, quỹ (nếu được giao) **tại cơ sở của mình** | Xem cơ sở khác; vào menu quản trị; luân chuyển vàng |
| **Quản lý cơ sở** | Mọi việc Nhân viên làm tại cơ sở mình; **xem** các tab quản lý của cơ sở mình; **tạo / sửa / tắt nhân viên** tại cơ sở mình; **xuất / nhận / hủy** phiếu luân chuyển của cơ sở mình | Sửa sản phẩm, mã giảm giá, dòng tiền, nhập hàng, điều chỉnh kho, kiểm kê ghi kho; vào **Quản lý cơ sở**; xem cơ sở khác hoặc Cơ sở chính |
| **Quản trị (chỉ xem)** | Xem mọi cơ sở; đổi cơ sở trên thanh trên cùng để xem; chọn **Tất cả cơ sở** trên báo cáo / Dashboard / hóa đơn / dòng tiền | Sửa dữ liệu; xuất / nhận luân chuyển; tạo nhân viên |
| **Quản trị** | Mọi việc trên mọi cơ sở. Mặc định đang làm việc tại **Cơ sở chính**; muốn làm ở cơ sở phụ thì chọn lại trên thanh trên cùng | Ngừng Cơ sở chính |

### Menu mỗi vai trò thấy

**Nhân viên** (menu chính): Bán hàng · Mua vào · Kho hàng · In tem · Khách hàng · Hóa đơn · Quỹ tiền / Quỹ vàng (nếu được giao). Không có Dashboard, Báo cáo, hay nhóm QUẢN TRỊ.

**Quản lý cơ sở** thấy Dashboard, Báo cáo và hầu hết tab QUẢN TRỊ, **trừ** «Quản lý cơ sở». Trên các tab quản lý, nút tạo / sửa / nạp tiền thường **ẩn** hoặc hiện dòng «chỉ xem».

**Quản trị** và **Quản trị (chỉ xem)** thấy đủ menu, kể cả **Quản lý cơ sở** và **Luân chuyển vàng**.

---

## 3. Dùng chung và dùng riêng

### Dùng chung mọi cơ sở

| Hạng mục | Ý nghĩa thực tế |
|----------|-----------------|
| **Khách hàng** | Một khách mua ở Cơ sở chính hay Cơ sở 2 vẫn là **cùng một hồ sơ**. Tổng mua và hạng khách tính **gộp mọi cơ sở** |
| **Phiếu 02** | Mọi cơ sở xem được tất cả Phiếu 02 |
| **Sản phẩm / mã hàng / danh mục / bảng giá** | Cùng danh sách hàng, cùng giá. Chỉ **số lượng tồn** tách theo cơ sở |
| **Cài đặt hệ thống** | Một cấu hình chung (giờ làm, quỹ nhân viên, OTP…) |

### Riêng từng cơ sở

Kho vàng · tiền quỹ · hóa đơn · phiếu mua · báo cáo · Dashboard · ca làm · quỹ tiền/vàng nhân viên · mã giảm giá · nhà cung cấp · công nợ · nhật ký làm việc liên quan giao dịch của cơ sở đó.

**Ví dụ tồn kho:** Mã `TLKVTS001876` có 1 chiếc ở Cơ sở chính thì Cơ sở 2 **không** bán được chiếc đó, trừ khi đã luân chuyển sang Cơ sở 2 và Cơ sở 2 đã xác nhận nhận.

---

## 4. Đăng nhập và biết mình đang ở cơ sở nào

1. Mở trang đăng nhập, nhập email và mật khẩu như trước.
2. Sau khi vào, nhìn **thanh trên cùng**: có biểu tượng tòa nhà và tên cơ sở.

| Vai trò | Thanh trên cùng hiện gì |
|---------|-------------------------|
| Nhân viên, Quản lý cơ sở | **Chỉ tên cơ sở** của mình (không chọn được cơ sở khác) |
| Quản trị, Quản trị (chỉ xem) | **Ô chọn** tên cơ sở — đây là «cơ sở đang làm việc» |

Nhân viên **không** chọn cơ sở lúc đăng nhập. Cơ sở đã được gán khi tạo tài khoản.

---

## 5. Quản trị: chọn «cơ sở đang làm việc»

Quản trị mặc định làm việc tại **Cơ sở chính**.

**Khi nào phải đổi:** muốn bán, mua, nhập kho, thu nợ, hủy hóa đơn, xem kho **của Cơ sở 2** thì phải chọn **Cơ sở 2** trước.

### Cách làm

1. Bấm ô tên cơ sở trên thanh trên cùng.
2. Chọn **Cơ sở 2** (hoặc cơ sở cần làm).
3. Màn hình tải lại. Mọi thao tác sau đó tính cho cơ sở vừa chọn.
4. Xong việc ở cơ sở phụ, chọn lại **Cơ sở chính**.

**Ví dụ:** Khách cầm hóa đơn nợ của Cơ sở 2 đến quầy Cơ sở chính. Nhân viên Cơ sở chính **không** thu được. Quản trị chọn **Cơ sở 2** trên thanh trên cùng rồi mới thu nợ / giao hàng / hủy.

Nếu chọn nhầm cơ sở, hệ thống báo dạng: «Chứng từ thuộc Cơ sở 2, xử lý tại cơ sở đó.»

---

## 6. Quản trị: tạo, sửa, ngừng cơ sở

Vào menu QUẢN TRỊ → **Quản lý cơ sở**.

### Tạo cơ sở mới

1. Bấm **Thêm cơ sở**.
2. Điền:
   - **Mã cơ sở** — ví dụ `CS4` (sau khi lưu **không sửa được**)
   - **Tiền tố chứng từ** — ví dụ `CS4-` (sau khi lưu **không sửa được**)
   - **Tên cơ sở**
   - **Địa chỉ** và **Hotline** — bắt buộc với cơ sở phụ (in trên hóa đơn / tem)
3. Bấm **Lưu**.

Cơ sở mới bắt đầu với kho, quỹ, mã giảm giá, nhân viên… **bằng 0**. Khách hàng và Phiếu 02 vẫn dùng chung.

### Sửa cơ sở

Bấm **Sửa**. Được đổi **tên, địa chỉ, hotline**. Không đổi mã và tiền tố.

Cơ sở chính giữ địa chỉ in sẵn: **322 Nguyễn Trãi, Phường Đại Mỗ** và hotline **099.568.2568**.

### Ngừng cơ sở phụ

Chỉ Quản trị. Cơ sở chính **không** ngừng được.

Trước khi bấm **Ngừng**:

- Đóng hết **ca đang mở** tại cơ sở đó.
- Không còn phiếu luân chuyển **Đang vận chuyển** hoặc **Đang kiểm tra lệch**.

Khi bấm **Ngừng cơ sở**, hệ thống:

1. Đưa vàng đang giữ trên quỹ nhân viên về kho cơ sở đó.
2. Chuyển tiền quỹ về Cơ sở chính.
3. Tạo phiếu luân chuyển đóng cơ sở: toàn bộ hàng còn tồn gửi về **Cơ sở chính** (Cơ sở chính phải **quét nhận** như phiếu luân chuyển thường).
4. Chuyển mọi nhân viên của cơ sở đó về Cơ sở chính.
5. Đánh dấu cơ sở **Ngừng hoạt động**.

Hóa đơn cũ **vẫn ghi tên cơ sở đã bán**. Sau khi cơ sở phụ đã ngừng, Cơ sở chính được xử lý tiếp (thu nợ, giao cọc…) trên các chứng từ đó.

Phiếu đóng cơ sở **không hủy** được bằng nút Hủy trên màn Luân chuyển vàng.

---

## 7. Tạo tài khoản nhân viên và Quản lý cơ sở

Vào **Nhân viên**.

### Quản trị tạo tài khoản

1. Tạo nhân viên như trước (họ tên, email, mật khẩu…).
2. Chọn **Vai trò**: Nhân viên · Quản lý cơ sở · Quản trị · Quản trị (chỉ xem).
3. Chọn **Cơ sở** (bắt buộc với Nhân viên và Quản lý cơ sở).
4. Quản trị / Quản trị (chỉ xem) luôn thuộc mọi cơ sở — ô Cơ sở hiện **Tất cả cơ sở**.
5. Lưu. Người đó đăng nhập sẽ làm việc đúng cơ sở đã gán.

**Quản lý cơ sở** chỉ được tạo khi chọn một cơ sở phụ (hoặc cơ sở được phép). Không tạo Quản lý cơ sở cho việc «xem hết các cửa hàng» — việc đó thuộc Quản trị (chỉ xem).

### Quản lý cơ sở tạo nhân viên

1. Vào **Nhân viên**.
2. Chỉ tạo được vai trò **Nhân viên**. Ô Cơ sở khóa sẵn cơ sở của mình.
3. Nhân viên mới chỉ thấy dữ liệu cơ sở đó.

Trên danh sách, dòng của chính Quản lý cơ sở hiện **Chỉ xem**. Quản lý cơ sở **không** sửa được tài khoản Quản trị hay Quản lý cơ sở khác.

Quản trị lọc danh sách bằng ô **Cơ sở: Tất cả**. Quản lý cơ sở không có ô lọc này vì chỉ thấy người của mình.

---

## 8. Chuyển nhân viên sang cơ sở khác

Chỉ **Quản trị**. Mở sửa nhân viên → đổi ô **Cơ sở** → Lưu.

Giao dịch cũ **vẫn thuộc cơ sở cũ**. Nhân viên chỉ làm việc mới tại cơ sở mới.

Hệ thống **không cho chuyển** nếu còn việc dở, ví dụ:

- Ca đang mở
- Quỹ tiền hoặc quỹ vàng nhân viên còn số dư
- Yêu cầu thu / chi hoặc điều chỉnh quỹ chờ duyệt
- Phiếu chuyển quỹ chờ xác nhận
- Đơn giữ
- Phiên quỹ tiền đang mở

Thông báo lỗi sẽ nêu đúng việc còn dở. Xử lý hết rồi chuyển lại.

---

## 9. Bán, mua, kho, hóa đơn tại từng cơ sở

### Bán hàng và mua vào

Làm như trước trên **Bán hàng** / **Mua vào**. Hàng bán ra phải **đang tồn tại kho cơ sở đang làm việc**.

- Nhân viên Cơ sở 2 chỉ bán hàng kho Cơ sở 2.
- Quản trị muốn bán hàng Cơ sở 2: chọn **Cơ sở 2** trên thanh trên cùng trước.

Mua vàng từ khách vào **kho cơ sở đang làm việc**.

### Kho hàng

| Việc | Ai làm |
|------|--------|
| Xem tồn, lịch sử biến động | Nhân viên / Quản lý cơ sở: kho cơ sở mình. Quản trị: kho cơ sở đang chọn |
| **Nhập hàng**, **Nhập sản phẩm phụ**, **Điều chỉnh kho**, ghi **Kiểm kê kho** | **Quản trị** |
| Nhân viên | Không thấy tab Nhập hàng |

Hàng mới vào cơ sở phụ theo quy trình cửa hàng: **nhập tại Cơ sở chính**, rồi **luân chuyển** sang cơ sở phụ (mục 11). Không tự ý «thêm tồn» cho mã chưa từng có tại cơ sở đó.

### Hóa đơn và xử lý tiếp

Thu nợ, giao hàng đặt cọc, giao đặt trước, hủy hóa đơn / phiếu mua, in lại: **chỉ làm tại cơ sở đã tạo chứng từ**.

Khách mua ở Cơ sở 2 rồi sang Cơ sở chính đòi giao hàng: Cơ sở chính không giao được. Bảo khách quay lại Cơ sở 2, hoặc nhờ Quản trị đổi sang Cơ sở 2 để xử lý.

### Số chứng từ

- Cơ sở chính: giữ dạng cũ (`HD…`, `LC…`…).
- Cơ sở phụ: thêm tiền tố, ví dụ Cơ sở 2 → `CS2-HD…`, `CS2-LC…`.

Nhìn số phiếu là biết chứng từ thuộc cơ sở nào.

---

## 10. Khách hàng, Phiếu 02, mã giảm giá

### Khách hàng

Mọi cơ sở tìm được cùng một khách. Trong hồ sơ khách, lịch sử giao dịch có cột **Cơ sở** — biết đơn đó bán ở cửa hàng nào.

Xem được lịch sử mọi cơ sở. **Bấm xử lý tiếp** (thu nợ, giao hàng…) vẫn phải đúng cơ sở tạo đơn.

### Phiếu 02

Dùng chung. Mọi cơ sở xem được.

### Mã giảm giá (voucher)

- Chỉ **Quản trị** tạo / sửa. Quản lý cơ sở **xem**, không tạo.
- Mã tạo khi đang làm việc tại Cơ sở 2 thì **chỉ dùng khi bán tại Cơ sở 2**.
- Đưa mã Cơ sở 2 sang quầy Cơ sở chính: hệ thống từ chối, báo mã chỉ dùng tại cơ sở tạo voucher.

---

## 11. Luân chuyển vàng giữa các cơ sở

Chỉ chuyển **Cơ sở chính ↔ cơ sở phụ**. **Không** chuyển thẳng Cơ sở 2 sang Cơ sở 3.

Ai được bấm nút: **Quản trị** hoặc **Quản lý cơ sở** của đúng cơ sở đang gửi / đang nhận. Nhân viên và Quản trị (chỉ xem) xem được danh sách nếu vào được menu, nhưng không xuất / nhận.

Vào QUẢN TRỊ → **Luân chuyển vàng**.

Luân chuyển gồm **2 bước**. Hàng chỉ vào kho bên nhận khi bên nhận đã xác nhận.

### Bước 1 — Cơ sở gửi xuất kho

1. Đúng cơ sở đang gửi (Quản trị phải chọn cơ sở gửi trên thanh trên cùng).
2. Mục **Xuất luân chuyển**:
   - Chọn **Cơ sở nhận**
   - Chọn **Hàng tồn**
   - Nếu hàng có tem: chọn **MSP**; nếu không: nhập **Số lượng**
   - Bấm **Thêm dòng** (làm lại nếu gửi nhiều món)
   - Có thể ghi **Ghi chú phiếu**
3. Bấm **Xuất kho**.

Phiếu chuyển sang **Đang vận chuyển**. Hàng **trừ kho bên gửi**, **chưa** cộng kho bên nhận, **chưa bán được** ở cả hai bên.

Cơ sở gửi được bấm **Hủy** khi phiếu còn **Đang vận chuyển** (trừ phiếu đóng cơ sở). Hủy thì hàng hoàn về kho bên gửi.

### Bước 2 — Cơ sở nhận xác nhận

1. Người nhận đăng nhập đúng cơ sở nhận (Quản trị chọn cơ sở nhận).
2. Mục **Chờ nhận** hiện phiếu.
3. Hàng có MSP: nhập / quét mã vào ô **Quét MSP** → bấm **Quét**. Làm từng món.
4. Hàng không MSP: bấm **Nhận đủ** trên dòng đó.
5. Bấm **Xác nhận nhận**.

Món đã quét / nhận đủ vào kho bên nhận và **bán được ngay**. Phiếu thành **Đã nhận**.

**Ví dụ:** Cơ sở chính gửi 2 nhẫn sang Cơ sở 2. Sau bước 1, Cơ sở chính hết 2 nhẫn đó; Cơ sở 2 chưa bán được. Sau bước 2 đủ 2 nhẫn, Cơ sở 2 mới bán được.

---

## 12. Nhận hàng bị thiếu — phiếu lệch

Khi nhận, nếu thiếu món: vẫn bấm **Xác nhận nhận** được.

- Món đã quét: vào kho bên nhận, bán được.
- Món thiếu: khóa **Đang kiểm tra lệch**, chưa thuộc kho bán của cơ sở nào.

Quản trị thấy số đỏ trên menu **Quản lý vàng**. Vào **Quản lý vàng** → tab **Kiểm tra lệch**.

Mỗi dòng lệch, Quản trị chọn **một** cách:

| Nút | Khi nào dùng | Kết quả |
|-----|----------------|---------|
| **Đã tìm thấy** | Món thất lạc đã thấy lại | Vào kho cơ sở nhận |
| **Hoàn cơ sở gửi** | Bên gửi chưa gửi đủ | Hoàn kho cơ sở gửi — **bắt buộc nhập Lý do** |
| **Xuất hủy** | Mất / hỏng, không về kho | Xuất hủy có sổ kho — **bắt buộc nhập Lý do** |

Quản lý cơ sở **không** tự xử lý lệch. Báo Quản trị.

Phiếu lệch đã xử lý vẫn lưu lịch sử, không xóa.

---

## 13. Xem báo cáo, Dashboard, hóa đơn, dòng tiền

### Nhân viên

Không vào Dashboard / Báo cáo / Dòng tiền.

### Quản lý cơ sở

Xem Dashboard, Báo cáo, Hóa đơn, Dòng tiền **của cơ sở mình**. Không chọn «Tất cả cơ sở». Trên **Quản lý dòng tiền** chỉ xem — không **Nạp tiền / Rút tiền / Chuyển tiền**.

### Quản trị và Quản trị (chỉ xem)

Mặc định số liệu theo **cơ sở đang làm việc**.

Trên Dashboard, Báo cáo, Hóa đơn, Dòng tiền có ô:

- **Cơ sở đang làm việc** — chỉ số cơ sở đang chọn trên thanh trên cùng
- **Tất cả cơ sở** — cộng gộp mọi cửa hàng

Khi xuất Excel (hóa đơn, báo cáo giao dịch, dòng tiền, lịch sử khách…) có cột **Cơ sở**.

**Ví dụ:** Muốn biết doanh thu riêng Cơ sở 2: chọn Cơ sở 2 trên thanh trên cùng, để ô xem là **Cơ sở đang làm việc**. Muốn biết cả chuỗi: chọn **Tất cả cơ sở**.

---

## 14. In chứng từ: địa chỉ và hotline

Hóa đơn, tem, phiếu in lấy địa chỉ / hotline **theo cơ sở của chứng từ**.

- Cơ sở chính: luôn in **322 Nguyễn Trãi…** và **099.568.2568**.
- Cơ sở phụ: in địa chỉ và hotline đã nhập ở **Quản lý cơ sở**.

Nếu cơ sở phụ **chưa nhập** địa chỉ / hotline, bản in tạm dùng **tên cơ sở** (tem có thể hiện dạng `Đc: Cơ sở 2`) và hotline để trống. Quản trị vào **Quản lý cơ sở** → **Sửa** → điền địa chỉ và hotline thật trước khi in cho khách.

---

## 15. Không được làm / dễ nhầm

| Sai | Đúng |
|-----|------|
| Nhân viên Cơ sở 2 đăng nhập rồi tìm hàng kho Cơ sở chính để bán | Chỉ bán hàng đang tồn kho Cơ sở 2. Cần hàng thì luân chuyển |
| Khách cầm hóa đơn Cơ sở 2 đến Cơ sở chính đòi hủy / thu nợ | Xử lý tại Cơ sở 2, hoặc Quản trị đổi sang Cơ sở 2 |
| Chuyển vàng thẳng Cơ sở 2 → Cơ sở 3 | Về Cơ sở chính trước, rồi mới gửi sang cơ sở kia |
| Xuất kho xong coi như bên kia đã có hàng | Phải chờ bên nhận quét / nhận đủ và **Xác nhận nhận** |
| Quản lý cơ sở tự tạo mã giảm giá hoặc nạp quỹ | Chỉ xem; nhờ Quản trị |
| Quản trị đang để Cơ sở chính mà thu nợ hộ Cơ sở 2 | Đổi «cơ sở đang làm việc» sang Cơ sở 2 trước |
| Dùng voucher Cơ sở 2 khi bán ở Cơ sở chính | Mỗi mã chỉ dùng tại cơ sở đã tạo mã |
| Tưởng khách mua ở cửa hàng khác thì mất hạng | Hạng và tổng mua tính gộp mọi cơ sở |
| Ngừng cơ sở khi còn ca mở hoặc hàng đang trên đường | Đóng ca, nhận / xử lý hết phiếu luân chuyển rồi mới ngừng |
| Sửa mã cơ sở hoặc tiền tố sau khi đã tạo | Không sửa được. Tạo đúng ngay từ đầu |

---

## 16. Checklist nhanh

### Đầu ngày — Nhân viên / Quản lý cơ sở

- [ ] Đăng nhập, nhìn thanh trên cùng đúng tên cơ sở của mình
- [ ] Kho hàng hiện đúng hàng cửa hàng mình
- [ ] Bán / mua như quy trình cũ

### Đầu ngày — Quản trị

- [ ] Thanh trên cùng đang là cơ sở mình sắp làm việc
- [ ] Nếu in cho cơ sở phụ: địa chỉ và hotline đã điền đủ

### Khi chuyển vàng

- [ ] Bên gửi: chọn đúng cơ sở nhận → Thêm dòng → Xuất kho
- [ ] Hàng trên đường: không bán ở cả hai bên
- [ ] Bên nhận: quét từng MSP (hoặc Nhận đủ) → Xác nhận nhận
- [ ] Thiếu món: vẫn xác nhận; báo Quản trị vào Kiểm tra lệch

### Khi khách mang chứng từ cơ sở khác

- [ ] Không xử lý tại quầy sai cơ sở
- [ ] Hướng khách về đúng cửa hàng, hoặc nhờ Quản trị đổi cơ sở đang làm việc

### Khi xem doanh thu

- [ ] Quản lý cơ sở: số liệu đã là cơ sở mình
- [ ] Quản trị: chọn đúng «Cơ sở đang làm việc» hoặc «Tất cả cơ sở» trước khi đọc / xuất Excel

---

## 17. Câu hỏi thường gặp

**Nhân viên có chọn cơ sở lúc đăng nhập không?**  
Không. Cơ sở gắn sẵn trên tài khoản.

**Quản trị quên đổi cơ sở thì bán vào đâu?**  
Vào cơ sở đang hiện trên thanh trên cùng. Mặc định là Cơ sở chính.

**Cơ sở 2 mới mở, kho có sẵn hàng Cơ sở chính không?**  
Không. Kho cơ sở phụ bắt đầu từ 0. Hàng sang bằng mua vào tại cơ sở đó, hoặc luân chuyển từ Cơ sở chính.

**Hai cơ sở có dùng chung một khách không?**  
Có. Tìm SĐT ở cửa hàng nào cũng ra. Lịch sử ghi rõ từng đơn thuộc cơ sở nào.

**Hạng khách tính riêng từng cửa hàng?**  
Không. Tổng mua mọi cơ sở cộng lại.

**Số hóa đơn Cơ sở 2 có trùng Cơ sở chính không?**  
Không. Cơ sở phụ có tiền tố riêng (`CS2-`, `CS3-`).

**Quản lý cơ sở có nhập hàng vào kho không?**  
Không. Nhập hàng, điều chỉnh kho, ghi kiểm kê do Quản trị. Quản lý cơ sở bán, mua, xem kho, quản lý nhân viên cơ sở mình, và luân chuyển vàng.

**Quản trị (chỉ xem) có xuất luân chuyển được không?**  
Không. Chỉ xem.

**Hủy phiếu luân chuyển khi hàng đã tới nơi?**  
Không. Chỉ hủy khi còn **Đang vận chuyển** và chưa phải phiếu đóng cơ sở.

**Ngừng Cơ sở 2 thì hóa đơn cũ mất không?**  
Không. Hóa đơn vẫn còn, vẫn biết là của Cơ sở 2. Sau khi ngừng, Cơ sở chính được xử lý tiếp các chứng từ còn dở.

**In hóa đơn Cơ sở 2 mà vẫn thấy địa chỉ 322 Nguyễn Trãi?**  
Chứng từ đó thuộc Cơ sở chính, hoặc đang in nhầm cơ sở. Hóa đơn Cơ sở 2 phải in địa chỉ Cơ sở 2 (sau khi đã nhập địa chỉ).

**Cần xem tổng doanh thu cả 3 cửa hàng?**  
Quản trị hoặc Quản trị (chỉ xem): vào Báo cáo / Dashboard, chọn **Tất cả cơ sở**.
