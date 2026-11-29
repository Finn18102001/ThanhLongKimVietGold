"use client";

import { useMemo, useState } from "react";
import { Info } from "@phosphor-icons/react";
import { formatDong } from "@/shared/lib/money";
import { Modal } from "@/shared/ui/Modal";
import {
  MARKET_GOLD_CLASS_LABEL,
  type MarketGoldClass,
  type MarketGoldClassPrice,
} from "@/modules/pos/types";
import {
  lineStonePieceDong,
  type MarketBuyLine,
  type MarketGoldRef,
} from "../types";
import {
  isValidGoldAgeInput,
  marketGoldActualDong,
  marketGoldAgeSuggestions,
  marketGoldCanonicalAge,
  marketGoldUnitPriceDong,
  sanitizeGoldAgeDigits,
} from "../market-gold-price";
import { DongInput } from "@/shared/ui/DongInput";
import { parseDongInput, parseWeightInput, purchaseInputClass } from "./purchaseFormUtils";

const PRESET_GOLD_TYPE: Record<MarketGoldClass, string> = {
  "9999": "Vàng 999.9",
  "999": "Vàng 99.9",
  "9": "Vàng tây",
  SILVER: "Bạc",
};

type MarketFormState = {
  productName: string;
  goldType: string;
  goldAge: string;
  weightChi: string;
  quantity: string;
  priceRowId: string;
  unitPriceDong: string;
  stoneWeightChi: string;
  stoneQuantity: string;
  stoneUnitPriceDong: string;
};

const EMPTY: MarketFormState = {
  productName: "Vàng thị trường",
  goldType: "Vàng 9999",
  goldAge: "",
  weightChi: "1",
  quantity: "1",
  priceRowId: "",
  unitPriceDong: "",
  stoneWeightChi: "",
  stoneQuantity: "",
  stoneUnitPriceDong: "",
};

function presetForm(marketClass: MarketGoldClass, price: MarketGoldClassPrice | undefined): MarketFormState {
  return {
    ...EMPTY,
    productName: MARKET_GOLD_CLASS_LABEL[marketClass],
    goldType: PRESET_GOLD_TYPE[marketClass],
    goldAge: marketClass === "SILVER" ? "" : marketGoldCanonicalAge(marketClass),
    priceRowId: price?.priceRowId ?? "",
    unitPriceDong: price && price.buyDong > 0 ? String(price.buyDong) : "",
  };
}

