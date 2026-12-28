"use client";

import { Cube, Package, Scales, Warning, Wallet } from "@phosphor-icons/react";

// START - Cursor - inventory-kpi-gold-silver - 22/12/2026
export type MetalBreakdown = {
  gold: string;
  silver: string;
};

export function InventoryKpis({
  skuCount,
  totalQty,
  qtyBreakdown,
  totalWeight,
  weightBreakdown,
  valueLabel,
  lowStock,
  lowStockHint,
  showInventoryValue = true,
}: {
  skuCount: string;
  totalQty: string;
  qtyBreakdown?: MetalBreakdown;
  totalWeight: string;
  weightBreakdown?: MetalBreakdown;
  valueLabel: string;
  lowStock: string;
  lowStockHint: string;
  /** Ẩn thẻ Giá trị tồn (vd. Quản lý cơ sở). */
  showInventoryValue?: boolean;
}) {
  const kpiCols = showInventoryValue ? "xl:grid-cols-5" : "xl:grid-cols-4";
  return (
    <section className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${kpiCols}`}>
      <Kpi icon={Cube} label="Tổng mã hàng" value={skuCount} tone="bg-[var(--tlkv-red-soft)] text-[var(--tlkv-red)]" />
      <Kpi
        icon={Package}
        label="Tổng số lượng"
        value={totalQty}
        breakdown={qtyBreakdown}
        tone="bg-[var(--tlkv-green-soft)] text-[var(--tlkv-green)]"
      />
      <Kpi
        icon={Scales}
        label="Tổng trọng lượng"
        value={totalWeight}
        breakdown={weightBreakdown}
        tone="bg-[var(--tlkv-blue-soft)] text-[var(--tlkv-blue)]"
      />
      {showInventoryValue ? (
        <Kpi
          icon={Wallet}
          label="Giá trị tồn (bảng giá hiện tại)"
          value={valueLabel}
          tone="bg-[var(--tlkv-slate-soft)] text-[var(--tlkv-slate)]"
        />
      ) : null}
      <Kpi icon={Warning} label={lowStockHint} value={lowStock} tone="bg-[var(--tlkv-amber-soft)] text-[var(--tlkv-amber)]" />
    </section>
  );
}

function Kpi({
  icon: Icon,
  label,
  value,
  breakdown,
  tone,
}: {
  icon: typeof Package;
  label: string;
  value: string;
  breakdown?: MetalBreakdown;
  tone: string;
}) {
  return (
    <article className="flex flex-col justify-between rounded-[12px] border border-[var(--tlkv-line)]/60 bg-white p-4 shadow-[var(--tlkv-shadow)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12px] leading-snug text-[var(--tlkv-muted)]">{label}</p>
          <p className="mt-2 truncate text-[18px] leading-none font-bold tracking-tight tabular-nums">{value}</p>
        </div>
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${tone}`}>
          <Icon size={16} />
        </span>
      </div>
      {breakdown ? (
        <div className="mt-2.5 flex flex-col gap-1 border-t border-[var(--tlkv-line)]/60 pt-2 text-[12px] leading-tight">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-[var(--tlkv-amber)]">Vàng:</span>
            <span className="truncate font-semibold tabular-nums text-[var(--tlkv-ink)]">{breakdown.gold}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-[var(--tlkv-slate)]">Bạc:</span>
            <span className="truncate font-semibold tabular-nums text-[var(--tlkv-ink)]">{breakdown.silver}</span>
          </div>
        </div>
      ) : null}
    </article>
  );
}
// END - Cursor - inventory-kpi-gold-silver - 22/12/2026
