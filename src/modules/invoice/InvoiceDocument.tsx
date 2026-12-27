import type { CSSProperties, ReactNode } from "react";
import { INVOICE_CERTIFICATE_BG } from "@/shared/brand/assets";
import {
  formatGoldAgeInvoiceDisplay,
  invoiceCertificateAllowsLaborLine,
} from "@/shared/lib/gold-age";
import { formatInvoiceProductNameWithMsp } from "@/shared/lib/msp-format";
import { formatDongCompact, formatDongInWords } from "@/shared/lib/money";
import { formatViDate } from "@/shared/lib/datetime";
import {
  displayAsPiece,
  formatWeightChiOrPiece,
  isSilverDisplayMetal, // Cursor - silver-no-hl - 18/12/2026
  type WeightDisplayOpts,
} from "@/shared/lib/weight-display";
import { invoiceIssuedParts } from "./labels";
import {
  GOLD_CERTIFICATE,
  type InvoicePrintPayload,
  type PrinterProfile,
} from "./print-template";
import type { InvoiceCharge, InvoiceDetail } from "./types";

const T = GOLD_CERTIFICATE;

/** Rows squeezed into the 4 printed lines of the phôi; beyond this the text gets unreadable. */
const MAX_FITTED_ROWS = 8;

/**
 * Ước lượng 1 dòng có vừa cột Loại hàng không (Arial ~0.55em / ký tự lẫn tiếng Việt + MSP).
 * Chỉ bật wrap khi chắc chắn tràn — tên ngắn giữ 1 dòng căn giữa ô như các cột khác.
 */
function productNameNeedsWrap(
  name: string,
  widthMm: number,
  fontSizePt: number,
): boolean {
  const plain = String(name ?? "").replace(/\u200B/g, "").trim();
  if (!plain) return false;
  const emMm = (fontSizePt / 72) * 25.4;
  const avgCharMm = emMm * 0.55;
  const maxChars = Math.max(8, Math.floor(widthMm / avgCharMm));
  return plain.length > maxChars;
}

type PrintItem = InvoicePrintPayload["items"][number];

// START - Cursor - silver-only-piece-display - 16/12/2026
function weightWithQty(
  weightChi: number,
  quantity: number,
  hl?: string | null,
  silverOpts?: WeightDisplayOpts,
): string {
  return formatWeightChiOrPiece(weightChi, hl, quantity, silverOpts);
}
// END - Cursor - silver-only-piece-display - 16/12/2026

export type InvoicePrintOptions = {
  /** P9.4: when false, fold labor into gold line amounts (no separate "Tiền công" row). Default true. */
  showLaborLine?: boolean;
};

/**
 * P4 C9 + Big Change BC-19: each product prints its gold row, then detail rows right under it:
 * đá (only when the piece has stone) and tiền công (only when ≠ 0). Gold unit price never includes stone / labor.
 * Stone row: số lượng viên in the name, TL đá in the weight cell (display only), đơn giá = giá / viên,
 * thành tiền = đơn giá × số lượng đá × số chiếc.
 * Lines sold before the split (goldAmountDong null) keep the single legacy row.
 * Row limit is unchanged: detail rows still count toward MAX_FITTED_ROWS.
 * P9.4: `showLaborLine=false` merges labor into the gold row (totals unchanged).
 */
