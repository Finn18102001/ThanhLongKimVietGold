"use client";

import Image from "next/image";
import { resolveCatalogCardTone } from "@/shared/lib/catalog-card-tone";
import { formatDong } from "@/shared/lib/money";
import {
  formatWeightChiOrPiece,
  weightMeasureLabel,
} from "@/shared/lib/weight-display";
import type { PurchaseCatalogItem } from "../types";

/** Used in buy lines / modals — not in catalog list cards. */
export function PurchaseProductThumb({
  name,
  imageUrl,
}: {
  name: string;
  imageUrl: string | null | undefined;
}) {
  if (!imageUrl) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#f8f1e7] text-[11px] font-semibold text-[var(--tlkv-muted)]">
        {name.slice(0, 1)}
      </div>
    );
  }
  return (
    <span className="relative block h-full w-full">
      <Image src={imageUrl} alt={name} fill unoptimized sizes="200px" className="object-cover" />
    </span>
  );
}

export function PurchaseCatalogCard({
  item,
  onPick,
}: {
  item: PurchaseCatalogItem;
  onPick: (item: PurchaseCatalogItem) => void;
}) {
  const boardBuyPerChi = item.suggestedBuyDongPerChi;
  const pieceBuy = item.suggestedBuyDongPerPiece;
  const hasBoardBuy = boardBuyPerChi > 0;
  const hasPieceBuy = pieceBuy > 0;
  const disabled = !hasBoardBuy && !hasPieceBuy;
  const msp = (item.msp ?? "").trim();
  // START - Cursor - silver-only-piece-display - 16/12/2026
  const hl = item.goldAgeHint;
  const silverOpts = { metalClass: item.metalClass, measuredWeightChi: item.measuredWeightChi }; // Cursor - silver-chi-by-weight - 18/12/2026
  const measureLabel = weightMeasureLabel(item.weightChi, hl, silverOpts);
  const weightLabel = formatWeightChiOrPiece(item.weightChi, hl, silverOpts);
  // END - Cursor - silver-only-piece-display - 16/12/2026
  const priceLabel = hasBoardBuy
    ? `${formatDong(boardBuyPerChi)}/chỉ`
    : hasPieceBuy
      ? formatDong(pieceBuy)
      : "Chưa có giá mua";
  const tone = resolveCatalogCardTone({
    metalClass: item.metalClass,
    category: item.category,
    browseGroup: item.browseGroup,
  });

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onPick(item)}
      className={`rounded-[12px] border p-3 text-left transition-transform disabled:opacity-50 enabled:hover:-translate-y-0.5 ${tone.cardClass}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-mono text-[11px] font-semibold tracking-wide text-[var(--tlkv-muted)]">
            SKU: {item.sku}
          </p>
          {msp ? (
            <p className="mt-0.5 font-mono text-[11px] font-semibold tracking-wide text-[var(--tlkv-muted)]">
              MSP: {msp}
            </p>
          ) : null}
        </div>
        <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${tone.badgeClass}`}>
          {tone.badgeLabel}
        </span>
      </div>
      <p className="mt-1.5 line-clamp-2 min-h-[40px] text-[13.5px] font-semibold text-[var(--tlkv-text)]">
        {item.name}
      </p>
      <p className="mt-1 text-[12px] text-[var(--tlkv-muted)]">
        {item.brandName || "Không thương hiệu"}
      </p>
      <p className="mt-1 text-[12px] text-[var(--tlkv-muted)]">
        {measureLabel}: {weightLabel}
      </p>
      <p className="mt-2 text-[14px] font-bold text-[var(--tlkv-red)]">{priceLabel}</p>
    </button>
  );
}
