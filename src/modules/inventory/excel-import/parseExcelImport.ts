import { calcGoldReceiveCostDong, purityToDecimal } from "../priceLink";
import type { ExcelImportParseResult, ExcelImportPreviewRow, ExcelImportSheetKind } from "./types";
import { mapMetalClassLabel, normalizeExcelGoldAge } from "./normalizeGoldAge";

const REQUIRED_HEADERS = ["Tên sản phẩm"] as const;

/** Excel thường để !ref full column (A1:Z1048575) → sheet_to_json quét cực chậm (~10s+), UI không ra preview. */
function trimSheetUsedRange(
  XLSX: typeof import("xlsx"),
  sheet: import("xlsx").WorkSheet,
): void {
  let maxR = 0;
  let maxC = 0;
  for (const addr of Object.keys(sheet)) {
    if (addr.charAt(0) === "!") continue;
    const { r, c } = XLSX.utils.decode_cell(addr);
    if (r > maxR) maxR = r;
    if (c > maxC) maxC = c;
  }
  if (maxR === 0 && maxC === 0) return;
  sheet["!ref"] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: maxR, c: maxC },
  });
}

function sheetKindFromName(name: string): ExcelImportSheetKind | null {
  const n = name.toLowerCase();
  if (n.includes("10k")) return "10K";
  if (n.includes("24k")) return "24K";
  if (n.includes("610")) return "610";
  if (n.includes("bạc") || n.includes("bac") || n.includes("silver")) return "SILVER";
  return null;
}

function cell(row: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const found = Object.keys(row).find((k) => k.trim().toLowerCase() === key.toLowerCase());
    if (found != null && row[found] != null && String(row[found]).trim() !== "") {
      return String(row[found]).trim();
    }
  }
  return "";
}

function parseDong(raw: string): number | null {
  if (!raw) return null;
  const digits = raw.replace(/[^\d-]/g, "");
  if (!digits || digits === "-") return null;
  const n = Number(digits);
  return Number.isInteger(n) ? n : null;
}

