# One-off: P21b user guide DOCX — ngắn gọn, non-tech (run from repo root)
from pathlib import Path

from docx import Document
from docx.enum.text import WD_LINE_SPACING
from docx.shared import Pt

OUT = Path("docs/pos-big-update/P21-USER-GUIDE-GC-FLOW.docx")


def add_heading(doc: Document, text: str, level: int = 1) -> None:
    h = doc.add_heading(text, level=level)
    for run in h.runs:
        run.font.name = "Arial"


def add_para(doc: Document, text: str, bold: bool = False) -> None:
    p = doc.add_paragraph()
    run = p.add_run(text)
    run.bold = bold
    run.font.name = "Arial"
    run.font.size = Pt(11)
    p.paragraph_format.line_spacing_rule = WD_LINE_SPACING.SINGLE


def add_steps(doc: Document, items: list[str]) -> None:
    for i, item in enumerate(items, 1):
        p = doc.add_paragraph(f"{i}. {item}", style="List Number")
        for run in p.runs:
            run.font.name = "Arial"
            run.font.size = Pt(11)


def add_bullets(doc: Document, items: list[str]) -> None:
    for item in items:
        p = doc.add_paragraph(item, style="List Bullet")
        for run in p.runs:
            run.font.name = "Arial"
            run.font.size = Pt(11)


def main() -> None:
    doc = Document()
    style = doc.styles["Normal"]
    style.font.name = "Arial"
    style.font.size = Pt(11)

    add_heading(doc, "Hướng dẫn gia công trên POS", 0)
    add_para(
        doc,
        "Hàng được gửi từ cửa hàng đi xưởng gia công, xưởng soạn hàng trả về cửa hàng, "
        "cửa hàng nhận lại vào kho. Mỗi lần gửi/nhận có một phiếu mã GC.",
    )

    add_heading(doc, "Ai làm việc gì?", 1)
    add_bullets(
        doc,
        [
            "Quản lý / Admin cửa hàng: lập phiếu gửi đi xưởng; nhận hàng khi xưởng trả về; xem lịch sử.",
            "Nhân viên xưởng gia công: đăng nhập riêng, chỉ mở mục Kho hàng → Gia công; soạn hàng trả và gửi về cửa hàng.",
            "Nhân viên bán hàng thường: không làm bước gia công.",
        ],
    )

    add_heading(doc, "Đăng nhập tài khoản xưởng", 1)
    add_steps(
        doc,
        [
            "Mở POS và đăng nhập bằng email/mật khẩu do quản trị cấp cho xưởng.",
            "Sau khi vào, bên trái chỉ cần bấm Kho hàng — hệ thống mở sẵn phần Gia công.",
            "Không vào Bán hàng hay các mục quản trị khác (tài khoản xưởng không có quyền).",
        ],
    )

    add_heading(doc, "Cửa hàng gửi hàng đi xưởng", 1)
    add_steps(
        doc,
        [
            "Chọn đúng cửa hàng (cơ sở) đang làm việc ở góc màn hình.",
            "Vào Kho hàng → Gia công → Xuất đi gia công.",
            "Tìm sản phẩm cần gửi, bấm Thêm, nhập số lượng gửi (không được nhiều hơn tồn kho).",
            "Chọn người/xưởng tiếp nhận và điền ghi chú phiếu (bắt buộc).",
            "Bấm Tạo phiếu GC, đọc lại tóm tắt và xác nhận.",
        ],
    )
    add_para(doc, "Kết quả: có mã phiếu GC; hàng trừ tại cửa hàng và chuyển sang xưởng.", bold=True)

    add_heading(doc, "Xưởng soạn hàng trả về cửa hàng", 1)
    add_steps(
        doc,
        [
            "Trong Gia công, chọn phiếu đang ở xưởng (danh sách bên trái).",
            "Chọn dòng hàng đã gửi (mã sản phẩm, số lượng) để bắt đầu soạn trả.",
            "Chọn cửa hàng sẽ nhận hàng về.",
            "Thêm sản phẩm trả: lấy hàng có sẵn tại cửa hàng đó (bấm Thêm), hoặc khai báo sản phẩm mới nếu quy trình cho phép.",
            "Kiểm tra tổng chỉ hàng trả — không được lớn hơn tổng chỉ hàng đã gửi trên phiếu.",
            "Bấm Lưu soạn khi chưa gửi; khi xong bấm Gửi về cửa hàng.",
        ],
    )
    add_para(doc, "Sau khi gửi, cửa hàng đích sẽ thấy phiếu chờ nhập.", bold=True)

    add_heading(doc, "Cửa hàng nhận hàng từ xưởng", 1)
    add_steps(
        doc,
        [
            "Admin đăng nhập và chọn đúng cửa hàng nhận hàng.",
            "Kho hàng → Gia công → Nhập từ xưởng (có số báo nếu đang có phiếu chờ).",
            "Mở phiếu, kiểm tra danh sách hàng trả, bấm xác nhận nhập.",
        ],
    )
    add_para(doc, "Hàng cộng vào kho cửa hàng; phiếu hoàn tất.", bold=True)

    add_heading(doc, "Xem lại phiếu cũ", 1)
    add_bullets(
        doc,
        [
            "Tab Lịch sử gia công: tìm theo mã GC, trạng thái; có thể xuất file Excel.",
            "Hủy phiếu chỉ khi hàng mới gửi đi, xưởng chưa trả — admin nhập lý do hủy.",
        ],
    )

    add_heading(doc, "Một số lỗi dễ gặp", 1)
    add_bullets(
        doc,
        [
            "Không tạo được phiếu: chưa chọn xưởng tiếp nhận hoặc ghi chú trống.",
            "Không gửi được từ xưởng: tổng chỉ hàng trả vượt chỉ hàng đã gửi — giảm số lượng hoặc bỏ bớt dòng.",
            "Không thấy phiếu nhập: kiểm tra đã chọn đúng cửa hàng nhận hàng chưa.",
        ],
    )

    OUT.parent.mkdir(parents=True, exist_ok=True)
    doc.save(OUT)
    print(f"Wrote {OUT.resolve()}")


if __name__ == "__main__":
    main()