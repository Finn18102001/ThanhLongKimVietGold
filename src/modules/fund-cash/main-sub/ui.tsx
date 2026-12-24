"use client";

// START - Cursor - P23 - 25/12/2026
import type { ReactNode } from "react";
import { CaretLeft, CaretRight } from "@phosphor-icons/react";

export function Pager({
  total,
  limit,
  offset,
  disabled,
  onChange,
}: {
  total: number;
  limit: number;
  offset: number;
  disabled?: boolean;
  onChange: (nextOffset: number) => void;
}) {
  if (total <= limit) return null;
  const page = Math.floor(offset / limit) + 1;
  const pages = Math.max(1, Math.ceil(total / limit));
  return (
    <div className="flex items-center justify-end gap-2 pt-3 text-[12.5px] text-[var(--tlkv-muted)]">
      <span className="tabular-nums">
        Trang {page}/{pages} ({total} dòng)
      </span>
      <button
        type="button"
        aria-label="Trang trước"
        disabled={disabled || page <= 1}
        onClick={() => onChange(Math.max(0, offset - limit))}
        className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--tlkv-line)] hover:bg-[var(--tlkv-bg)] disabled:opacity-40"
      >
        <CaretLeft size={14} />
      </button>
      <button
        type="button"
        aria-label="Trang sau"
        disabled={disabled || page >= pages}
        onClick={() => onChange(offset + limit)}
        className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--tlkv-line)] hover:bg-[var(--tlkv-bg)] disabled:opacity-40"
      >
        <CaretRight size={14} />
      </button>
    </div>
  );
}

export function TabBar<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: { id: T; label: string; badge?: number }[];
  active: T;
  onChange: (id: T) => void;
}) {
  return (
    <div role="tablist" className="flex flex-wrap gap-2">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          type="button"
          aria-selected={active === t.id}
          onClick={() => onChange(t.id)}
          className={`flex h-9 items-center gap-2 rounded-lg px-3.5 text-[13px] font-semibold transition-colors ${
            active === t.id
              ? "bg-[var(--tlkv-red)] text-white"
              : "border border-[var(--tlkv-line)] bg-white hover:bg-[var(--tlkv-bg)]"
          }`}
        >
          {t.label}
          {t.badge && t.badge > 0 ? (
            <span
              className={`flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] tabular-nums ${
                active === t.id ? "bg-white text-[var(--tlkv-red)]" : "bg-[var(--tlkv-red)] text-white"
              }`}
            >
              {t.badge}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

export function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)] ${className}`}>{children}</section>
  );
}

export function ErrorLine({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-lg bg-[var(--tlkv-red-soft)] px-3 py-2 text-[13px] text-[var(--tlkv-red)]">
      {message}
    </p>
  );
}

export function NoticeLine({ message }: { message: string | null }) {
  if (!message) return null;
  return <p className="rounded-lg bg-[var(--tlkv-bg)] px-3 py-2 text-[13px]">{message}</p>;
}

export function TableSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-2 py-2">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-9 animate-pulse rounded-md bg-[var(--tlkv-bg)]" />
      ))}
    </div>
  );
}

export const inputClass =
  "h-10 rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)]";
// END - Cursor - P23 - 25/12/2026
