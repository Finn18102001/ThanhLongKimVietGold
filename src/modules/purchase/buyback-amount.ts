/** Tiền mua lại = tổng hóa đơn gốc × tỷ lệ. Làm tròn một lần ở kết quả cuối. */
export function buybackAmountDong(baseDong: number, percent: number): number {
  if (!Number.isFinite(baseDong) || !Number.isFinite(percent)) return 0;
  if (baseDong <= 0 || percent <= 0) return 0;
  return Math.round((baseDong * percent) / 100);
}

export type BuybackEligibleLine = {
  kind: string;
  isMarketGold: boolean;
  metalClass?: string | null;
  pickedMetalClass?: string | null;
  jewelryBuyClass?: string | null;
};

export function lineIsGoldJewelry(line: BuybackEligibleLine): boolean {
  if (line.isMarketGold) return false;
  if (line.kind === "jewelry" || line.jewelryBuyClass) return true;
  const metal = (line.metalClass || line.pickedMetalClass || "").trim().toUpperCase();
  return metal === "GOLD_JEWELRY";
}

/** Mua lại bắt đầu từ hóa đơn, không phụ thuộc giỏ đang có sẵn. */
export function cartMayOfferBuyback(_lines: BuybackEligibleLine[]): boolean {
  return true;
}

/** Chia tiền trả khách đã khóa lên các dòng. Phần dư dồn vào dòng cuối để tổng khớp đúng số trả. */
export function allocateBuybackLineDong(lineTotals: number[], payDong: number): number[] {
  if (lineTotals.length === 0) return [];
  if (!Number.isFinite(payDong) || payDong < 0) return lineTotals.map(() => 0);
  const weights = lineTotals.map((value) => (Number.isFinite(value) && value > 0 ? value : 0));
  const weightSum = weights.reduce((sum, value) => sum + value, 0);
  const out = weights.map((weight) => {
    if (weightSum <= 0) return Math.floor(payDong / lineTotals.length);
    return Math.floor((payDong * weight) / weightSum);
  });
  const allocated = out.reduce((sum, value) => sum + value, 0);
  out[out.length - 1] += payDong - allocated;
  return out;
}
