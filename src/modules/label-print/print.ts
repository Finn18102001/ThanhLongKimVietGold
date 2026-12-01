/**
 * Print jewelry labels — content 90 × 14 mm (die-cut), margin 0.
 *
 * Chrome print-preview pitfalls this module must avoid:
 * 1) iframe 0×0 or removed while dialog open → spinner forever / "0 sheets"
 * 2) @page size with a side < ~1" (14mm height) → Chrome layout hang / 0 pages
 *    → do NOT force size: 90mm 14mm; let the selected printer media (iDPRT …) drive
 *      page size; each .label-print-tag is still laid out at 90×14 mm.
 * 3) locking html/body height to one label clips multi-copy pagination.
 */

import { labelGeometryMm } from "./geometry";
import type { LabelStockSize } from "./types";

/** Safety: remove iframe if afterprint never fires. */
const IFRAME_CLEANUP_MS = 5 * 60_000;

/**
 * Open the browser print dialog for current `.label-print-tag` nodes.
 * Resolves `true` after `afterprint` (dialog closed). Resolves `false` if no
 * nodes / cannot open print. Callers must only write print history after a
 * successful print confirmation (PO D3) — this helper does not write history.
 */
export function printLabelNodes(_stockSize?: LabelStockSize): Promise<boolean> {
  const nodes = Array.from(document.querySelectorAll(".label-print-batch .label-print-tag"));
  if (nodes.length === 0) {
    console.warn("[label-print] no .label-print-tag nodes");
    return Promise.resolve(false);
  }

  const geo = labelGeometryMm();
  const pageW = geo.pageW;
  const pageH = geo.pageH;

  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  // Large hidden viewport — NOT 90×14. Sub-inch iframe height makes Chrome treat
  // the document as empty (0 sheets) and spin forever on print preview.
  iframe.style.cssText =
    "position:fixed;right:0;bottom:0;width:210mm;height:297mm;border:0;visibility:hidden;pointer-events:none;";
  document.body.appendChild(iframe);

  const idoc = iframe.contentDocument;
  const iwin = iframe.contentWindow;
  if (!idoc || !iwin) {
    iframe.remove();
    return Promise.resolve(false);
  }

  const bodyHtml = nodes.map((n) => n.outerHTML).join("\n");

  idoc.open();
  idoc.write(`<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>&nbsp;</title>
<style>
  /*
   * No @page size here. Forcing 90×14 mm (height 14mm < 1") hangs Chrome preview
   * with "Loading…" / 0 sheets. User's iDPRT media size supplies the paper;
   * each tag below is still exactly ${pageW}×${pageH} mm.
   */
  @page {
    margin: 0;
  }
  * {
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
    box-sizing: border-box;
  }
  html, body {
    margin: 0 !important;
    padding: 0 !important;
    width: auto;
    height: auto;
    background: #fff !important;
    overflow: visible;
  }
  .label-print-tag {
    position: relative !important;
    width: ${pageW}mm !important;
    height: ${pageH}mm !important;
    page-break-after: always;
    break-after: page;
    box-shadow: none !important;
    overflow: hidden !important;
  }
  .label-print-tag:last-child {
    page-break-after: auto;
    break-after: auto;
  }
  .label-print-tag [data-face],
  .label-print-tag [data-zone="tail"] {
    position: absolute !important;
  }
</style>
</head>
<body>${bodyHtml}</body>
</html>`);
  idoc.close();

  return new Promise<boolean>((resolve) => {
    let cleaned = false;
    let settled = false;

    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      try {
        iframe.remove();
      } catch {
        /* already gone */
      }
    };

    const settle = (ok: boolean) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(ok);
    };

    const runPrint = () => {
      try {
        iwin.focus();
        iwin.addEventListener("afterprint", () => settle(true), { once: true });
        // If afterprint never fires (rare WebViews), do not treat as success — no history.
        window.setTimeout(() => settle(false), IFRAME_CLEANUP_MS);
        iwin.print();
      } catch (err) {
        console.warn("[label-print] print() failed", err);
        settle(false);
      }
    };

    // Barcode SVG is painted via React effect before clone; give layout a beat.
    window.setTimeout(runPrint, 400);
  });
}
