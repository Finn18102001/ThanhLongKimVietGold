# Hướng dẫn tạo tài khoản & sử dụng Quản lý Quỹ vàng

Tài liệu áp dụng cho hệ thống POS **Thăng Long Kim Việt** (`/fund-gold`).

---

## 1. Điều kiện trước khi sử dụng

1. **Bật tính năng Quỹ nhân viên:**
   - Vào **Cài đặt** (`/settings`) → mục **Quỹ nhân viên** → bật **Feature Flag Quỹ nhân viên**.
   - Lưu ý: nút bật/tắt P10 hiện **chỉ tài khoản `tuananh18101@gmail.com`** được phép thao tác (theo `SettingsPage.tsx`).
   - Khi flag tắt, màn hình Quỹ vàng hiển thị thông báo tắt và hệ thống chạy theo luồng kho chung AS-IS.
2. **Có tài khoản nhân viên đang hoạt động:**
   - Nếu nhân viên chưa có tài khoản POS, Admin vào **Nhân viên** (`/employees`) → tạo nhân viên (email, họ tên, vai trò `STAFF`, trạng thái đang hoạt động).
   - Chỉ nhân viên đã có hồ sơ trong danh sách nhân viên đang hoạt động mới chọn được để tạo Quỹ vàng.

---

## 2. Cách tạo tài khoản Quỹ vàng

1. Admin đăng nhập và mở menu **Quản lý quỹ vàng** (`/fund-gold`).
2. Ở cột trái (sidebar danh sách tài khoản quỹ), bấm nút **«+ Tạo Quỹ vàng NV»** ở cuối danh sách. (Nút bị vô hiệu nếu không còn nhân viên nào chưa có tài khoản quỹ.)
3. Trong form vừa hiện ra:
   - **Chọn nhân viên** (dropdown `Chọn nhân viên…`, chỉ liệt kê nhân viên chưa có Quỹ vàng).
   - **Tên TK**: hệ thống tự điền `«Tên nhân viên» tài khoản quỹ vàng test` khi chọn nhân viên; có thể sửa lại tên.
   - **Dùng tồn kho của cửa hàng** (checkbox, mặc định tắt):
     - **Tắt:** NV chỉ thao tác trên vàng đã được Admin **cấp** riêng vào quỹ của mình.
     - **Bật:** Quỹ này dùng trực tiếp tồn kho chung của cửa hàng.
4. Bấm **Tạo** (hoặc **Huỷ** để thoát). Sau khi tạo, tài khoản mới xuất hiện trong danh sách bên trái.
5. Nhân viên đăng nhập bằng email của mình sẽ thấy và truy cập được **Quỹ vàng** (`/fund-gold`).

> Tài khoản **Pool Admin** (`ADMIN_POOL`) được hệ thống tạo sẵn và chỉ xem sổ; không tạo mới bằng form này.

---

## 3. Phân quyền truy cập

| Vai trò | Quyền trong tab Quản lý Quỹ vàng |
| :--- | :--- |
| **Admin** | Xem toàn bộ các tài khoản quỹ (`ADMIN_POOL` + tất cả `STAFF`); tạo/sửa tài khoản quỹ; phân bổ/thu hồi vàng từ kho; tạo chứng từ chuyển vàng (CTCV); kiểm kê quỹ; xem toàn bộ sổ biến động. |
| **Nhân viên (STAFF) được gán Quỹ vàng** | Chỉ xem tồn quỹ, sổ biến động và kiểm kê của **chính tài khoản quỹ của mình**; tạo/xác nhận chứng từ chuyển vàng (CTCV) theo quyền cho phép. Không tạo tài khoản quỹ mới và không tự phân bổ từ kho chung. |
| **Nhân viên chưa được gán Quỹ vàng** | Không vào được `/fund-gold` (hệ thống tự điều hướng về trang mặc định). |

---

## 4. Hướng dẫn sử dụng các chức năng chính

### 4.1. Xem tồn quỹ
- Chọn **tài khoản quỹ** ở danh sách đầu trang để xem danh sách mã hàng (SKU) hiện đang có tồn (`quantity > 0`) trên tài khoản đó, kèm cột tồn kho chung tham chiếu (`storeQuantity`).

### 4.2. Phân bổ / Thu hồi vàng (Admin)
- **Phân bổ (Kho → Quỹ vàng):** Chọn tài khoản quỹ nhận → tìm và tick chọn các SKU + nhập số lượng cần giao → xác nhận. Tồn trên tài khoản quỹ tăng lên và được ghi nhận vào **Sổ biến động**.
- **Thu hồi (Quỹ vàng → Kho):** Chọn tài khoản quỹ nguồn → chọn SKU + số lượng cần thu hồi về kho chung → xác nhận.
- *Lưu ý:* Sản phẩm phụ (`ACCESSORY`) bị loại trừ, không đưa vào Quỹ vàng.

### 4.3. Chứng từ chuyển vàng nội bộ (CTCV)
- Dùng khi chuyển vàng giữa các tài khoản quỹ (Admin Pool ↔ Nhân viên hoặc Nhân viên ↔ Nhân viên).
- Chọn **Quỹ nguồn**, **Quỹ đích**, chọn SKU & số lượng, nhập **Nội dung** → tạo phiếu **CTCV**.
- Sau khi tạo có thể bấm **In chứng từ** để xem bản in CTCV.

### 4.4. Kiểm kê quỹ vàng
- Chọn tài khoản quỹ → nhập số lượng kiểm đếm thực tế cho từng mã hàng → ghi chú (nếu có) → lưu phiếu kiểm kê.
- Hệ thống tự tính chênh lệch (`countedQty - systemQty`) và lưu lịch sử người kiểm, thời gian kiểm.

### 4.5. Sổ biến động (Lịch sử)
- Hiển thị toàn bộ các giao dịch tăng/giảm của tài khoản quỹ (phân bổ, thu hồi, chuyển vàng CTCV, điều chỉnh, xác nhận nhận vàng…) kèm số dư trước/sau và email người thực hiện.
