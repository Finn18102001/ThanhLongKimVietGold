"use client";

import { BRAND_LOGO_MARK } from "@/shared/brand/assets";
import { PrintDocumentBarcode } from "@/shared/brand/PrintDocumentBarcode";
import { usePrintIdentity } from "@/shared/brand/use-print-identity";

/**
 * Brand identity block for TLKV print vouchers.
 * Locked to PHIẾU MUA HÀNG KIÊM NHẬP KHO VÀ CHI TIỀN header layout.
 * Optional documentCode: Code 128 (HD… / BUY-…) on the right — YC thu/chi only.
 * Address / hotline follow the document branch (MB-22). Cơ sở chính giữ nguyên nội dung cũ.
 */
export function PrintBrandIdentityHeader({
  documentCode,
  documentCodeFontSize = "9pt",
  barcodeScale = 1,
  branchId = null,
}: {
  documentCode?: string | null;
  /** Mã dưới barcode (YC: cùng cỡ value «Khách hàng»). */
  documentCodeFontSize?: string;
  /** Scale barcode bars + frame (YC thu/chi: 1.1 = +10%). */
  barcodeScale?: number;
  branchId?: string | null;
} = {}) {
  const code = documentCode?.trim() || "";
  const scale = Number.isFinite(barcodeScale) && barcodeScale > 0 ? barcodeScale : 1;
  const barcodeHeightPx = Math.round(30 * scale);
  const frameMaxWidthMm = 52 * scale;
  const barcodeMaxWidthMm = 48 * scale;
  const identity = usePrintIdentity(branchId);

  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        <div
          className="flex shrink-0 items-center justify-center"
          style={{ width: "16mm", height: "16mm", background: "#b91c1c" }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={BRAND_LOGO_MARK}
            alt=""
            width={52}
            height={52}
            style={{ width: "13mm", height: "13mm", objectFit: "contain" }}
          />
        </div>
        <div className="min-w-0">
          <p className="font-bold uppercase tracking-wide" style={{ fontSize: "14pt", color: "#b91c1c" }}>
            THĂNG LONG KIM VIỆT
          </p>
          <p className="font-semibold uppercase tracking-wide" style={{ fontSize: "11pt", marginTop: 2 }}>
            GIỮ VÀNG - GIỮ PHÚC - GIỮ NIỀM TIN
          </p>
          <p style={{ fontSize: "11pt", marginTop: 2 }}>
            {identity.addressLine}
          </p>
          <p style={{ fontSize: "11pt" }}>{identity.hotlineLine}</p>
        </div>
      </div>

      {code ? (
        <div
          className="shrink-0 text-right"
          style={{ maxWidth: `${frameMaxWidthMm}mm`, paddingTop: "1mm" }}
        >
          <div
            style={{
              display: "inline-block",
              background: "#ffffff",
              padding: "1mm 1.5mm",
            }}
          >
            <PrintDocumentBarcode
              value={code}
              heightPx={barcodeHeightPx}
              maxWidthMm={barcodeMaxWidthMm}
            />
            <p
              style={{
                marginTop: "1mm",
                fontSize: documentCodeFontSize,
                fontWeight: 700,
                letterSpacing: "0.02em",
                fontVariantNumeric: "tabular-nums",
                textAlign: "center",
                lineHeight: 1.2,
              }}
            >
              {code}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
