"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { UploadSimple, DownloadSimple } from "@phosphor-icons/react";
import { formatDong } from "@/shared/lib/money";
import { ResultAlert, type ResultAlertModel } from "@/shared/ui/ResultAlert";
import {
  applyExcelImportSkuFollowUps,
  getReceiveFundBalancesAction,
  receivePurchase,
} from "../actions";
import { formatActionError } from "@/shared/lib/action-result"; // ECO0692_ANHNT - excel-import-batch-sku-followup - 14/12/2026
import type {
  BrandCategoryLink,
  BrandOption,
  CategoryOption,
  PriceRowOption,
  ProductTypeOption,
} from "../types";
import {
  ReceivePaymentFooter,
  type ReceivePayMode,
} from "../components/ReceivePaymentFooter";
import { mapMetalClassLabel, normalizeExcelGoldAge } from "./normalizeGoldAge";
import { computeImportCostDong, parseExcelFile } from "./parseExcelImport";
import { isExcelHesoSellMode, matchImportPriceRow, withFilledHesoSell } from "./fillHesoSell";
import type { ExcelImportPreviewRow, ExcelImportSheetKind } from "./types";
import { resolveSkuSellPricingInput } from "../priceLink";

const SOFT_CAP = 50;
const HARD_CAP = 100;
const TEMPLATE_HREF = "/templates/TLKV_Format_Import_NhapKho_Vang_Bac.xlsx";

const SUB_TABS: { kind: ExcelImportSheetKind; label: string }[] = [
  { kind: "10K", label: "Vàng 10K" },
  { kind: "24K", label: "Vàng 24K" },
  { kind: "610", label: "Vàng 610" },
  { kind: "SILVER", label: "Bạc" },
];

const FIELD =
  "h-8 w-full min-w-[7rem] rounded border border-[var(--tlkv-line)] px-1.5 text-[11px] outline-none focus:border-[var(--tlkv-red)]";

function norm(s: string) {
  return s.trim().toLowerCase();
}

type PatchFn = (localId: string, patch: Partial<ExcelImportPreviewRow>) => void;

function TextCell({
  row,
  fieldKey,
  onPatch,
}: {
  row: ExcelImportPreviewRow;
  fieldKey: keyof ExcelImportPreviewRow;
  onPatch: PatchFn;
}) {
  const value = String(row[fieldKey] ?? "");
  return (
    <input
      value={value}
      onChange={(e) =>
        onPatch(row.localId, { [fieldKey]: e.target.value } as Partial<ExcelImportPreviewRow>)
      }
      className={FIELD}
    />
  );
}

/** Decimal edit: allow `.`, block `,` (do not auto-convert comma). Keep mid-typing "12.". */
function DecimalCell({
  value,
  onCommit,
  integerOnly = false,
}: {
  value: number | null | undefined;
  onCommit: (next: number | null) => void;
  integerOnly?: boolean;
}) {
  const [text, setText] = useState(value == null ? "" : String(value));
  useEffect(() => {
    setText(value == null ? "" : String(value));
  }, [value]);

  return (
    <input
      inputMode="decimal"
      value={text}
      onChange={(e) => {
        const raw = e.target.value;
        if (raw.includes(",")) return; // chặn phẩy — không đổi state
        if (integerOnly) {
          if (raw !== "" && !/^\d*$/.test(raw)) return;
          setText(raw);
          onCommit(raw === "" ? null : Math.trunc(Number(raw)));
          return;
        }
        if (raw !== "" && !/^\d*\.?\d*$/.test(raw)) return;
        setText(raw);
        if (raw === "" || raw === "." || raw.endsWith(".")) {
          // Giữ draft; chưa commit số dở
          return;
        }
        const n = Number(raw);
        onCommit(Number.isFinite(n) ? n : null);
      }}
      onBlur={() => {
        if (text === "" || text === ".") {
          setText("");
          onCommit(null);
          return;
        }
        const n = Number(text);
        if (!Number.isFinite(n)) {
          setText(value == null ? "" : String(value));
          return;
        }
        const committed = integerOnly ? Math.trunc(n) : n;
        setText(String(committed));
        onCommit(committed);
      }}
      className={FIELD}
    />
  );
}

