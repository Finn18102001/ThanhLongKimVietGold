/**
 * USB-KBW (keyboard wedge) barcode listener for desk scanners.
 * Detects rapid key bursts ending with Enter; ignores slow human typing.
 * Generic only — no POS/purchase business rules here.
 */

export { normalizeLabelCode } from "./label-code";
// START - ECO0692_ANHNT - P28 - 28/12/2026
export { subscribeBarcodeWedge } from "./barcode-wedge-listener";
export type { BarcodeWedgeSubscribeOptions } from "./barcode-wedge-listener";
// END - ECO0692_ANHNT - P28 - 28/12/2026