function invoiceProductRows(
  invoice: InvoiceDetail,
  options?: InvoicePrintOptions,
): Omit<PrintItem, "stt">[] {
  const rows: Omit<PrintItem, "stt">[] = [];
  for (const line of invoice.lines) {
    if (
      String(line.metalClass ?? "").toUpperCase() === "ACCESSORY" &&
      line.invoiceShowGoldCertificate !== true
    ) {
      continue;
    }
    const purityRaw = line.purityRaw ?? line.purity ?? "";
    // START - Cursor - silver-no-hl - 18/12/2026
    const lineIsSilver = isSilverDisplayMetal({
      metalClass: line.metalClass,
      receiveMetalKind: line.receiveMetalKind,
    });
    const purityDisplay = lineIsSilver
      ? ""
      : (line.purity ?? formatGoldAgeInvoiceDisplay(purityRaw));
    // END - Cursor - silver-no-hl - 18/12/2026
    const productName = formatInvoiceProductNameWithMsp(line.name, line.msp); // Cursor - invoice-name-dash-msp - 26/12/2026
    const skuAllowsLabor = invoiceCertificateAllowsLaborLine(purityRaw);
    // Receive-time SKU flag snapshotted on sale line; null/legacy = show when purity allows.
    const showLaborLine =
      skuAllowsLabor &&
      (options?.showLaborLine !== undefined
        ? options.showLaborLine !== false
        : line.invoiceShowLaborLine !== false);
    // START - Cursor - silver-only-piece-display - 16/12/2026
    const silverOpts = {
      metalClass: line.metalClass,
      receiveMetalKind: line.receiveMetalKind,
      measuredWeightChi: line.measuredWeightChi, // Cursor - silver-chi-by-weight - 18/12/2026
    };
    const pieceMode = displayAsPiece(line.weightChi, purityRaw, silverOpts);
    if (line.goldAmountDong == null) {
      rows.push({
        productName,
        purity: purityDisplay,
        weightLabel: weightWithQty(line.weightChi, line.quantity, purityRaw, silverOpts),
        unitPriceDong:
          !pieceMode && line.weightChi > 0
            ? Math.round(line.unitPriceDong / line.weightChi)
            : line.unitPriceDong,
        amountDong: line.totalPriceDong,
      });
      continue;
    }
    const labor = line.laborFinalDong ?? 0;
    const foldLabor = !showLaborLine && labor !== 0;
    const goldAmount = foldLabor ? line.goldAmountDong + labor : line.goldAmountDong;
    rows.push({
      productName,
      purity: purityDisplay,
      weightLabel: weightWithQty(line.weightChi, line.quantity, purityRaw, silverOpts),
      unitPriceDong:
        !pieceMode && line.weightChi > 0 ? Math.round(goldAmount / line.weightChi) : goldAmount,
      amountDong: goldAmount * line.quantity,
    });
    // END - Cursor - silver-only-piece-display - 16/12/2026
    if (line.stoneWeightChi > 0 || line.stonePriceDong > 0) {
      // Lines sold with a hand-typed stone amount (no stone quantity) keep printing that amount per piece.
      const hasStoneQty = line.stoneQuantity > 0;
      rows.push({
        productName: hasStoneQty ? `Đá (${line.stoneQuantity.toLocaleString("vi-VN")} viên)` : "Đá",
        purity: "",
        // Đá luôn theo chỉ khi có TL (không áp rule HL món vàng/bạc).
        weightLabel:
          line.stoneWeightChi > 0
            ? weightWithQty(line.stoneWeightChi, line.quantity, "1", { isSilver: false })
            : weightWithQty(0, line.quantity, null, { isSilver: false }),
        unitPriceDong: hasStoneQty ? line.stoneUnitPriceDong : line.stonePriceDong,
        amountDong: line.stonePriceDong * line.quantity,
      });
    }
    if (showLaborLine && labor !== 0) {
      rows.push({
        productName: "Tiền công",
        purity: "",
        weightLabel: line.quantity > 1 ? `× ${line.quantity}` : "",
        unitPriceDong: labor,
        amountDong: labor * line.quantity,
      });
    }
  }
  return rows;
}

export function invoiceCertificateRowCount(
  invoice: InvoiceDetail,
  options?: InvoicePrintOptions,
): number {
  return (
    invoiceProductRows(invoice, options).length +
    (invoice.charges?.length ?? 0) +
    printVoucherRows(invoice).length // Cursor - p18-voucher-type2-type4 - 24/12/2026
  );
}

