/** P12 Excel Import — preview row (client). */

export type ExcelImportSheetKind = "10K" | "24K" | "610" | "SILVER";

export type ExcelImportPreviewRow = {
  localId: string;
  rowNumber: number;
  productName: string;
  brandName: string;
  categoryName: string;
  /** «Dòng sản phẩm» — chỉ preview, không lưu DB (P12 Q5). */
  productLine: string;
  productTypeName: string;
  metalClassLabel: string;
  metalClass: string | null;
  totalWeightChi: number | null;
  stoneWeightChi: number | null;
  /** Định lượng vàng / kim loại (chỉ) — SoT weight_chi kho. */
  metalWeightChi: number | null;
  goldAgeRaw: string;
  goldAgeNormalized: number | null;
  priceBrandName: string;
  priceRowLabel: string;
  pricePurity: string;
  /** Giá NL / chỉ (vàng) hoặc giá NL (bạc). */
  materialPriceDong: number | null;
  receiveLaborDong: number | null;
  laborFeeDong: number | null;
  /** Giá vốn / chiếc gửi RPC (= NL×TL + công nhập khi đủ số). */
  costPriceDong: number | null;
  sellPriceDong: number | null;
  /** Excel đã có số Giá bán — không đè bằng HESO. */
  sellPriceFromFile?: boolean;
  /** User sửa tay ô Giá bán trên preview — không recalc HESO cho đến khi xóa ô. */
  sellPriceManual?: boolean;
  heso: number | null;
  sellModeLabel: string;
  quantity: number;
  showLaborOnInvoice: boolean | null;
  visibleOnWebsite: boolean | null;
  supplierName: string;
  priceNote: string;
  errors: string[];
};

export type ExcelImportParseResult = {
  sheetKind: ExcelImportSheetKind;
  rows: ExcelImportPreviewRow[];
  headerErrors: string[];
};