/** Form mua Vàng thị trường (3 card vàng). Bạc thị trường giữ form cũ riêng. */
export function MarketGoldModal({
  marketRefs,
  marketClass = null,
  marketPrice,
  onClose,
  onAdd,
}: {
  marketRefs: MarketGoldRef[];
  marketClass?: MarketGoldClass | null;
  marketPrice?: MarketGoldClassPrice;
  onClose: () => void;
  onAdd: (line: MarketBuyLine) => void;
}) {
  const isSilver = marketClass === "SILVER";
  const [form, setForm] = useState<MarketFormState>(() =>
    marketClass ? presetForm(marketClass, marketPrice) : EMPTY,
  );
  const [error, setError] = useState<string | null>(null);

  const cardBuyDong = marketPrice && marketPrice.buyDong > 0 ? marketPrice.buyDong : 0;
  const weightChi = parseWeightInput(form.weightChi);
  const previewQty = isSilver ? Math.floor(parseDongInput(form.quantity)) || 0 : 1;

  const ageSuggestions = useMemo(
    () => (isSilver ? ([] as string[]) : marketGoldAgeSuggestions(marketClass)),
    [isSilver, marketClass],
  );
  const ageDenomLabel = marketGoldCanonicalAge(marketClass);

  const actualGoldDong = useMemo(() => {
    if (isSilver) return null;
    return marketGoldActualDong(weightChi, cardBuyDong, form.goldAge, marketClass);
  }, [isSilver, weightChi, cardBuyDong, form.goldAge, marketClass]);

  const unitFromFormula = useMemo(() => {
    if (isSilver) return null;
    return marketGoldUnitPriceDong(weightChi, cardBuyDong, form.goldAge, marketClass);
  }, [isSilver, weightChi, cardBuyDong, form.goldAge, marketClass]);

  const previewGold = isSilver
    ? Math.round(parseDongInput(form.unitPriceDong) * weightChi * previewQty)
    : actualGoldDong ?? 0;

  const previewStonePiece = lineStonePieceDong({
    stoneQuantity: Math.floor(parseDongInput(form.stoneQuantity)) || 0,
    stoneUnitPriceDong: parseDongInput(form.stoneUnitPriceDong),
  });
  const previewStone = previewStonePiece * previewQty;

  function onPickHint(refId: string) {
    const ref = marketRefs.find((r) => r.id === refId);
    setForm((prev) => ({
      ...prev,
      priceRowId: refId,
      productName:
        prev.productName === "Vàng thị trường" || !prev.productName.trim()
          ? ref
            ? `${ref.product}${ref.purity ? ` (${ref.purity})` : ""}`
            : prev.productName
          : prev.productName,
      goldType: prev.goldType || "Vàng thị trường",
      unitPriceDong: ref && ref.buyDong > 0 ? String(ref.buyDong) : prev.unitPriceDong,
    }));
  }

  function submit() {
    const name = form.productName.trim();
    const weight = parseWeightInput(form.weightChi);
    const stoneWeightChi = form.stoneWeightChi.trim() === "" ? 0 : parseWeightInput(form.stoneWeightChi);
    const stoneQuantity =
      form.stoneQuantity.trim() === "" ? 0 : Math.floor(parseDongInput(form.stoneQuantity));
    const stoneUnitPriceDong =
      form.stoneUnitPriceDong.trim() === "" ? 0 : parseDongInput(form.stoneUnitPriceDong);

    if (!name) {
      setError("Nhập tên sản phẩm / mô tả vàng thị trường.");
      return;
    }
    if (weight <= 0) {
      setError("Trọng lượng (chỉ) phải lớn hơn 0.");
      return;
    }
    if (!Number.isFinite(stoneWeightChi) || stoneWeightChi < 0) {
      setError("Trọng lượng đá phải là số không âm.");
      return;
    }
    if (!Number.isInteger(stoneQuantity) || stoneQuantity < 0) {
      setError("Số lượng đá phải là số nguyên không âm.");
      return;
    }
    if (!Number.isInteger(stoneUnitPriceDong) || stoneUnitPriceDong < 0) {
      setError("Đơn giá đá phải là số nguyên VND không âm.");
      return;
    }
    if (stoneUnitPriceDong > 0 && stoneQuantity <= 0) {
      setError("Có đơn giá đá thì phải nhập số lượng đá.");
      return;
    }

    if (isSilver) {
      const quantity = Math.floor(parseDongInput(form.quantity)) || 0;
      const unitPrice = parseDongInput(form.unitPriceDong);
      if (quantity <= 0) {
        setError("Số lượng phải là số nguyên lớn hơn 0.");
        return;
      }
      if (form.unitPriceDong === "" || unitPrice < 0) {
        setError("Nhập giá mua / chỉ (số nguyên VND).");
        return;
      }
      const goldAge = form.goldAge.trim();
      if (goldAge && !isValidGoldAgeInput(goldAge)) {
        setError("Tuổi vàng là số nguyên 1–4 chữ số (VD 9999, 999, 9, 980). Không dùng dấu . hoặc ,");
        return;
      }
      onAdd({
        kind: "market",
        isMarketGold: true,
        localId: crypto.randomUUID(),
        productName: name,
        goldType: form.goldType.trim() || "Bạc",
        goldAge,
        quantity,
        weightChi: weight,
        unitPriceDong: unitPrice,
        referencePriceDongPerChi: 0,
        priceRowId: form.priceRowId || null,
        imageUrl: null,
        brandName: "Vàng thị trường",
        marketClass,
        stoneWeightChi,
        stoneQuantity,
        stoneUnitPriceDong,
      });
      return;
    }

    // Vàng thị trường (999.9 / 99.9 / 9): tuổi 9999/999/9; mẫu số = tuổi chuẩn card.
    if (!form.goldAge.trim()) {
      setError("Nhập tuổi vàng thực tế đo được.");
      return;
    }
    if (!isValidGoldAgeInput(form.goldAge)) {
      setError("Tuổi vàng là số nguyên 1–4 chữ số (VD 9999, 999, 9, 980). Không dùng dấu . hoặc ,");
      return;
    }
    if (cardBuyDong <= 0) {
      setError("Card chưa có giá mua. Cập nhật bảng giá trước khi mua.");
      return;
    }
    const unitPrice = marketGoldUnitPriceDong(weight, cardBuyDong, form.goldAge, marketClass);
    if (unitPrice == null || unitPrice < 0) {
      setError("Không tính được giá mua thực tế từ tuổi vàng / trọng lượng.");
      return;
    }

    onAdd({
      kind: "market",
      isMarketGold: true,
      localId: crypto.randomUUID(),
      productName: name,
      goldType: PRESET_GOLD_TYPE[marketClass ?? "999"] || "Vàng thị trường",
      goldAge: form.goldAge.trim(),
      quantity: 1,
      weightChi: weight,
      unitPriceDong: unitPrice,
      referencePriceDongPerChi: 0,
      priceRowId: marketPrice?.priceRowId ?? form.priceRowId ?? null,
      imageUrl: null,
      brandName: "Vàng thị trường",
      marketClass,
      stoneWeightChi,
      stoneQuantity,
      stoneUnitPriceDong,
    });
  }

  return (
    <Modal
      title={marketClass ? `Mua ${MARKET_GOLD_CLASS_LABEL[marketClass]}` : "Thêm vàng thị trường"}
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={submit}
            className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white"
          >
            Thêm vào phiếu
          </button>
        </>
      }
    >
      <div className="mb-3 flex items-start gap-2 rounded-lg border border-[var(--tlkv-slate)]/20 bg-[var(--tlkv-slate-soft)] px-3 py-2.5 text-[12px] text-[var(--tlkv-slate)]">
        <Info size={16} className="mt-0.5 shrink-0" />
        <p>
          {isSilver
            ? "Giá mua nhập thủ công - không áp dụng ±300.000đ/chỉ"
            : `Giá mua thực tế = TL × giá card × (tuổi / ${ageDenomLabel}). Chọn ${ageDenomLabel} → bằng giá card. Không áp dụng ±300.000đ/chỉ.`}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-[12px] sm:col-span-2">
          <span className="text-[var(--tlkv-muted)]">Tên hàng</span>
          <input
            value={form.productName}
            onChange={(e) => setForm((p) => ({ ...p, productName: e.target.value }))}
            className={`${purchaseInputClass} mt-1`}
            placeholder="VD: Vàng thị trường"
          />
        </label>

        {isSilver ? (
          <label className="block text-[12px]">
            <span className="text-[var(--tlkv-muted)]">Loại vàng</span>
            <input
              value={form.goldType}
              onChange={(e) => setForm((p) => ({ ...p, goldType: e.target.value }))}
              className={`${purchaseInputClass} mt-1`}
            />
          </label>
        ) : null}

        <label className={`block text-[12px] ${isSilver ? "" : ""}`}>
          <span className="text-[var(--tlkv-muted)]">Tuổi vàng</span>
          <input
            value={form.goldAge}
            onChange={(e) =>
              setForm((p) => ({
                ...p,
                goldAge: sanitizeGoldAgeDigits(e.target.value),
              }))
            }
            inputMode="numeric"
            list={isSilver ? undefined : "market-gold-age-suggestions"}
            className={`${purchaseInputClass} mt-1`}
            placeholder={isSilver ? "VD: 9999" : "VD: 9999, 999, 9, 980"}
          />
          {!isSilver ? (
            <datalist id="market-gold-age-suggestions">
              {ageSuggestions.map((value) => (
                <option key={value} value={value} />
              ))}
            </datalist>
          ) : null}
        </label>

        <label className="block text-[12px]">
          <span className="text-[var(--tlkv-muted)]">Trọng lượng vàng / chiếc (chỉ)</span>
          <input
            value={form.weightChi}
            onChange={(e) => setForm((p) => ({ ...p, weightChi: e.target.value }))}
            inputMode="decimal"
            className={`${purchaseInputClass} mt-1`}
          />
        </label>

        {isSilver ? (
          <>
            <label className="block text-[12px]">
              <span className="text-[var(--tlkv-muted)]">Số lượng</span>
              <input
                value={form.quantity}
                onChange={(e) =>
                  setForm((p) => ({ ...p, quantity: e.target.value.replace(/[^\d]/g, "") }))
                }
                inputMode="numeric"
                className={`${purchaseInputClass} mt-1`}
              />
            </label>
            <label className="block text-[12px] sm:col-span-2">
              <span className="text-[var(--tlkv-muted)]">Gợi ý bảng giá (tuỳ chọn)</span>
              <select
                value={form.priceRowId}
                onChange={(e) => onPickHint(e.target.value)}
                className={`${purchaseInputClass} mt-1`}
              >
                <option value="">Không dùng gợi ý</option>
                {marketRefs.map((ref) => (
                  <option key={ref.id} value={ref.id}>
                    {ref.product}
                    {ref.purity ? ` · ${ref.purity}` : ""} · mua {formatDong(ref.buyDong)}/chỉ
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-[12px] sm:col-span-2">
              <span className="text-[var(--tlkv-muted)]">Giá mua / chỉ (VND)</span>
              <DongInput
                value={form.unitPriceDong}
                onValueChange={(digits) => setForm((p) => ({ ...p, unitPriceDong: digits }))}
                className={`${purchaseInputClass} mt-1`}
                placeholder="Nhập thủ công"
              />
            </label>
          </>
        ) : (
          <>
            <div className="block text-[12px]">
              <span className="text-[var(--tlkv-muted)]">Giá vàng card (đ/chỉ)</span>
              <p
                className={`${purchaseInputClass} mt-1 flex items-center bg-[var(--tlkv-bg)] tabular-nums`}
              >
                {cardBuyDong > 0 ? formatDong(cardBuyDong) : "Chưa có giá"}
              </p>
            </div>
            <div className="block text-[12px] sm:col-span-2">
              <span className="text-[var(--tlkv-muted)]">Giá mua thực tế (tự tính)</span>
              <p
                className={`${purchaseInputClass} mt-1 flex items-center bg-[var(--tlkv-bg)] font-semibold tabular-nums`}
                aria-live="polite"
              >
                {actualGoldDong != null ? formatDong(actualGoldDong) : "—"}
              </p>
              <p className="mt-1 text-[11px] text-[var(--tlkv-muted)]">
                = TL × giá card × (tuổi / {ageDenomLabel})
                {unitFromFormula != null ? ` · ~${formatDong(unitFromFormula)}/chỉ` : ""}
              </p>
            </div>
          </>
        )}

        <label className="block text-[12px]">
          <span className="text-[var(--tlkv-muted)]">Trọng lượng đá (chỉ)</span>
          <input
            value={form.stoneWeightChi}
            onChange={(e) =>
              setForm((p) => ({
                ...p,
                stoneWeightChi: e.target.value.replace(",", ".").replace(/[^\d.]/g, ""),
              }))
            }
            inputMode="decimal"
            className={`${purchaseInputClass} mt-1`}
            placeholder="Không có đá để trống"
          />
        </label>
        <label className="block text-[12px]">
          <span className="text-[var(--tlkv-muted)]">Số lượng đá (viên)</span>
          <input
            value={form.stoneQuantity}
            onChange={(e) =>
              setForm((p) => ({ ...p, stoneQuantity: e.target.value.replace(/[^\d]/g, "") }))
            }
            inputMode="numeric"
            className={`${purchaseInputClass} mt-1`}
            placeholder="Không có đá để trống"
          />
        </label>
        <label className="block text-[12px]">
          <span className="text-[var(--tlkv-muted)]">Đơn giá đá (VND / viên)</span>
          <DongInput
            value={form.stoneUnitPriceDong}
            onValueChange={(digits) => setForm((p) => ({ ...p, stoneUnitPriceDong: digits }))}
            className={`${purchaseInputClass} mt-1`}
            placeholder="Nhập thủ công"
          />
        </label>
        <div className="block text-[12px]">
          <span className="text-[var(--tlkv-muted)]">Thành tiền đá (tự tính)</span>
          <p
            className={`${purchaseInputClass} mt-1 flex items-center bg-[var(--tlkv-bg)] tabular-nums`}
            aria-live="polite"
          >
            {formatDong(previewStonePiece)}
          </p>
        </div>
        {isSilver && previewQty > 1 && previewStonePiece > 0 ? (
          <p className="text-[11px] text-[var(--tlkv-muted)] sm:col-span-2">
            Thông tin đá tính cho 1 chiếc. Tiền đá cả dòng = thành tiền đá × {previewQty} chiếc.
          </p>
        ) : null}
      </div>

      <dl className="mt-3 grid grid-cols-3 gap-2 rounded-lg border border-[var(--tlkv-line)] px-3 py-2.5 text-[12px]">
        <div>
          <dt className="text-[var(--tlkv-muted)]">{isSilver ? "Giá vàng" : "Giá mua thực tế"}</dt>
          <dd className="font-semibold tabular-nums">{formatDong(previewGold)}</dd>
        </div>
        <div>
          <dt className="text-[var(--tlkv-muted)]">Giá đá</dt>
          <dd className="font-semibold tabular-nums">{formatDong(previewStone)}</dd>
        </div>
        <div>
          <dt className="text-[var(--tlkv-muted)]">Tổng tiền</dt>
          <dd className="font-semibold tabular-nums text-[var(--tlkv-red)]">
            {formatDong(previewGold + previewStone)}
          </dd>
        </div>
      </dl>

      {error ? <p className="mt-2 text-[12px] font-medium text-[var(--tlkv-red)]">{error}</p> : null}
    </Modal>
  );
}