// START - Cursor - p18-voucher-type2-type4 - 24/12/2026
/** Phôi in: 1 dòng mỗi mã voucher (Type 2 / Type 4 có nhiều dòng snapshot theo sản phẩm). */
function printVoucherRows(invoice: InvoiceDetail): Array<{ code: string; discountDong: number }> {
  const byCode = new Map<string, number>();
  for (const voucher of invoice.vouchers ?? []) {
    byCode.set(voucher.code, (byCode.get(voucher.code) ?? 0) + voucher.discountDong);
  }
  return [...byCode].map(([code, discountDong]) => ({ code, discountDong }));
}
// END - Cursor - p18-voucher-type2-type4 - 24/12/2026

export function invoiceToPrintPayload(
  invoice: InvoiceDetail,
  options?: InvoicePrintOptions,
): InvoicePrintPayload {
  const issued = invoiceIssuedParts(invoice.issuedAt);
  const walkIn = invoice.isWalkIn || invoice.customerPhone === "WALKIN";
  const phone = walkIn ? "" : invoice.customerPhone;
  const citizenId = walkIn ? "" : (invoice.customerCitizenId ?? "");
  const birthDate = invoice.customerDateOfBirth
    ? formatViDate(invoice.customerDateOfBirth.slice(0, 10))
    : "";
  const paidDong = Math.max(0, invoice.paidDong);

  // Đơn giá on phôi: vàng = giá / 1 chỉ; đá = giá / 1 viên; công = giá / 1 chiếc. Qty goes into the weight cell.
  const productItems = invoiceProductRows(invoice, options).map((row, index) => ({
    stt: index + 1,
    ...row,
  }));
  const chargeItems = (invoice.charges ?? []).map((charge: InvoiceCharge, index) => ({
    stt: productItems.length + index + 1,
    productName: charge.name,
    purity: "",
    weightLabel: "",
    unitPriceDong: charge.amountDong,
    amountDong: charge.amountDong,
  }));
  const voucherItems = printVoucherRows(invoice).map((voucher, index) => ({ // Cursor - p18-voucher-type2-type4 - 24/12/2026
    stt: productItems.length + chargeItems.length + index + 1,
    productName: `Giảm giá voucher ${voucher.code}`,
    purity: "",
    weightLabel: "",
    unitPriceDong: -voucher.discountDong,
    amountDong: -voucher.discountDong,
  }));

  return {
    customerName: invoice.customerName || "",
    citizenId,
    address: invoice.customerAddress || "",
    phone,
    birthDate,
    day: issued.day,
    month: issued.month,
    year: issued.year,
    time: issued.time,
    certificateInvoiceNo: invoice.invoiceNo,
    // Phôi: để trống ô ký nhân viên bán hàng (ký tay).
    staffName: "",
    cashierName: "",
    controllerName: "",
    totalAmountDong: paidDong,
    amountInWords: formatDongInWords(paidDong),
    items: [...productItems, ...chargeItems, ...voucherItems].slice(0, MAX_FITTED_ROWS),
  };
}

type InvoiceDocumentProps = {
  invoice?: InvoiceDetail;
  /** Override payload (test print). When set, `invoice` is ignored for field values. */
  payload?: InvoicePrintPayload;
  printer?: PrinterProfile;
  /** Show phôi background on screen (always hidden when printing). */
  showTemplateBackground?: boolean;
  /** Show P1–P4 marks (test / calibration). */
  showCalibrationMarks?: boolean;
};

