// START - ECO0692_ANHNT - P28 - 28/12/2026
/**
 * USB-KBW (keyboard wedge) barcode listener for desk scanners.
 * Detects rapid key bursts ending with Enter; ignores slow human typing.
 * Generic only — no POS/purchase business rules here. Kept import-free so `node --test` can load it.
 */

export type BarcodeWedgeSubscribeOptions = {
  onScan: (code: string) => void;
  /** When false, listener ignores events. Default true. */
  enabled?: boolean;
  /** Max gap between chars to stay in a scan burst (ms). Default 55. */
  interKeyMs?: number;
  /** Minimum code length to accept. Default 3. */
  minLength?: number;
  /** Idle clear of partial buffer (ms). Default 120. */
  idleResetMs?: number;
  /** Return true to skip this event (modals, etc.). */
  shouldIgnore?: (event: KeyboardEvent) => boolean;
};

type InputSnapshot = { el: HTMLInputElement; value: string };

const NUMERIC_INPUT_MODES = new Set(["numeric", "decimal", "tel"]);

function isTextEntryTarget(target: EventTarget | null): boolean {
  if (typeof HTMLElement === "undefined" || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return false;
}

function asInput(target: EventTarget | null): HTMLInputElement | null {
  if (typeof HTMLInputElement === "undefined" || !(target instanceof HTMLInputElement)) return null;
  return target;
}

/** Money / quantity / phone fields: never treat keystrokes there as a scan. */
function isNumericInput(input: HTMLInputElement): boolean {
  if (input.type === "number") return true;
  const mode = (input.inputMode || input.getAttribute("inputmode") || "").toLowerCase();
  return NUMERIC_INPUT_MODES.has(mode);
}

/** Write through the native setter so React's controlled onChange sees the restore. */
function restoreInputValue(snapshot: InputSnapshot) {
  const { el, value } = snapshot;
  if (!el.isConnected || el.value === value) return;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  if (setter) setter.call(el, value);
  else el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * Subscribe to window capture keydown. Returns unsubscribe.
 * Typed characters are never swallowed: Vietnamese IMEs (Unikey/EVKey) and fast typists emit
 * sub-`interKeyMs` bursts that must still reach the field. Only a burst that ends with Enter is
 * a scan; then a focused text input is restored to its pre-burst value and `onScan` runs.
 */
export function subscribeBarcodeWedge(options: BarcodeWedgeSubscribeOptions): () => void {
  const interKeyMs = options.interKeyMs ?? 55;
  const minLength = options.minLength ?? 3;
  const idleResetMs = options.idleResetMs ?? 120;

  let buffer = "";
  let lastAt = 0;
  let rapid = false;
  let snapshot: InputSnapshot | null = null;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;

  function reset() {
    buffer = "";
    lastAt = 0;
    rapid = false;
    snapshot = null;
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
  }

  function armIdle() {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(reset, idleResetMs);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (options.enabled === false) return;
    if (event.isComposing) return;
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (options.shouldIgnore?.(event)) return;

    // Never hijack textarea / select / contenteditable (notes, etc.).
    if (isTextEntryTarget(event.target)) {
      reset();
      return;
    }

    const input = asInput(event.target);
    if (input && isNumericInput(input)) {
      reset();
      return;
    }

    if (event.key === "Enter") {
      if (rapid && buffer.length >= minLength) {
        event.preventDefault();
        event.stopPropagation();
        const code = buffer;
        const restore = snapshot;
        reset();
        if (restore) restoreInputValue(restore);
        options.onScan(code);
      } else {
        reset();
      }
      return;
    }

    if (event.key === "Escape") {
      reset();
      return;
    }

    // Printable char only (wedge sends digits/letters/symbols one key at a time).
    if (event.key.length !== 1) return;

    const now = Date.now();
    if (lastAt > 0 && now - lastAt <= interKeyMs) {
      buffer += event.key;
      lastAt = now;
      rapid = true;
      // Outside text inputs (body / buttons) keep wedge chars from triggering page shortcuts.
      if (!input) {
        event.preventDefault();
        event.stopPropagation();
      }
      armIdle();
      return;
    }

    // Slow gap or first char: start a new candidate buffer; allow default (may be human).
    buffer = event.key;
    lastAt = now;
    rapid = false;
    snapshot = input ? { el: input, value: input.value } : null;
    armIdle();
  }

  window.addEventListener("keydown", onKeyDown, true);
  return () => {
    window.removeEventListener("keydown", onKeyDown, true);
    reset();
  };
}
// END - ECO0692_ANHNT - P28 - 28/12/2026