function parseNumber(raw: string): number | null {
  if (!raw) return null;
  const n = Number(String(raw).replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function parseBoolVi(raw: string): boolean | null {
  const t = raw.trim().toLowerCase();
  if (!t) return null;
  if (t === "có" || t === "co" || t === "true" || t === "1" || t === "yes") return true;
  if (t === "không" || t === "khong" || t === "false" || t === "0" || t === "no") return false;
  return null;
}

export function computeImportCostDong(
  sheetKind: ExcelImportSheetKind,
  materialPriceDong: number | null,
  metalWeightChi: number | null,
  receiveLaborDong: number | null,
  goldAge: number | string | null | undefined,
): number | null {
  const labor = receiveLaborDong ?? 0;
  if (!Number.isInteger(labor) || labor < 0) return null;
  if (sheetKind === "SILVER") {
    if (materialPriceDong == null) return null;
    return Math.trunc(materialPriceDong) + labor;
  }
  if (materialPriceDong == null || metalWeightChi == null || metalWeightChi <= 0) return null;
  const hl = purityToDecimal(
    goldAge == null || (typeof goldAge === "string" && goldAge.trim() === "")
      ? null
      : goldAge,
  );
  if (hl == null) return null;
  return calcGoldReceiveCostDong(metalWeightChi, hl, materialPriceDong, labor);
}

export function mapSheetRowsToPreview(
  sheetKind: ExcelImportSheetKind,
  rows: Record<string, unknown>[],
): ExcelImportParseResult {
  const headerErrors: string[] = [];
  if (rows.length === 0) {
    return { sheetKind, rows: [], headerErrors: ["Sheet không có dữ liệu."] };
  }
  const headers = Object.keys(rows[0] ?? {});
  for (const req of REQUIRED_HEADERS) {
    if (!headers.some((h) => h.trim().toLowerCase() === req.toLowerCase())) {
      headerErrors.push(`Thiếu cột bắt buộc: ${req}`);
    }
  }
  if (headerErrors.length) {
    return { sheetKind, rows: [], headerErrors };
  }

  const isSilver = sheetKind === "SILVER";
  const preview: ExcelImportPreviewRow[] = [];

  rows.forEach((row, idx) => {
    const productName = cell(row, "Tên sản phẩm");
    if (!productName) return;

    let goldAgeRaw = isSilver
      ? cell(row, "Tuổi / hàm lượng (nếu có)", "Tuổi vàng / hàm lượng", "Hàm lượng")
      : cell(row, "Tuổi vàng / hàm lượng", "Tuổi vàng", "Hàm lượng");
    // Có % → xóa HL dòng đó, user tự nhập lại (không parse %).
    if (goldAgeRaw.includes("%")) {
      goldAgeRaw = "";
    }
    const age = goldAgeRaw
      ? normalizeExcelGoldAge(goldAgeRaw)
      : ({ ok: true as const, value: NaN, text: "" } as const);
    // Không tự thêm HL: user nhập sao gửi vậy (609/630/0.625/41.2…). Map «610»/«417» chỉ lúc in.

    const metalLabel = isSilver
      ? cell(row, "Loại bạc", "Loại vàng/bạc")
      : cell(row, "Loại vàng", "Loại vàng/bạc");
    const metalClass = mapMetalClassLabel(metalLabel);
    const errors: string[] = [];
    if (age.ok === false) errors.push(age.error);
    if (metalLabel && !metalClass) errors.push(`Không map được Loại vàng/bạc: ${metalLabel}`);

    const metalWeightChi = parseNumber(
      isSilver
        ? cell(row, "Định lượng kim loại (chỉ)", "Định lượng vàng (chỉ)")
        : cell(row, "Định lượng vàng (chỉ)", "Định lượng kim loại (chỉ)"),
    );
    const materialPriceDong = parseDong(
      isSilver
        ? cell(row, "Giá nguyên liệu nhập (VNĐ)", "Giá vàng nguyên liệu nhập / chỉ (VNĐ)")
        : cell(row, "Giá vàng nguyên liệu nhập / chỉ (VNĐ)", "Giá nguyên liệu nhập (VNĐ)"),
    );
    const receiveLaborDong = parseDong(cell(row, "Công nhập (VNĐ)", "Công nhập"));
    const laborFeeDong = parseDong(cell(row, "Công bán (VNĐ)", "Công bán"));
    const costPriceDong = computeImportCostDong(
      sheetKind,
      materialPriceDong,
      metalWeightChi,
      receiveLaborDong,
      age.ok && Number.isFinite(age.value) ? age.value : goldAgeRaw || null,
    );

    const qty = Math.trunc(parseNumber(cell(row, "Số lượng")) ?? 1) || 1;
    const sellPriceDong = parseDong(
      cell(row, "Giá bán sản phẩm (VNĐ)", "Giá bán (VNĐ)", "Giá bán"),
    );

    preview.push({
      localId: crypto.randomUUID(),
      rowNumber: idx + 2,
      productName,
      brandName: cell(row, "Thương hiệu"),
      categoryName: cell(row, "Danh mục sản phẩm", "Danh mục"),
      productLine: cell(row, "Dòng sản phẩm"),
      productTypeName: cell(row, "Loại sản phẩm"),
      metalClassLabel: metalLabel,
      metalClass,
      totalWeightChi: parseNumber(cell(row, "Định lượng tổng (chỉ)")),
      stoneWeightChi: parseNumber(cell(row, "Định lượng đá (chỉ)", "Định lượng đá")),
      metalWeightChi,
      goldAgeRaw,
      goldAgeNormalized: age.ok && Number.isFinite(age.value) ? age.value : null,
      priceBrandName: cell(row, "Thương hiệu bảng giá"),
      priceRowLabel: cell(row, "Dòng bảng giá"),
      pricePurity: cell(row, "Độ tinh khiết bảng giá"),
      materialPriceDong,
      receiveLaborDong,
      laborFeeDong,
      costPriceDong,
      sellPriceDong,
      sellPriceFromFile: sellPriceDong != null,
      sellPriceManual: false,
      heso: parseNumber(cell(row, "Hệ số")),
      sellModeLabel: cell(row, "Chế độ giá bán"),
      quantity: qty,
      showLaborOnInvoice: parseBoolVi(cell(row, "Hiển thị công bán")),
      visibleOnWebsite: parseBoolVi(cell(row, "Hiển thị website")),
      supplierName: cell(row, "Nhà cung cấp (dòng)", "Nhà cung cấp", "NCC"),
      priceNote: cell(row, "Ghi chú giá", "Ghi chú"),
      errors,
    });
  });

  if (preview.length === 0 && rows.length > 0) {
    headerErrors.push(
      "Không có dòng hợp lệ (cột «Tên sản phẩm» trống hoặc sheet không khớp tab đang chọn).",
    );
  }

  return { sheetKind, rows: preview, headerErrors };
}

export async function parseExcelFile(
  file: File,
  forcedKind?: ExcelImportSheetKind,
): Promise<ExcelImportParseResult> {
  const XLSX = await import("xlsx");
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });

  const byForced = forcedKind
    ? wb.SheetNames.find((n) => sheetKindFromName(n) === forcedKind)
    : undefined;
  const byAnyData =
    wb.SheetNames.find((n) => {
      const kind = sheetKindFromName(n);
      return (
        kind != null &&
        !n.startsWith("0_") &&
        !n.startsWith("1_") &&
        !n.startsWith("3_") &&
        !n.startsWith("4_")
      );
    }) ?? wb.SheetNames[0];

  if (forcedKind && !byForced) {
    return {
      sheetKind: forcedKind,
      rows: [],
      headerErrors: [
        `File không có sheet «${forcedKind}» (10K/24K/610/Bạc). Chọn đúng tab trên màn hình rồi import lại.`,
      ],
    };
  }

  const dataSheetName = byForced ?? byAnyData;
  const kind = forcedKind ?? sheetKindFromName(dataSheetName) ?? "24K";
  const sheet = wb.Sheets[dataSheetName];
  if (!sheet) {
    return { sheetKind: kind, rows: [], headerErrors: [`Không đọc được sheet ${dataSheetName}`] };
  }
  trimSheetUsedRange(XLSX, sheet);
  const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
  return mapSheetRowsToPreview(kind, json);
}
