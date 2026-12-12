/**
 * Print jewelry labels — content 90 × 14 mm (die-cut), margin 0.
 *
 * Chrome print-preview pitfalls this module must avoid:
 * 1) iframe 0×0 or removed while dialog open → spinner forever / "0 sheets"
 * 2) @page size with a side < ~1" (14mm height) → Chrome layout hang / 0 pages
 *    → do NOT force size: 90mm 14mm; let the selected printer media (iDPRT …) drive
 *      page size; each .label-print-tag is still laid out at 90×14 mm.
 * 3) locking html/body height to one label clips multi-copy pagination.
 * 4) visibility:hidden on some Chrome+driver builds → blank / Loading preview forever
 *    → park iframe off-screen with opacity:0 instead.
 * 5) removing iframe in the same turn as afterprint while Chrome still rasterizes
 *    → blank preview on some PCs; delay teardown.
 */

import { labelGeometryMm } from "./geometry";
import type { LabelStockSize } from "./types";

/** Safety: remove iframe if afterprint never fires. */
const IFRAME_CLEANUP_MS = 5 * 60_000;
/** Keep frame alive after dialog closes so preview/driver can finish reading it. */
const IFRAME_TEARDOWN_DELAY_MS = 30_000;
/** Max wait for JsBarcode to paint SVG before clone. */
const BARCODE_PAINT_TIMEOUT_MS = 2500;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/** Poll hidden print batch until barcode SVGs have children (or timeout). */
async function waitUntilBarcodesPainted(): Promise<void> {
  const started = performance.now();
  while (performance.now() - started < BARCODE_PAINT_TIMEOUT_MS) {
    const svgs = document.querySelectorAll(
      ".label-print-batch .label-print-tag svg",
    );
    if (svgs.length === 0) return;
    let ready = true;
    svgs.forEach((svg) => {
      if (svg.childNodes.length === 0) ready = false;
    });
    if (ready) return;
    await new Promise<void>((r) => requestAnimationFrame(() => r()));
  }
}

/**
 * Open the browser print dialog for current `.label-print-tag` nodes.
 * Resolves `true` after `afterprint` (dialog closed). Resolves `false` if no
 * nodes / cannot open print. Callers must only write print history after a
 * successful print confirmation (PO D3) — this helper does not write history.
 */
export function printLabelNodes(_stockSize?: LabelStockSize): Promise<boolean> {
  return printLabelNodesAsync();
}

async function printLabelNodesAsync(): Promise<boolean> {
  await waitUntilBarcodesPainted();

  const nodes = Array.from(
    document.querySelectorAll(".label-print-batch .label-print-tag"),
  );
  if (nodes.length === 0) {
    console.warn("[label-print] no .label-print-tag nodes");
    return false;
  }

  const geo = labelGeometryMm();
  const pageW = geo.pageW;
  const pageH = geo.pageH;

  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.setAttribute("title", "label-print");
  // START - Cursor - P1-print-preview - 12/12/2026
  // Off-screen A4 viewport — NOT visibility:hidden (blank Loading on some Chrome+iDPRT).
  iframe.style.cssText =
    "position:fixed;left:-100vw;top:0;width:210mm;height:297mm;border:0;opacity:0;pointer-events:none;z-index:-1;";
  // END - Cursor - P1-print-preview - 12/12/2026
  document.body.appendChild(iframe);

  const idoc = iframe.contentDocument;
  const iwin = iframe.contentWindow;
  if (!idoc || !iwin) {
    iframe.remove();
    return false;
  }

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
    color: #000;
    font-family: Arial, Helvetica, sans-serif;
  }
  .label-print-tag {
    position: relative !important;
    display: block !important;
    width: ${pageW}mm !important;
    height: ${pageH}mm !important;
    page-break-after: always;
    break-after: page;
    box-shadow: none !important;
    overflow: hidden !important;
    opacity: 1 !important;
    visibility: visible !important;
  }
  .label-print-tag:last-child {
    page-break-after: auto;
    break-after: auto;
  }
  .label-print-tag [data-face],
  .label-print-tag [data-zone="tail"] {
    position: absolute !important;
  }
  .label-print-tag svg {
    display: block !important;
    max-width: 100% !important;
    overflow: visible !important;
  }
</style>
</head>
<body></body>
</html>`);
  idoc.close();

  for (const node of nodes) {
    const clone = node.cloneNode(true) as HTMLElement;
    clone.style.opacity = "1";
    clone.style.visibility = "visible";
    idoc.body.appendChild(clone);
  }

  try {
    if (idoc.fonts?.ready) await idoc.fonts.ready;
  } catch {
    /* ignore */
  }
  await wait(50);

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
      resolve(ok);
      // START - Cursor - P1-print-preview - 12/12/2026
      // Do not tear down in the same turn as afterprint — blank preview on some PCs.
      window.setTimeout(cleanup, IFRAME_TEARDOWN_DELAY_MS);
      // END - Cursor - P1-print-preview - 12/12/2026
    };

    const onAfterPrint = () => settle(true);

    const runPrint = () => {
      try {
        iwin.focus();
        iwin.addEventListener("afterprint", onAfterPrint, { once: true });
        // Some Chromium builds fire afterprint on the parent window only.
        window.addEventListener("afterprint", onAfterPrint, { once: true });
        window.setTimeout(() => {
          if (!settled) settle(false);
          else cleanup();
        }, IFRAME_CLEANUP_MS);
        iwin.print();
      } catch (err) {
        console.warn("[label-print] print() failed", err);
        settle(false);
        cleanup();
      }
    };

    window.setTimeout(runPrint, 100);
  });
}
