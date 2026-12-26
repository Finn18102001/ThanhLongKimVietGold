/**
 * Giấy đảm bảo vàng — print overlay template (physical blank 205 × 148 mm).
 * Coordinates are millimetres from top-left (0,0). Do not use px for print layout.
 */

export const GOLD_CERTIFICATE_TEMPLATE_ID = "gold-guarantee-certificate" as const;

export const GOLD_CERTIFICATE = {
  id: GOLD_CERTIFICATE_TEMPLATE_ID,
  name: "Giấy đảm bảo vàng",
  widthMm: 205,
  heightMm: 148,
  orientation: "landscape" as const,
  // START - Cursor - certificate-bold-font - 22/12/2026
  /** Default typography for every printed value: all bold, +3% over each field's base pt. */
  text: {
    fontScale: 1.03,
    fontWeight: 700,
  },
  // END - Cursor - certificate-bold-font - 22/12/2026
  table: {
    startY: 76.19,
    /** Match dashed lines on physical phôi (tighter than previous 5.77). */
    rowHeight: 5.35,
    maxRows: 4,
  },
  columns: {
    /** Phôi vẫn có cột STT in sẵn - không in số STT; để trống. */
    productName: {
      x: 29.34,
      w: 36.5,
      /** Tên - MSP dài → tối đa 2 dòng trong ô; lh sát để ít đụng hàng dưới. */
      wrap: true,
      lineHeight: 1.05,
      maxLines: 2,
    },
    purity: { x: 66.86, w: 20.47 },
    weight: { x: 89.72, w: 20.47 },
    unitPrice: { x: 112.57, w: 25.24 },
    amount: { x: 141.23, w: 46.39 },
  },
  fields: {
    customerName: { x: 68.91, y: 50.01, w: 50.49, h: 4.26, fontSizePt: 9.5, align: "left" as const, weight: "600" },
    citizenId: { x: 144.64, y: 50.01, w: 43.66, h: 4.26, fontSizePt: 9.5, align: "left" as const },
    /**
     * Address wraps within width when longer than the phôi line (2 lines max before date row).
     */
    address: {
      x: 40.25,
      y: 55.4,
      // START - Cursor - certificate-font-tune - 22/12/2026
      /** Giảm width (75 → 53 mm) để xuống dòng trước nhãn «Điện thoại (Tel):» trên phôi. */
      w: 53.0,
      // END - Cursor - certificate-font-tune - 22/12/2026
      h: 7.2,
      fontSizePt: 8.5,
      // START - Cursor - certificate-font-tune - 22/12/2026
      /** Giảm thêm 3% so với cỡ chữ cũ (8.5pt → 8.245pt) — không dùng text.fontScale. */
      fontScale: 0.97,
      // END - Cursor - certificate-font-tune - 22/12/2026
      align: "left" as const,
      wrap: true,
      lineHeight: 1.15,
    },
    phone: { x: 121.78, y: 56.13, w: 30.7, h: 4.26, fontSizePt: 9.5, align: "left" as const },
    birthDate: { x: 169.88, y: 56.13, w: 19.79, h: 4.26, fontSizePt: 9.5, align: "left" as const },
    day: { x: 33.43, y: 62.31, w: 12.96, h: 4.26, fontSizePt: 9.5, align: "center" as const },
    month: { x: 70.95, y: 62.31, w: 9.55, h: 4.26, fontSizePt: 9.5, align: "center" as const },
    year: { x: 100.29, y: 62.31, w: 14.33, h: 4.26, fontSizePt: 9.5, align: "center" as const },
  /** Giờ + mã HĐ cùng hàng; w đủ cho HH:mm + ~30px + HDxxxxxx */
    time: { x: 141.91, y: 62.31, w: 58.0, h: 4.26, fontSizePt: 9.5, align: "left" as const },
    /**
     * total_amount_in_words — value only (label already on phôi).
     * Base box + PrinterProfile.amountInWordsOffset* for fine X/Y without moving the table.
     */
    amountInWords: {
      x: 70.95,
      y: 100.4,
      // START - Cursor - certificate-font-tune - 22/12/2026
      /** Rộng thêm 5% lần nữa (66 → 69.3 → 72.765 mm), mở rộng về bên phải; cỡ chữ +2% thêm lần nữa. */
      w: 72.765,
      fontScale: 1.03 * 1.02 * 1.02,
      // END - Cursor - certificate-font-tune - 22/12/2026
      h: 8.0,
      fontSizePt: 7.5,
      align: "left" as const,
      wrap: true,
      lineHeight: 1.25,
    },
    /**
     * total by number — value only. Use PrinterProfile.totalAmountOffset* independently.
     */
    totalAmount: {
      x: 141.23,
      y: 101.0,
      w: 46.39,
      h: 3.85,
      fontSizePt: 11,
      align: "center" as const,
      weight: "700",
      color: "#9b0102",
    },
    customerSign: { x: 8.83, y: 131.28, w: 47.76, h: 4.81, fontSizePt: 8.5, align: "center" as const },
    staffSign: { x: 59.7, y: 122.28, w: 52.88, h: 4.81, fontSizePt: 8.5, align: "center" as const },
    /** Phôi may label cashier / controller; leave empty when no data. */
    cashierSign: { x: 115.0, y: 122.28, w: 40, h: 4.81, fontSizePt: 8.5, align: "center" as const },
    controllerSign: { x: 158.0, y: 122.28, w: 40, h: 4.81, fontSizePt: 8.5, align: "center" as const },
  },
  /** Calibration corner marks for test print (mm). */
  calibrationMarks: [
    { id: "P1", x: 10, y: 10 },
    { id: "P2", x: 195, y: 10 },
    { id: "P3", x: 10, y: 138 },
    { id: "P4", x: 195, y: 138 },
  ] as const,
} as const;

