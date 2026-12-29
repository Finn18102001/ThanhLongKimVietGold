/**
 * Skip-melt eligibility — must match `public.pos_buy_skip_melt` (migration 20260914020000).
 *
 * BE: rejects when any `pos_buy_items.is_market_gold` is true.
 * FE: offer «Không, bỏ qua bước nấu» only when the cart has no market-gold lines.
 *
 * `pos_skus.allow_direct_buy` is legacy metadata; not used for this gate.
 */

export type SkipMeltLineInput = { isMarketGold: boolean };

export function buyLinesMayOfferSkipMelt(lines: SkipMeltLineInput[]): boolean {
  return lines.length > 0 && lines.every((line) => !line.isMarketGold);
}

/** Call before `pos_buy_skip_melt` — same rule as the popup gate. */
export function assertBuyMaySkipMelt(lines: SkipMeltLineInput[]): string | null {
  if (lines.length === 0) return "Chưa có hàng.";
  const hasMarket = lines.some((line) => line.isMarketGold);
  if (hasMarket) {
    return "Vàng/bạc thị trường bắt buộc đi flow nấu — không bỏ qua được.";
  }
  return null;
}