export function InvoiceDocument({
  invoice,
  payload: payloadProp,
  printer = {
    name: "Mặc định",
    offsetX: 0,
    offsetY: 0,
    scale: 1,
    amountInWordsOffsetX: -33,
    amountInWordsOffsetY: 4.5,
    totalAmountOffsetX: 0,
    totalAmountOffsetY: 0,
  },
  showTemplateBackground = true,
  showCalibrationMarks = false,
}: InvoiceDocumentProps) {
  const payload =
    payloadProp ?? (invoice ? invoiceToPrintPayload(invoice) : null);
  if (!payload) return null;

  const ox = printer.offsetX;
  const oy = printer.offsetY;
  const scale = printer.scale > 0 ? printer.scale : 1;
  const wordsOx = ox + (printer.amountInWordsOffsetX ?? 0);
  const wordsOy = oy + (printer.amountInWordsOffsetY ?? 0);
  const totalOx = ox + (printer.totalAmountOffsetX ?? 0);
  const totalOy = oy + (printer.totalAmountOffsetY ?? 0);

  return (
    <article
      className="invoice-print-page relative mx-auto overflow-hidden bg-white text-[#1f1f1f]"
      style={{
        width: `${T.widthMm}mm`,
        maxWidth: "100%",
        aspectRatio: `${T.widthMm} / ${T.heightMm}`,
        transform: scale !== 1 ? `scale(${scale})` : undefined,
        transformOrigin: "top left",
        printColorAdjust: "exact",
        WebkitPrintColorAdjust: "exact",
      }}
    >
      {showTemplateBackground ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={INVOICE_CERTIFICATE_BG}
          alt=""
          className="invoice-template-background pointer-events-none absolute inset-0 h-full w-full select-none"
        />
      ) : null}

      <PrintField field={T.fields.customerName} ox={ox} oy={oy} className="font-semibold">
        {payload.customerName}
      </PrintField>
      <PrintField field={T.fields.citizenId} ox={ox} oy={oy}>
        {payload.citizenId}
      </PrintField>
      <PrintField field={T.fields.address} ox={ox} oy={oy}>
        {payload.address}
      </PrintField>
      <PrintField field={T.fields.phone} ox={ox} oy={oy}>
        {payload.phone}
      </PrintField>
      <PrintField field={T.fields.birthDate} ox={ox} oy={oy}>
        {payload.birthDate}
      </PrintField>
      <PrintField field={T.fields.day} ox={ox} oy={oy}>
        {payload.day}
      </PrintField>
      <PrintField field={T.fields.month} ox={ox} oy={oy}>
        {payload.month}
      </PrintField>
      <PrintField field={T.fields.year} ox={ox} oy={oy}>
        {payload.year}
      </PrintField>
      <PrintField field={T.fields.time} ox={ox} oy={oy}>
        {payload.time ? (
          <>
            <span>{payload.time}</span>
            {payload.certificateInvoiceNo ? (
              <span style={{ marginLeft: "30px" }}>{payload.certificateInvoiceNo}</span>
            ) : null}
          </>
        ) : (
          payload.certificateInvoiceNo
        )}
      </PrintField>

      {payload.items.map((item, index) => {
        // More rows than printed lines: shrink rows evenly inside the same 4-line band.
        const fit = Math.min(1, T.table.maxRows / Math.max(payload.items.length, 1));
        const h = T.table.rowHeight * fit;
        const y = T.table.startY + index * h;
        const fs = (pt: number) => Math.max(5.5, pt * Math.max(fit, 0.75));
        const nameFs = fs(7.5);
        const nameWrap =
          T.columns.productName.wrap === true &&
          productNameNeedsWrap(item.productName, T.columns.productName.w, nameFs * T.text.fontScale); // Cursor - certificate-bold-font - 22/12/2026
        return (
          <div key={`item-${index}-${item.productName}`}>
            <PrintBox
              x={T.columns.productName.x}
              y={y}
              w={T.columns.productName.w}
              h={h}
              ox={ox}
              oy={oy}
              align="center"
              size={nameFs}
              wrap={nameWrap}
              lineHeight={nameWrap ? (T.columns.productName.lineHeight ?? 1.05) : undefined}
              maxLines={nameWrap ? T.columns.productName.maxLines : undefined}
            >
              {item.productName}
            </PrintBox>
            <PrintBox x={T.columns.purity.x} y={y} w={T.columns.purity.w} h={h} ox={ox} oy={oy} align="center" size={fs(8)}>
              {item.purity}
            </PrintBox>
            <PrintBox x={T.columns.weight.x} y={y} w={T.columns.weight.w} h={h} ox={ox} oy={oy} align="center" size={fs(7.5)}>
              {item.weightLabel}
            </PrintBox>
            <PrintBox
              x={T.columns.unitPrice.x}
              y={y}
              w={T.columns.unitPrice.w}
              h={h}
              ox={ox}
              oy={oy}
              align="center"
              size={fs(8)}
            >
              {formatDongCompact(item.unitPriceDong)}
            </PrintBox>
            <PrintBox
              x={T.columns.amount.x}
              y={y}
              w={T.columns.amount.w}
              h={h}
              ox={ox}
              oy={oy}
              align="center"
              size={fs(8)}
              className="font-medium"
            >
              {formatDongCompact(item.amountDong)}
            </PrintBox>
          </div>
        );
      })}

      <PrintField field={T.fields.amountInWords} ox={wordsOx} oy={wordsOy}>
        {payload.amountInWords}
      </PrintField>
      <PrintField field={T.fields.totalAmount} ox={totalOx} oy={totalOy} className="font-bold text-[#9b0102]">
        {formatDongCompact(payload.totalAmountDong)}
      </PrintField>

      <PrintField field={T.fields.customerSign} ox={ox} oy={oy}>
        {payload.customerName}
      </PrintField>
      {/* staffSign intentionally blank — phôi ký tay, không in tên tài khoản. */}
      {payload.cashierName ? (
        <PrintField field={T.fields.cashierSign} ox={ox} oy={oy}>
          {payload.cashierName}
        </PrintField>
      ) : null}
      {payload.controllerName ? (
        <PrintField field={T.fields.controllerSign} ox={ox} oy={oy}>
          {payload.controllerName}
        </PrintField>
      ) : null}

      {showCalibrationMarks
        ? T.calibrationMarks.map((mark) => (
            <div
              key={mark.id}
              className="invoice-print-field pointer-events-none"
              style={{
                position: "absolute",
                left: `calc(${mark.x}mm + ${ox}mm)`,
                top: `calc(${mark.y}mm + ${oy}mm)`,
                width: "4mm",
                height: "4mm",
                marginLeft: "-2mm",
                marginTop: "-2mm",
                border: "0.3mm solid #9b0102",
                borderRadius: "50%",
                boxSizing: "border-box",
                fontSize: "6pt",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#9b0102",
                fontWeight: 700,
              }}
              aria-hidden
            >
              {mark.id}
            </div>
          ))
        : null}
    </article>
  );
}

