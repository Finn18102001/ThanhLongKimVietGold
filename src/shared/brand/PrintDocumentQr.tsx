"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

/**
 * QR for print vouchers. Encodes the same stable document code as the Code 128 barcode.
 */
export function PrintDocumentQr({
  value,
  sizeMm = 20,
}: {
  value: string;
  sizeMm?: number;
}) {
  const code = value.trim();
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    if (!code) {
      setSrc(null);
      return;
    }
    let cancelled = false;
    void QRCode.toDataURL(code, {
      errorCorrectionLevel: "M",
      margin: 1,
      width: 256,
      color: { dark: "#000000", light: "#ffffff" },
    })
      .then((url) => {
        if (!cancelled) setSrc(url);
      })
      .catch(() => {
        if (!cancelled) setSrc(null);
      });
    return () => {
      cancelled = true;
    };
  }, [code]);

  if (!code || !src) return null;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={160}
      height={160}
      style={{
        display: "block",
        width: `${sizeMm}mm`,
        height: `${sizeMm}mm`,
        background: "#ffffff",
      }}
    />
  );
}
