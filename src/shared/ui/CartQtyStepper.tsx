"use client";

import { useEffect, useState } from "react";
import { Minus, Plus } from "@phosphor-icons/react";

/**
 * Cart line qty: ± buttons + direct integer edit.
 * Parent commits on blur/Enter and enforces stock / business caps.
 */
export function CartQtyStepper({
  value,
  onCommit,
  disabled = false,
}: {
  value: number;
  onCommit: (next: number) => void;
  disabled?: boolean;
}) {
  const [text, setText] = useState(String(value));
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!editing) setText(String(value));
  }, [value, editing]);

  function commitFromText() {
    setEditing(false);
    const raw = text.trim();
    if (!/^\d+$/.test(raw)) {
      setText(String(value));
      return;
    }
    const next = Number(raw);
    if (!Number.isInteger(next)) {
      setText(String(value));
      return;
    }
    onCommit(next);
  }

  return (
    <div className="flex h-7 w-[84px] items-center rounded-md border border-[var(--tlkv-line)]">
      <button
        type="button"
        aria-label="Giảm"
        disabled={disabled}
        onClick={() => onCommit(value - 1)}
        className="flex h-7 w-6 items-center justify-center disabled:opacity-40"
      >
        <Minus size={12} />
      </button>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        aria-label="Số lượng"
        disabled={disabled}
        value={text}
        onFocus={() => setEditing(true)}
        onChange={(event) => {
          const next = event.target.value;
          if (next === "" || /^\d+$/.test(next)) setText(next);
        }}
        onBlur={commitFromText}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
        className="w-8 bg-transparent text-center text-[12px] font-semibold tabular-nums outline-none disabled:opacity-40"
      />
      <button
        type="button"
        aria-label="Tăng"
        disabled={disabled}
        onClick={() => onCommit(value + 1)}
        className="flex h-7 w-6 items-center justify-center disabled:opacity-40"
      >
        <Plus size={12} />
      </button>
    </div>
  );
}
