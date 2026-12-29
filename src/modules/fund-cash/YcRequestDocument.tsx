import { PrintBrandIdentityHeader } from "@/shared/brand/PrintBrandIdentityHeader";
import { formatDong, formatDongInWords } from "@/shared/lib/money";
import type { CashRequestRow } from "./types";

/** P29: cỡ chữ label/value +20%, giữ layout. */
const YC_FS = {
  meta: "12pt",
  table: "11.4pt",
  tableDense: "11.4pt",
  sign: "12pt",
} as const;

const YC_LINE_COLGROUP = (
  <colgroup>
    <col style={{ width: "5%" }} />
    <col style={{ width: "38%" }} />
    <col style={{ width: "8%" }} />
    <col style={{ width: "14%" }} />
    <col style={{ width: "14%" }} />
    <col style={{ width: "21%" }} />
  </colgroup>
);

function formatWhen(iso: string | null): string {
  if (!iso) return "………………";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("vi-VN", { hour12: false });
}

function lineSubtotalDong(request: CashRequestRow): number {
  return request.lines.reduce((sum, line) => sum + (line.amountDong ?? 0), 0);
}

/** Phiếu yêu cầu thu/chi A5 — rút gọn thông tin vận hành quầy. */
export function YcRequestDocument({ request }: { request: CashRequestRow }) {
  const voucherDiscountDong = Math.max(0, request.voucherDiscountDong ?? 0);
  const showVoucherSummary = voucherDiscountDong > 0;
  const contentText =
    request.note?.includes("YC-CHI in phiếu từ QV")
      ? request.content || "—"
      : request.note || request.content || "—";
  const provisionalDong = showVoucherSummary
    ? Math.max(lineSubtotalDong(request), request.amountDong + voucherDiscountDong)
    : 0;

  const statusLabel =
    request.status === "CONFIRMED"
      ? "Đã xác nhận"
      : request.status === "REJECTED"
        ? "Từ chối / Đã hủy"
        : request.status === "REVERSED"
          ? "Đã đảo"
          : "Chờ xác nhận";
  const kindLabel = request.kind === "CHI" ? "CHI TIỀN" : "THU TIỀN";
  const createdAtLabel = formatWhen(request.createdAt);
  const documentBarcodeCode = request.sourceCode?.trim() || "";

  return (
    <article
      className="sale-deposit-print yc-request-a5 bg-white text-black"
      style={{ page: "yc-request-a5" }}
    >
      <PrintBrandIdentityHeader
        documentCode={documentBarcodeCode || null}
        documentCodeFontSize={YC_FS.table}
        barcodeScale={1.1}
      />

      <p
        className="text-center font-bold uppercase"
        style={{ marginTop: "4mm", fontSize: "14pt", letterSpacing: "0.04em" }}
      >
        Phiếu yêu cầu {kindLabel}
      </p>
      <p className="text-center" style={{ marginTop: "1mm", fontSize: YC_FS.meta }}>
        Ngày lập: {createdAtLabel} · {statusLabel}
      </p>

      <table
        className="w-full"
        style={{ marginTop: "4mm", fontSize: YC_FS.table, borderCollapse: "collapse" }}
      >
        <tbody>
          <tr>
            <td style={{ padding: "1.2mm 0", width: "32%" }}>Khách hàng</td>
            <td style={{ padding: "1.2mm 0", fontWeight: 700 }}>
              {request.customerName || "—"}
            </td>
          </tr>
          <tr>
            <td style={{ padding: "1.2mm 0" }}>CCCD</td>
            <td style={{ padding: "1.2mm 0" }}>{request.customerCccd || "—"}</td>
          </tr>
          <tr>
            <td style={{ padding: "1.2mm 0" }}>Số điện thoại</td>
            <td style={{ padding: "1.2mm 0" }}>{request.customerPhone || "—"}</td>
          </tr>
          <tr>
            <td style={{ padding: "1.2mm 0" }}>Địa chỉ</td>
            <td style={{ padding: "1.2mm 0" }}>{request.customerAddress || "—"}</td>
          </tr>
          {/* START - Cursor - yc-creator-account - 26/12/2026 */}
          <tr>
            <td style={{ padding: "1.2mm 0" }}>Người lập</td>
            <td style={{ padding: "1.2mm 0", wordBreak: "break-all" }}>
              {request.requestedByEmail || "—"}
            </td>
          </tr>
          {/* END - Cursor - yc-creator-account - 26/12/2026 */}
          <tr>
            <td style={{ padding: "1.2mm 0" }}>Nội dung</td>
            <td style={{ padding: "1.2mm 0" }}>{contentText}</td>
          </tr>
        </tbody>
      </table>

      {request.lines.length > 0 ? (
        <table
          className="w-full"
          style={{
            marginTop: "4mm",
            fontSize: YC_FS.tableDense,
            borderCollapse: "collapse",
            borderTop: "1px solid #000",
          }}
        >
          {YC_LINE_COLGROUP}
          <thead>
            <tr>
              <th style={{ textAlign: "left", padding: "1.2mm 1mm", borderBottom: "1px solid #000" }}>
                STT
              </th>
              <th style={{ textAlign: "left", padding: "1.2mm 1mm", borderBottom: "1px solid #000" }}>
                Tên sản phẩm
              </th>
              <th style={{ textAlign: "right", padding: "1.2mm 1mm", borderBottom: "1px solid #000" }}>
                SL
              </th>
              <th style={{ textAlign: "right", padding: "1.2mm 1mm", borderBottom: "1px solid #000" }}>
                TL (chỉ)
              </th>
              <th style={{ textAlign: "right", padding: "1.2mm 1mm", borderBottom: "1px solid #000" }}>
                Hàm lượng
              </th>
              <th style={{ textAlign: "right", padding: "1.2mm 1mm", borderBottom: "1px solid #000" }}>
                Thành tiền
              </th>
            </tr>
          </thead>
          <tbody>
            {request.lines.map((line, idx) => (
              <tr key={`${line.name}-${idx}`}>
                <td style={{ padding: "1.2mm 1mm", borderBottom: "1px solid #ddd" }}>{idx + 1}</td>
                <td style={{ padding: "1.2mm 1mm", borderBottom: "1px solid #ddd" }}>
                  {request.kind === "THU" && line.msp
                    ? `${line.name} - ${line.msp}`
                    : line.name}
                </td>
                <td
                  style={{
                    padding: "1.2mm 1mm",
                    borderBottom: "1px solid #ddd",
                    textAlign: "right",
                  }}
                >
                  {line.quantity != null ? line.quantity : "—"}
                </td>
                <td
                  style={{
                    padding: "1.2mm 1mm",
                    borderBottom: "1px solid #ddd",
                    textAlign: "right",
                  }}
                >
                  {line.weight != null ? Number(line.weight).toFixed(4) : "—"}
                </td>
                <td
                  style={{
                    padding: "1.2mm 1mm",
                    borderBottom: "1px solid #ddd",
                    textAlign: "right",
                  }}
                >
                  {line.purity ?? "—"}
                </td>
                <td
                  style={{
                    padding: "1.2mm 1mm",
                    borderBottom: "1px solid #ddd",
                    textAlign: "right",
                  }}
                >
                  {line.amountDong != null ? formatDong(line.amountDong) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      <table
        className="w-full"
        style={{ marginTop: "4mm", fontSize: YC_FS.table, borderCollapse: "collapse", tableLayout: "auto" }}
      >
        <tbody>
          {showVoucherSummary ? (
            <>
              <tr>
                <td style={{ padding: "1.2mm 0", width: "32%", verticalAlign: "top" }}>
                  Tổng tiền tạm tính
                </td>
                <td
                  style={{
                    padding: "1.2mm 0",
                    textAlign: "right",
                    fontVariantNumeric: "tabular-nums",
                    verticalAlign: "top",
                  }}
                >
                  {formatDong(provisionalDong)}
                </td>
              </tr>
              <tr>
                <td style={{ padding: "1.2mm 0", verticalAlign: "top" }}>Số tiền giảm (voucher)</td>
                <td
                  style={{
                    padding: "1.2mm 0",
                    textAlign: "right",
                    fontVariantNumeric: "tabular-nums",
                    verticalAlign: "top",
                  }}
                >
                  {formatDong(-voucherDiscountDong)}
                </td>
              </tr>
              <tr>
                <td style={{ padding: "1.2mm 0", verticalAlign: "top" }}>Mã voucher</td>
                <td style={{ padding: "1.2mm 0", textAlign: "right", verticalAlign: "top" }}>
                  {request.voucherCodes?.trim() || "—"}
                </td>
              </tr>
            </>
          ) : null}
          <tr>
            <td style={{ padding: "1.2mm 0", width: "32%", verticalAlign: "top" }}>Tổng đề xuất</td>
            <td
              style={{
                padding: "1.2mm 0",
                textAlign: "right",
                fontWeight: 700,
                fontVariantNumeric: "tabular-nums",
                verticalAlign: "top",
              }}
            >
              {formatDong(request.amountDong)}
            </td>
          </tr>
          <tr>
            <td style={{ padding: "1.2mm 0", verticalAlign: "top" }}>Bằng chữ</td>
            <td
              style={{
                padding: "1.2mm 0",
                textAlign: "right",
                verticalAlign: "top",
                lineHeight: 1.35,
              }}
            >
              {formatDongInWords(request.amountDong)}
            </td>
          </tr>
        </tbody>
      </table>

      <div
        className="grid grid-cols-2 gap-6"
        style={{ marginTop: "10mm", fontSize: YC_FS.sign, textAlign: "center" }}
      >
        <div>
          <p className="font-semibold">Quỹ vàng xác nhận</p>
          <div style={{ height: "22mm" }} />
          <p>……………………</p>
        </div>
        <div>
          <p className="font-semibold">Quỹ tiền xác nhận</p>
          <div style={{ height: "22mm" }} />
          <p>
            {request.confirmedByEmail
              ? `${request.confirmedByEmail} · ${formatWhen(request.confirmedAt)}`
              : "……………………"}
          </p>
        </div>
      </div>
    </article>
  );
}
