// START - ECO0692_ANHNT - P28 - 28/12/2026
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";

class FakeElement {
  tagName = "DIV";
  isContentEditable = false;
  isConnected = true;
  getAttribute(): string | null {
    return null;
  }
  dispatchEvent(): boolean {
    return true;
  }
}

class FakeInput extends FakeElement {
  tagName = "INPUT";
  type = "text";
  inputMode = "";
  inputEvents = 0;
  #value = "";
  get value() {
    return this.#value;
  }
  set value(next: string) {
    this.#value = next;
  }
  dispatchEvent(event: Event): boolean {
    if (event.type === "input") this.inputEvents += 1;
    return true;
  }
}

type Handler = (event: KeyboardEvent) => void;
let handler: Handler | null = null;

(globalThis as Record<string, unknown>).HTMLElement = FakeElement;
(globalThis as Record<string, unknown>).HTMLInputElement = FakeInput;
(globalThis as Record<string, unknown>).window = {
  addEventListener: (_type: string, fn: Handler) => {
    handler = fn;
  },
  removeEventListener: () => {
    handler = null;
  },
};

const { subscribeBarcodeWedge } = await import("./barcode-wedge-listener.ts");

/** Fire keydown then apply the browser default action when not prevented. */
function press(target: FakeElement, key: string, advanceMs: number): boolean {
  mock.timers.tick(advanceMs);
  let prevented = false;
  const event = {
    key,
    target,
    isComposing: false,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    preventDefault() {
      prevented = true;
    },
    stopPropagation() {},
  } as unknown as KeyboardEvent;
  handler?.(event);
  if (!prevented && target instanceof FakeInput) {
    if (key === "Backspace") target.value = target.value.slice(0, -1);
    else if (key.length === 1) target.value += key;
  }
  return prevented;
}

describe("subscribeBarcodeWedge", () => {
  let scans: string[];
  let unsubscribe: () => void;

  beforeEach(() => {
    mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1_000_000 });
    scans = [];
    unsubscribe = subscribeBarcodeWedge({ onScan: (code) => scans.push(code) });
  });

  afterEach(() => {
    unsubscribe();
    mock.timers.reset();
  });

  it("keeps Vietnamese IME (Unikey backspace + retype) bursts in a search input", () => {
    const input = new FakeInput();
    const human = 160;
    const ime = 2;
    press(input, "T", human);
    press(input, "u", human);
    press(input, "a", human);
    press(input, "Backspace", ime);
    press(input, "â", ime);
    press(input, "n", human);
    press(input, "Backspace", ime);
    press(input, "Backspace", ime);
    press(input, "ấ", ime);
    press(input, "n", ime);
    press(input, " ", human);
    press(input, "A", human);
    press(input, "n", human);
    press(input, "h", human);
    assert.equal(input.value, "Tuấn Anh");
    assert.deepEqual(scans, []);
  });

  it("does not swallow fast human typing in a text input", () => {
    const input = new FakeInput();
    for (const ch of "111112211211") press(input, ch, 30);
    press(input, "Enter", 400);
    assert.equal(input.value, "111112211211");
    assert.deepEqual(scans, []);
  });

  it("never hijacks numeric (money) inputs, even for a scanner-speed burst", () => {
    const input = new FakeInput();
    input.inputMode = "numeric";
    for (const ch of "111112211211") press(input, ch, 5);
    const prevented = press(input, "Enter", 5);
    assert.equal(prevented, false);
    assert.equal(input.value, "111112211211");
    assert.deepEqual(scans, []);
  });

  it("treats a rapid burst ending with Enter as a scan and restores the focused input", () => {
    const input = new FakeInput();
    input.value = "nhẫn";
    for (const ch of "MSP001234") press(input, ch, 8);
    const prevented = press(input, "Enter", 8);
    assert.equal(prevented, true);
    assert.deepEqual(scans, ["MSP001234"]);
    assert.equal(input.value, "nhẫn");
    assert.equal(input.inputEvents, 1);
  });

  it("still captures scans when focus is outside any input", () => {
    const body = new FakeElement();
    const swallowed = [..."MSP0099"].map((ch, i) => press(body, ch, i === 0 ? 500 : 8));
    assert.deepEqual(swallowed, [false, true, true, true, true, true, true]);
    assert.equal(press(body, "Enter", 8), true);
    assert.deepEqual(scans, ["MSP0099"]);
  });

  it("ignores a burst that idles out before Enter", () => {
    const input = new FakeInput();
    for (const ch of "ABC123") press(input, ch, 8);
    press(input, "Enter", 300);
    assert.deepEqual(scans, []);
    assert.equal(input.value, "ABC123");
  });
});
// END - ECO0692_ANHNT - P28 - 28/12/2026