export type PrinterProfile = {
  name: string;
  /** Global offset applied to every field (table + header). */
  offsetX: number;
  offsetY: number;
  scale: number;
  /** Extra X/Y only for “Số tiền thanh toán (Bằng chữ)” value. */
  amountInWordsOffsetX: number;
  amountInWordsOffsetY: number;
  /** Extra X/Y only for “Tổng tiền (Bằng số)” value. */
  totalAmountOffsetX: number;
  totalAmountOffsetY: number;
};

export const DEFAULT_PRINTER_PROFILE: PrinterProfile = {
  name: "Mặc định",
  offsetX: 0,
  offsetY: 0,
  scale: 1,
  /** Calibrated default for “Số tiền thanh toán (Bằng chữ)” on 205×148 phôi. */
  amountInWordsOffsetX: -33,
  amountInWordsOffsetY: 4.5,
  totalAmountOffsetX: 0,
  totalAmountOffsetY: 0,
};

/** v3: new amount-in-words defaults (-33 / 4.5). */
export const PRINT_PROFILE_STORAGE_KEY = "tlkv.invoice.print.gold-certificate.v3";

export type InvoicePrintPayload = {
  customerName: string;
  citizenId: string;
  address: string;
  phone: string;
  birthDate: string;
  day: string;
  month: string;
  year: string;
  time: string;
  /** Mã hóa đơn in cùng ô thời gian, cách giờ ~30px (UI + in). */
  certificateInvoiceNo?: string;
  staffName: string;
  cashierName: string;
  controllerName: string;
  totalAmountDong: number;
  amountInWords: string;
  items: Array<{
    stt: number;
    productName: string;
    purity: string;
    weightLabel: string;
    unitPriceDong: number;
    amountDong: number;
  }>;
};

export function createTestPrintPayload(): InvoicePrintPayload {
  return {
    customerName: "TEST CUSTOMER",
    citizenId: "012345678901",
    address: "Thôn Phú Mỹ, Xã Ba Vì, Thành phố Hà Nội, Việt Nam",
    phone: "0901234567",
    birthDate: "01/01/1990",
    day: "01",
    month: "09",
    year: "2026",
    time: "09:30",
    certificateInvoiceNo: "HD000000",
    staffName: "",
    cashierName: "",
    controllerName: "",
    totalAmountDong: 12_858_000,
    amountInWords: "Mười hai triệu tám trăm năm mươi tám nghìn đồng",
    items: [
      {
        stt: 1,
        productName: "TEST PRODUCT 1",
        purity: "999.9",
        weightLabel: "0,2 chỉ",
        // Đơn giá = /chỉ; thành tiền = giá SP
        unitPriceDong: 21_430_000,
        amountDong: 4_286_000,
      },
      {
        stt: 2,
        productName: "TEST PRODUCT 2",
        purity: "999.9",
        weightLabel: "0,5 chỉ × 2",
        unitPriceDong: 8_572_000,
        amountDong: 8_572_000,
      },
      {
        stt: 3,
        productName: "TEST PRODUCT 3 tên dài không được đè cột kế",
        purity: "999.9",
        weightLabel: "1 chỉ",
        unitPriceDong: 4_286_000,
        amountDong: 4_286_000,
      },
    ],
  };
}