type FieldBox = {
  x: number;
  y: number;
  w: number;
  h: number;
  fontSizePt: number;
  align: "left" | "center" | "right";
  weight?: string;
  color?: string;
  /** When true, text wraps inside width/height (used by amount-in-words). */
  wrap?: boolean;
  lineHeight?: number;
  letterSpacing?: string | number;
  fontFamily?: string;
  /** Cursor - certificate-font-tune - 22/12/2026 — overrides GOLD_CERTIFICATE.text.fontScale. */
  fontScale?: number;
};

function PrintField({
  field,
  ox,
  oy,
  className = "",
  children,
}: {
  field: FieldBox;
  ox: number;
  oy: number;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <PrintBox
      x={field.x}
      y={field.y}
      w={field.w}
      h={field.h}
      ox={ox}
      oy={oy}
      align={field.align}
      size={field.fontSizePt}
      fontScale={field.fontScale} // Cursor - certificate-font-tune - 22/12/2026
      weight={field.weight}
      color={field.color}
      wrap={field.wrap === true}
      lineHeight={field.lineHeight}
      letterSpacing={field.letterSpacing}
      fontFamily={field.fontFamily}
      className={className}
    >
      {children}
    </PrintBox>
  );
}

function PrintBox({
  x,
  y,
  w,
  h,
  ox,
  oy,
  align = "left",
  size = 9.5,
  color,
  wrap = false,
  lineHeight,
  maxLines,
  letterSpacing,
  fontFamily,
  fontScale, // Cursor - certificate-font-tune - 22/12/2026
  className = "",
  children,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  ox: number;
  oy: number;
  align?: "left" | "center" | "right";
  size?: number;
  /** Cursor - certificate-font-tune - 22/12/2026 */
  fontScale?: number;
  /** Ignored: certificate uses GOLD_CERTIFICATE.text.fontWeight for all values. */
  weight?: string; // Cursor - certificate-bold-font - 22/12/2026
  color?: string;
  wrap?: boolean;
  lineHeight?: number;
  /** Cap wrapped lines (e.g. product name ≤ 2) so row 2 on phôi stays clear. */
  maxLines?: number;
  letterSpacing?: string | number;
  fontFamily?: string;
  className?: string;
  children?: ReactNode;
}) {
  const text = children == null || children === "" ? null : children;
  if (text == null) return null;

  const justify =
    align === "center" ? "center" : align === "right" ? "flex-end" : "flex-start";
  const textAlign = align;
  const lh = wrap ? (lineHeight ?? 1.25) : (lineHeight ?? 1.15);
  const clampLines = wrap && typeof maxLines === "number" && maxLines > 0 ? maxLines : null;
  // START - Cursor - certificate-bold-font - 22/12/2026
  const printedSize = size * (fontScale ?? T.text.fontScale); // Cursor - certificate-font-tune - 22/12/2026
  const printedWeight = T.text.fontWeight;
  // END - Cursor - certificate-bold-font - 22/12/2026
  const style: CSSProperties = wrap
    ? {
        position: "absolute",
        left: `calc(${x}mm + ${ox}mm)`,
        top: `calc(${y}mm + ${oy}mm)`,
        width: `${w}mm`,
        maxWidth: `${w}mm`,
        height: `${h}mm`,
        fontSize: `${printedSize}pt`, // Cursor - certificate-bold-font - 22/12/2026
        fontFamily: fontFamily ?? "Arial, Helvetica, sans-serif",
        fontWeight: printedWeight, // Cursor - certificate-bold-font - 22/12/2026
        color,
        lineHeight: lh,
        letterSpacing,
        // Clamp: top of cell + tight lh — 2 dòng sát nhau, không đẩy hàng dưới.
        // No clamp: flex center (địa chỉ / bằng chữ).
        ...(clampLines
          ? {
              display: "-webkit-box",
              WebkitBoxOrient: "vertical" as const,
              WebkitLineClamp: clampLines,
            }
          : {
              display: "flex",
              alignItems: "center",
              justifyContent: justify,
            }),
        overflow: "hidden",
        whiteSpace: "normal",
        overflowWrap: "anywhere",
        wordBreak: "break-word",
        textAlign,
        paddingTop: clampLines ? "0.1mm" : "0.15mm",
        paddingBottom: 0,
        paddingLeft: align === "left" ? "0.15em" : 0,
        paddingRight: align === "right" ? "0.15em" : 0,
        boxSizing: "border-box",
      }
    : {
        position: "absolute",
        left: `calc(${x}mm + ${ox}mm)`,
        top: `calc(${y}mm + ${oy}mm)`,
        width: `${w}mm`,
        height: `${h}mm`,
        fontSize: `${printedSize}pt`, // Cursor - certificate-bold-font - 22/12/2026
        fontFamily: fontFamily ?? "Arial, Helvetica, sans-serif",
        fontWeight: printedWeight, // Cursor - certificate-bold-font - 22/12/2026
        color,
        lineHeight: lh,
        letterSpacing,
        display: "flex",
        alignItems: "center",
        justifyContent: justify,
        overflow: "hidden",
        whiteSpace: "nowrap",
        textOverflow: "ellipsis",
        minWidth: 0,
        paddingLeft: align === "left" ? "0.15em" : 0,
        paddingRight: align === "right" ? "0.15em" : 0,
        boxSizing: "border-box",
      };
  return (
    <div
      style={style}
      className={`invoice-print-field ${wrap ? "invoice-print-wrap" : ""} ${className}`.trim()}
    >
      {text}
    </div>
  );
}