/** Hàm lượng: cho `.`, chặn `,`; luôn bind raw string (không ép Number khi đang gõ). */
function GoldAgeCell({
  row,
  onPatch,
}: {
  row: ExcelImportPreviewRow;
  onPatch: PatchFn;
}) {
  return (
    <input
      inputMode="decimal"
      value={row.goldAgeRaw}
      onChange={(e) => {
        const raw = e.target.value;
        if (raw.includes(",") || raw.includes("%")) return; // chặn phẩy và %
        if (raw !== "" && !/^\d*\.?\d*$/.test(raw)) return;
        const age = raw.trim() ? normalizeExcelGoldAge(raw) : null;
        onPatch(row.localId, {
          goldAgeRaw: raw,
          goldAgeNormalized:
            age && age.ok && Number.isFinite(age.value) ? age.value : null,
        });
      }}
      className={FIELD}
    />
  );
}

export function ExcelImportPanel({
  brands,
  categories,
  priceRows,
  productTypes,
  brandCategories,
}: {
  brands: BrandOption[];
  categories: CategoryOption[];
  priceRows: PriceRowOption[];
  productTypes: ProductTypeOption[];
  brandCategories: BrandCategoryLink[];
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [sheetKind, setSheetKind] = useState<ExcelImportSheetKind>("24K");
  const [fileName, setFileName] = useState<string>("");
  const [rows, setRows] = useState<ExcelImportPreviewRow[]>([]);
  const [headerErrors, setHeaderErrors] = useState<string[]>([]);
  const [parsing, setParsing] = useState(false);
  const [pending, setPending] = useState(false);
  const [alert, setAlert] = useState<ResultAlertModel | null>(null);
  const [payMode, setPayMode] = useState<ReceivePayMode>("UNPAID");
  const [paidCashDong, setPaidCashDong] = useState(0);
  const [paidTransferDong, setPaidTransferDong] = useState(0);
  const [reason, setReason] = useState("Nhập hàng Excel");
  const [fundWarningAck, setFundWarningAck] = useState(false);
  const [cashBalanceDong, setCashBalanceDong] = useState<number | null>(null);
  const [bankBalanceDong, setBankBalanceDong] = useState<number | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const isSilver = sheetKind === "SILVER";
  const previewActive = rows.length > 0;

  useEffect(() => {
    void getReceiveFundBalancesAction().then((res) => {
      if (!res.ok) return;
      setCashBalanceDong(res.data.cashBalanceDong);
      setBankBalanceDong(res.data.bankBalanceDong);
    });
  }, []);

  const totalDong = useMemo(
    () =>
      rows.reduce((sum, r) => {
        const unit = r.costPriceDong ?? 0;
        return sum + unit * (r.quantity || 1);
      }, 0),
    [rows],
  );

  const firstErrorIndex = rows.findIndex((r) => r.errors.length > 0);

  async function onFile(file: File | null) {
    if (!file) return;
    setFileName(file.name);
    setAlert(null);
    setHeaderErrors([]);
    setRows([]);
    setParsing(true);
    try {
      const parsed = await parseExcelFile(file, sheetKind);
      setHeaderErrors(parsed.headerErrors);
      if (parsed.headerErrors.length) {
        setRows([]);
        return;
      }
      if (parsed.rows.length > HARD_CAP) {
        setHeaderErrors([`Vượt hard-cap ${HARD_CAP} dòng / lần Import.`]);
        setRows([]);
        return;
      }
      setRows(parsed.rows.map((row) => withFilledHesoSell(row, sheetKind, priceRows)));
      if (parsed.rows.length > SOFT_CAP) {
        setAlert({
          tone: "error",
          title: "Vượt soft-cap",
          reason: `File có ${parsed.rows.length} dòng (soft-cap ${SOFT_CAP}). Vẫn có thể Confirm nếu ≤ ${HARD_CAP}.`,
        });
      }
    } catch (e) {
      setHeaderErrors([e instanceof Error ? e.message : "Không đọc được file Excel."]);
      setRows([]);
    } finally {
      setParsing(false);
    }
  }

  function patchRow(localId: string, patch: Partial<ExcelImportPreviewRow>) {
    setRows((prev) =>
      prev.map((r) => {
        if (r.localId !== localId) return r;
        const next = { ...r, ...patch };
        if (patch.metalClassLabel !== undefined) {
          next.metalClass = mapMetalClassLabel(next.metalClassLabel);
        }
        if (patch.sellPriceDong !== undefined) {
          if (patch.sellPriceDong == null) {
            next.sellPriceManual = false;
            next.sellPriceFromFile = false;
          } else {
            next.sellPriceManual = true;
          }
        }
        if (
          patch.costPriceDong === undefined &&
          (patch.materialPriceDong !== undefined ||
            patch.metalWeightChi !== undefined ||
            patch.receiveLaborDong !== undefined ||
            patch.goldAgeNormalized !== undefined ||
            patch.goldAgeRaw !== undefined)
        ) {
          next.costPriceDong = computeImportCostDong(
            sheetKind,
            next.materialPriceDong,
            next.metalWeightChi,
            next.receiveLaborDong,
            next.goldAgeNormalized ?? next.goldAgeRaw,
          );
        }
        const hesoInputsChanged =
          patch.heso !== undefined ||
          patch.metalWeightChi !== undefined ||
          patch.goldAgeNormalized !== undefined ||
          patch.goldAgeRaw !== undefined ||
          patch.laborFeeDong !== undefined ||
          patch.priceRowLabel !== undefined ||
          patch.sellModeLabel !== undefined ||
          (patch.sellPriceDong !== undefined && patch.sellPriceDong == null);
        if (hesoInputsChanged) {
          return withFilledHesoSell(next, sheetKind, priceRows);
        }
        return next;
      }),
    );
  }

  function cancelImport() {
    if (pending) return;
    setRows([]);
    setFileName("");
    setHeaderErrors([]);
    setPayMode("UNPAID");
    setPaidCashDong(0);
    setPaidTransferDong(0);
    setFundWarningAck(false);
    setReason("Nhập hàng Excel");
    setIdempotencyKey(crypto.randomUUID());
    setAlert(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  async function onConfirm() {
    if (pending || rows.length === 0) return;
    if (headerErrors.length) return;
    if (firstErrorIndex >= 0) {
      setAlert({
        tone: "error",
        title: "Còn dòng lỗi",
        reason: `Dòng Excel #${rows[firstErrorIndex].rowNumber}: ${rows[firstErrorIndex].errors.join("; ")}`,
      });
      document.getElementById(`excel-row-${rows[firstErrorIndex].localId}`)?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
      return;
    }

    const items: Array<Record<string, unknown>> = [];
    for (const row of rows) {
      const brand = brands.find((b) => norm(b.name) === norm(row.brandName));
      if (!brand) {
        setAlert({
          tone: "error",
          title: "Không khớp thương hiệu",
          reason: `Dòng #${row.rowNumber}: «${row.brandName || "(trống)"}» — chọn/điền đúng tên hệ thống.`,
        });
        return;
      }
      const category = row.categoryName
        ? categories.find((c) => norm(c.name) === norm(row.categoryName))
        : null;
      if (row.categoryName && !category) {
        setAlert({
          tone: "error",
          title: "Không khớp danh mục",
          reason: `Dòng #${row.rowNumber}: «${row.categoryName}»`,
        });
        return;
      }
      if (category) {
        const linked = brandCategories.some(
          (l) => l.brandId === brand.id && l.categoryId === category.id,
        );
        if (!linked) {
          setAlert({
            tone: "error",
            title: "Thương hiệu chưa liên kết danh mục",
            reason: `Dòng #${row.rowNumber}: ${brand.name} ↔ ${category.name}`,
          });
          return;
        }
      }
      const productType = row.productTypeName
        ? productTypes.find((t) => norm(t.name) === norm(row.productTypeName))
        : null;
      const priceRow = matchImportPriceRow(row, priceRows);
      const metalClass = row.metalClass || mapMetalClassLabel(row.metalClassLabel);
      if (!metalClass) {
        setAlert({
          tone: "error",
          title: "Thiếu loại vàng/bạc",
          reason: `Dòng #${row.rowNumber}`,
        });
        return;
      }
      if (row.costPriceDong == null || row.costPriceDong < 0) {
        setAlert({
          tone: "error",
          title: "Thiếu giá vốn",
          reason: `Dòng #${row.rowNumber}: điền NL + định lượng (+ công nhập) hoặc giá vốn.`,
        });
        return;
      }
      items.push({
        sku_id: null,
        expected_qty: row.quantity,
        received_qty: row.quantity,
        cost_price_dong: row.costPriceDong,
        weight_chi: row.metalWeightChi,
        supplier_name: row.supplierName.trim() || null,
        order_product: {
          name: row.productName,
          brand_id: brand.id,
          category_id: category?.id ?? null,
          product_type_id: productType?.id ?? null,
          metal_class: metalClass,
          price_row_id: priceRow?.id ?? null,
          price_note: row.priceNote || row.productLine || "",
          sku_prefix: "TLKVTS",
          visible: row.visibleOnWebsite === true,
          weight_chi: row.metalWeightChi,
          gold_age:
            row.goldAgeNormalized != null ? String(row.goldAgeNormalized) : null,
        },
      });
    }

    const fd = new FormData();
    fd.set("idempotency_key", idempotencyKey);
    fd.set("pay_mode", payMode);
    fd.set("paid_cash_dong", String(paidCashDong));
    fd.set("paid_transfer_dong", String(paidTransferDong));
    fd.set("paid_dong", String(paidCashDong + paidTransferDong));
    fd.set(
      "payment_method",
      paidCashDong > 0 && paidTransferDong > 0
        ? "MIXED"
        : paidTransferDong > 0
          ? "TRANSFER"
          : "CASH",
    );
    fd.set("supplier_name", rows[0]?.supplierName?.trim() || "Nguồn hàng");
    fd.set("reason", reason.trim() || "Nhập hàng Excel");
    fd.set("goods_status", "RECEIVED");
    fd.set("items", JSON.stringify(items));

    // START - ECO0692_ANHNT - excel-import-batch-sku-followup - 14/12/2026
    setPending(true);
    let receiptNo: string | null = null;
    try {
      const result = await receivePurchase(fd);
      receiptNo = result.receipt_no ?? null;
      const codes = result.orderSkus ?? [];
      const followUps = codes.map((code, i) => {
        const row = rows[i];
        const sellLaborRaw = row?.laborFeeDong;
        const sellLabor =
          sellLaborRaw == null ? null : Math.trunc(Number(sellLaborRaw));
        let sellPricing: {
          mode: "LINK" | "HESO";
          hl: number | null;
          multiplier: number | null;
        } | null = null;
        if (row && !isSilver && isExcelHesoSellMode(row)) {
          sellPricing = resolveSkuSellPricingInput({
            metalKind: "gold",
            sellMode: "heso",
            purityText:
              row.goldAgeNormalized != null ? String(row.goldAgeNormalized) : row.goldAgeRaw,
            heso: row.heso == null ? "" : String(row.heso),
          });
        }
        const manualSell =
          row &&
          row.sellPriceDong != null &&
          row.sellPriceDong > 0 &&
          (isSilver || row.sellPriceManual)
            ? {
                metalKind: (isSilver ? "silver" : "gold") as "silver" | "gold",
                manualSellDong: row.sellPriceDong,
              }
            : null;
        const buyLaborRaw = row?.receiveLaborDong;
        const buyLabor =
          buyLaborRaw == null ? null : Math.trunc(Number(buyLaborRaw));
        return {
          skuCode: code,
          sellLaborDong:
            sellLabor != null && Number.isInteger(sellLabor) && sellLabor >= 0
              ? sellLabor
              : null,
          buyLaborDong:
            buyLabor != null && Number.isInteger(buyLabor) && buyLabor >= 0
              ? buyLabor
              : null,
          showLaborOnInvoice: row?.showLaborOnInvoice ?? null,
          sellPricing,
          manualSell,
        };
      });

      const follow = await applyExcelImportSkuFollowUps(followUps);
      // Phiếu đã tạo → luôn clear form + đổi idempotency (tránh import trùng cùng lô).
      setRows([]);
      setFileName("");
      setHeaderErrors([]);
      setPayMode("UNPAID");
      setPaidCashDong(0);
      setPaidTransferDong(0);
      setIdempotencyKey(crypto.randomUUID());
      if (fileRef.current) fileRef.current.value = "";

      if (!follow.ok) {
        setAlert({
          tone: "error",
          title: "Đã nhập kho — chưa ghi hết công bán",
          reason: formatActionError(
            follow.message,
            "Phiếu đã tạo nhưng không ghi được công bán / giá bán SKU.",
          ),
          detail: `Phiếu ${result.receipt_no}. Kho đã đổi — bổ sung công bán trên SKU; không import lại cùng lô.`,
        });
        return;
      }
      if (follow.data.failCount > 0) {
        const sample = follow.data.failures
          .slice(0, 5)
          .map((f) => `${f.skuCode}: ${f.message}`)
          .join(" · ");
        setAlert({
          tone: "error",
          title: "Đã nhập kho — một phần SKU thiếu công bán",
          reason: `Ghi OK ${follow.data.okCount}/${codes.length} SKU · lỗi ${follow.data.failCount}.`,
          detail: `${sample}${follow.data.failCount > 5 ? "…" : ""} Phiếu ${result.receipt_no}.`,
        });
      } else {
        setAlert({
          tone: "success",
          title: "Import thành công",
          reason: `Phiếu ${result.receipt_no} · ${items.length} dòng · TT ${result.paymentStatus ?? "UNPAID"}`,
          detail: codes.length ? `SKU: ${codes.join(", ")}` : undefined,
        });
      }
    } catch (e) {
      if (receiptNo) {
        setRows([]);
        setFileName("");
        setHeaderErrors([]);
        setPayMode("UNPAID");
        setPaidCashDong(0);
        setPaidTransferDong(0);
        setIdempotencyKey(crypto.randomUUID());
        if (fileRef.current) fileRef.current.value = "";
      }
      setAlert({
        tone: "error",
        title: receiptNo ? "Đã nhập kho — lỗi bước sau" : "Import thất bại",
        reason: e instanceof Error ? e.message : "Không nhập được hàng.",
        detail: receiptNo
          ? `Phiếu ${receiptNo} đã tạo / kho đã đổi. Kiểm tra công bán trên SKU; không import lại cùng lô.`
          : "Kho chưa đổi. Cần migration P12 dual-pay trên DB nếu RPC báo thiếu tham số.",
      });
    } finally {
      setPending(false);
    }
    // END - ECO0692_ANHNT - excel-import-batch-sku-followup - 14/12/2026
  }

  return (
    <section className="rounded-xl border border-[var(--tlkv-line)] bg-white p-4">
      <div className="flex flex-wrap gap-1.5">
        {SUB_TABS.map((t) => (
          <button
            key={t.kind}
            type="button"
            disabled={previewActive}
            onClick={() => {
              if (previewActive) return;
              setSheetKind(t.kind);
            }}
            className={`h-9 rounded-lg px-3 text-[12px] font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${
              sheetKind === t.kind
                ? "bg-[var(--tlkv-red)] text-white disabled:opacity-100"
                : "border border-[var(--tlkv-line)]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.xls"
          className="sr-only"
          onChange={(e) => void onFile(e.target.files?.[0] ?? null)}
        />
        <button
          type="button"
          disabled={previewActive || pending || parsing}
          onClick={() => fileRef.current?.click()}
          className="inline-flex h-11 items-center gap-2 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white shadow-sm hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <UploadSimple size={18} weight="bold" />
          Chọn file Excel
        </button>
        <a
          href={TEMPLATE_HREF}
          download
          className="inline-flex h-11 items-center gap-2 rounded-lg border-2 border-[var(--tlkv-red)] bg-white px-4 text-[13px] font-semibold text-[var(--tlkv-red)] hover:bg-red-50"
        >
          <DownloadSimple size={18} weight="bold" />
          Tải template file excel nhập Kho
        </a>
        {fileName ? (
          <span className="text-[12px] text-[var(--tlkv-muted)]">
            {fileName}
            {parsing ? " — Đang đọc file…" : null}
          </span>
        ) : null}
      </div>

      {headerErrors.length > 0 ? (
        <ul className="mt-3 list-disc rounded-lg border border-[var(--tlkv-red)]/30 bg-red-50 px-5 py-2 text-[12px] text-[var(--tlkv-red)]">
          {headerErrors.map((err) => (
            <li key={err}>{err}</li>
          ))}
        </ul>
      ) : null}

      {rows.length > 0 ? (
        <>
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-max text-left text-[11px]">
              <thead>
                <tr className="border-b border-[var(--tlkv-line)] text-[var(--tlkv-muted)]">
                  <th className="py-2 pr-2">#</th>
                  <th className="py-2 pr-2">Tên sản phẩm</th>
                  <th className="py-2 pr-2">Thương hiệu</th>
                  <th className="py-2 pr-2">Danh mục</th>
                  <th className="py-2 pr-2">Dòng SP</th>
                  <th className="py-2 pr-2">Loại SP</th>
                  <th className="py-2 pr-2">{isSilver ? "Loại bạc" : "Loại vàng"}</th>
                  <th className="py-2 pr-2">ĐL tổng</th>
                  <th className="py-2 pr-2">ĐL đá</th>
                  <th className="py-2 pr-2">{isSilver ? "ĐL kim loại" : "ĐL vàng"}</th>
                  <th className="py-2 pr-2">HL</th>
                  <th className="py-2 pr-2">TH bảng giá</th>
                  <th className="py-2 pr-2">Dòng bảng giá</th>
                  <th className="py-2 pr-2">Độ TK BG</th>
                  <th className="py-2 pr-2">{isSilver ? "Giá NL" : "Giá NL/chỉ"}</th>
                  <th className="py-2 pr-2">Công nhập</th>
                  <th className="py-2 pr-2">Công bán</th>
                  {!isSilver ? <th className="py-2 pr-2">Chế độ giá bán</th> : null}
                  {!isSilver ? <th className="py-2 pr-2">Hệ số</th> : null}
                  <th className="py-2 pr-2">{isSilver ? "Giá bán SP" : "Giá bán"}</th>
                  <th className="py-2 pr-2">Giá vốn/chiếc</th>
                  <th className="py-2 pr-2">SL</th>
                  <th className="py-2 pr-2">Hiện công</th>
                  <th className="py-2 pr-2">Website</th>
                  <th className="py-2 pr-2">NCC (dòng)</th>
                  <th className="py-2 pr-2">Ghi chú giá</th>
                  <th className="py-2">Lỗi</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.localId}
                    id={`excel-row-${row.localId}`}
                    className={`border-b border-[var(--tlkv-line)] align-top ${
                      row.errors.length ? "bg-red-50" : ""
                    }`}
                  >
                    <td className="py-1 pr-2 font-mono">{row.rowNumber}</td>
                    <td className="py-1 pr-2">
                      <TextCell row={row} fieldKey="productName" onPatch={patchRow} />
                    </td>
                    <td className="py-1 pr-2">
                      <TextCell row={row} fieldKey="brandName" onPatch={patchRow} />
                    </td>
                    <td className="py-1 pr-2">
                      <TextCell row={row} fieldKey="categoryName" onPatch={patchRow} />
                    </td>
                    <td className="py-1 pr-2">
                      <TextCell row={row} fieldKey="productLine" onPatch={patchRow} />
                    </td>
                    <td className="py-1 pr-2">
                      <TextCell row={row} fieldKey="productTypeName" onPatch={patchRow} />
                    </td>
                    <td className="py-1 pr-2">
                      <TextCell row={row} fieldKey="metalClassLabel" onPatch={patchRow} />
                    </td>
                    <td className="py-1 pr-2">
                      <DecimalCell
                        value={row.totalWeightChi}
                        onCommit={(n) => patchRow(row.localId, { totalWeightChi: n })}
                      />
                    </td>
                    <td className="py-1 pr-2">
                      <DecimalCell
                        value={row.stoneWeightChi}
                        onCommit={(n) => patchRow(row.localId, { stoneWeightChi: n })}
                      />
                    </td>
                    <td className="py-1 pr-2">
                      <DecimalCell
                        value={row.metalWeightChi}
                        onCommit={(n) => patchRow(row.localId, { metalWeightChi: n })}
                      />
                    </td>
                    <td className="py-1 pr-2">
                      <GoldAgeCell row={row} onPatch={patchRow} />
                    </td>
                    <td className="py-1 pr-2">
                      <TextCell row={row} fieldKey="priceBrandName" onPatch={patchRow} />
                    </td>
                    <td className="py-1 pr-2">
                      <TextCell row={row} fieldKey="priceRowLabel" onPatch={patchRow} />
                    </td>
                    <td className="py-1 pr-2">
                      <TextCell row={row} fieldKey="pricePurity" onPatch={patchRow} />
                    </td>
                    <td className="py-1 pr-2">
                      <DecimalCell
                        value={row.materialPriceDong}
                        integerOnly
                        onCommit={(n) => patchRow(row.localId, { materialPriceDong: n })}
                      />
                    </td>
                    <td className="py-1 pr-2">
                      <DecimalCell
                        value={row.receiveLaborDong}
                        integerOnly
                        onCommit={(n) => patchRow(row.localId, { receiveLaborDong: n })}
                      />
                    </td>
                    <td className="py-1 pr-2">
                      <DecimalCell
                        value={row.laborFeeDong}
                        integerOnly
                        onCommit={(n) => patchRow(row.localId, { laborFeeDong: n })}
                      />
                    </td>
                    {!isSilver ? (
                      <td className="py-1 pr-2">
                        <TextCell row={row} fieldKey="sellModeLabel" onPatch={patchRow} />
                      </td>
                    ) : null}
                    {!isSilver ? (
                      <td className="py-1 pr-2">
                        <DecimalCell
                          value={row.heso}
                          onCommit={(n) => patchRow(row.localId, { heso: n })}
                        />
                      </td>
                    ) : null}
                    <td className="py-1 pr-2">
                      <DecimalCell
                        value={row.sellPriceDong}
                        integerOnly
                        onCommit={(n) => patchRow(row.localId, { sellPriceDong: n })}
                      />
                    </td>
                    <td className="py-1 pr-2">
                      <DecimalCell
                        value={row.costPriceDong}
                        integerOnly
                        onCommit={(n) => patchRow(row.localId, { costPriceDong: n })}
                      />
                    </td>
                    <td className="py-1 pr-2">
                      <DecimalCell
                        value={row.quantity}
                        integerOnly
                        onCommit={(n) =>
                          patchRow(row.localId, {
                            quantity: Math.max(1, Math.trunc(n ?? 1)),
                          })
                        }
                      />
                    </td>
                    <td className="py-1 pr-2">
                      <select
                        value={
                          row.showLaborOnInvoice == null
                            ? ""
                            : row.showLaborOnInvoice
                              ? "1"
                              : "0"
                        }
                        onChange={(e) =>
                          patchRow(row.localId, {
                            showLaborOnInvoice:
                              e.target.value === "" ? null : e.target.value === "1",
                          })
                        }
                        className={FIELD}
                      >
                        <option value="">—</option>
                        <option value="1">Có</option>
                        <option value="0">Không</option>
                      </select>
                    </td>
                    <td className="py-1 pr-2">
                      <select
                        value={
                          row.visibleOnWebsite == null ? "" : row.visibleOnWebsite ? "1" : "0"
                        }
                        onChange={(e) =>
                          patchRow(row.localId, {
                            visibleOnWebsite:
                              e.target.value === "" ? null : e.target.value === "1",
                          })
                        }
                        className={FIELD}
                      >
                        <option value="">—</option>
                        <option value="1">Có</option>
                        <option value="0">Không</option>
                      </select>
                    </td>
                    <td className="py-1 pr-2">
                      <TextCell row={row} fieldKey="supplierName" onPatch={patchRow} />
                    </td>
                    <td className="py-1 pr-2">
                      <TextCell row={row} fieldKey="priceNote" onPatch={patchRow} />
                    </td>
                    <td className="py-1 text-[var(--tlkv-red)]">{row.errors.join("; ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="mt-2 text-[12px] text-[var(--tlkv-muted)]">
            {rows.length} dòng · Tổng vốn {formatDong(totalDong)}
          </p>

          <div className="mt-4">
            <ReceivePaymentFooter
              payMode={payMode}
              onPayModeChange={setPayMode}
              totalDong={totalDong}
              paidCashDong={paidCashDong}
              paidTransferDong={paidTransferDong}
              onPaidCashChange={setPaidCashDong}
              onPaidTransferChange={setPaidTransferDong}
              reason={reason}
              onReasonChange={setReason}
              cashBalanceDong={cashBalanceDong}
              bankBalanceDong={bankBalanceDong}
              fundWarningAck={fundWarningAck}
              onFundWarningAckChange={setFundWarningAck}
              pending={pending}
              showSubmit={false}
            />
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={pending}
                onClick={cancelImport}
                className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-sm font-semibold disabled:opacity-40"
              >
                Hủy nhập
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => void onConfirm()}
                className="h-10 rounded-lg bg-[var(--tlkv-green)] px-4 text-sm font-semibold text-white disabled:opacity-40"
              >
                {pending ? "Đang nhập…" : "Xác nhận nhận hàng"}
              </button>
            </div>
          </div>
        </>
      ) : null}

      {alert ? (
        <ResultAlert alert={alert} onClose={() => setAlert(null)}>
          <button
            type="button"
            onClick={() => setAlert(null)}
            className={`h-10 rounded-lg px-4 text-[13px] font-semibold text-white ${
              alert.tone === "success" ? "bg-[var(--tlkv-green)]" : "bg-[var(--tlkv-red)]"
            }`}
          >
            Đã hiểu
          </button>
        </ResultAlert>
      ) : null}
    </section>
  );
}
