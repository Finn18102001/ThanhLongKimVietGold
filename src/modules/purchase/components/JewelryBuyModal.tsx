"use client";

import { useMemo, useState } from "react";
import { formatDong } from "@/shared/lib/money";
import { Modal } from "@/shared/ui/Modal";
import {
  JEWELRY_BUY_CLASS_LABEL,
  jewelryBuyAgeSuggestions,
  jewelryBuyCanonicalAge,
  jewelryBuyUnitPriceDong,
  type JewelryBuyCardPrice,
  type JewelryBuyClass,
} from "../jewelry-buy-price";
import {
  isValidGoldAgeInput,
  sanitizeGoldAgeDigits,
} from "../market-gold-price";
import { lineStonePieceDong, type JewelryBuyLine } from "../types";
import { DongInput } from "@/shared/ui/DongInput";
import { parseDongInput, parseWeightInput, purchaseInputClass } from "./purchaseFormUtils";

type JewelryFormState = {
  productName: string;
  goldType: string;
  goldAge: string;
  weightChi: string;
  stoneWeightChi: string;
  stoneQuantity: string;
  stoneUnitPriceDong: string;
};

function presetForm(jewelryClass: JewelryBuyClass): JewelryFormState {
  return {
    productName: JEWELRY_BUY_CLASS_LABEL[jewelryClass],
    goldType: jewelryClass === "9999" ? "Vàng trang sức 999.9" : "Vàng trang sức 999",
    goldAge: jewelryBuyCanonicalAge(jewelryClass),
    weightChi: "",
    stoneWeightChi: "",
    stoneQuantity: "",
    stoneUnitPriceDong: "",
  };
}

export function JewelryBuyModal({
  jewelryClass,
  cardPrice,
  onClose,
  onAdd,
}: {
  jewelryClass: JewelryBuyClass;
  cardPrice?: JewelryBuyCardPrice;
  onClose: () => void;
  onAdd: (line: JewelryBuyLine) => void;
}) {
  const [form, setForm] = useState<JewelryFormState>(() => presetForm(jewelryClass));
  const [error, setError] = useState<string | null>(null);
  const cardBuyDong = cardPrice?.buyDong ?? 0;
  const weightChi = parseWeightInput(form.weightChi);
  const ageSuggestions = useMemo(() => jewelryBuyAgeSuggestions(jewelryClass), [jewelryClass]);
  const actualUnitDong = jewelryBuyUnitPriceDong(cardBuyDong, form.goldAge, jewelryClass);
  const actualGoldDong =
    actualUnitDong != null && weightChi > 0 ? Math.round(actualUnitDong * weightChi) : null;
  const previewStonePiece = lineStonePieceDong({
    stoneQuantity: Math.floor(parseDongInput(form.stoneQuantity)) || 0,
    stoneUnitPriceDong: parseDongInput(form.stoneUnitPriceDong),
  });

  function submit() {
    const name = form.productName.trim();
    const weight = parseWeightInput(form.weightChi);
    const stoneWeightChi = form.stoneWeightChi.trim() === "" ? 0 : parseWeightInput(form.stoneWeightChi);
    const stoneQuantity =
      form.stoneQuantity.trim() === "" ? 0 : Math.floor(parseDongInput(form.stoneQuantity));
    const stoneUnitPriceDong =
      form.stoneUnitPriceDong.trim() === "" ? 0 : parseDongInput(form.stoneUnitPriceDong);

    if (!name) {
      setError("Nhập tên sản phẩm.");
      return;
    }
    if (weight <= 0) {
      setError("Trọng lượng (chỉ) phải lớn hơn 0.");
      return;
    }
    if (!form.goldAge.trim() || !isValidGoldAgeInput(form.goldAge)) {
      setError("Tuổi vàng là số nguyên 1–4 chữ số.");
      return;
    }
    if (cardBuyDong <= 0) {
      setError("Card trang sức chưa có giá mua trên bảng giá.");
      return;
    }
    const unitPrice = jewelryBuyUnitPriceDong(cardBuyDong, form.goldAge, jewelryClass);
    if (unitPrice == null || unitPrice < 0) {
      setError("Không tính được giá mua từ tuổi vàng.");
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

    onAdd({
      kind: "jewelry",
      isMarketGold: false,
      localId: crypto.randomUUID(),
      productName: name,
      goldType: form.goldType,
      goldAge: form.goldAge.trim(),
      quantity: 1,
      weightChi: weight,
      unitPriceDong: unitPrice,
      referencePriceDongPerChi: cardBuyDong,
      priceRowId: cardPrice?.priceRowId ?? null,
      imageUrl: null,
      brandName: "Vàng trang sức",
      jewelryBuyClass: jewelryClass,
      stoneWeightChi,
      stoneQuantity,
      stoneUnitPriceDong,
    });
  }

  return (
    <Modal
      title={`Mua ${JEWELRY_BUY_CLASS_LABEL[jewelryClass]}`}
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
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-[12px] sm:col-span-2">
          <span className="text-[var(--tlkv-muted)]">Tên hàng</span>
          <input
            value={form.productName}
            onChange={(e) => setForm((p) => ({ ...p, productName: e.target.value }))}
            className={`${purchaseInputClass} mt-1`}
          />
        </label>
        <label className="block text-[12px]">
          <span className="text-[var(--tlkv-muted)]">Tuổi vàng</span>
          <input
            value={form.goldAge}
            onChange={(e) =>
              setForm((p) => ({ ...p, goldAge: sanitizeGoldAgeDigits(e.target.value) }))
            }
            inputMode="numeric"
            list="jewelry-buy-age-suggestions"
            className={`${purchaseInputClass} mt-1`}
          />
          <datalist id="jewelry-buy-age-suggestions">
            {ageSuggestions.map((value) => (
              <option key={value} value={value} />
            ))}
          </datalist>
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
        <div className="block text-[12px]">
          <span className="text-[var(--tlkv-muted)]">Giá vàng card (đ/chỉ)</span>
          <p className={`${purchaseInputClass} mt-1 flex items-center bg-[var(--tlkv-bg)] font-semibold tabular-nums`}>
            {cardBuyDong > 0 ? formatDong(cardBuyDong) : "Chưa có giá"}
          </p>
        </div>
        <div className="block text-[12px]">
          <span className="text-[var(--tlkv-muted)]">Giá mua thực tế (tự tính)</span>
          <p className={`${purchaseInputClass} mt-1 flex items-center bg-[var(--tlkv-bg)] font-semibold tabular-nums`}>
            {actualUnitDong != null ? formatDong(actualUnitDong) : "—"}
          </p>
        </div>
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
          />
        </label>
        <label className="block text-[12px]">
          <span className="text-[var(--tlkv-muted)]">Đơn giá đá (VND / viên)</span>
          <DongInput
            value={form.stoneUnitPriceDong}
            onValueChange={(digits) => setForm((p) => ({ ...p, stoneUnitPriceDong: digits }))}
            className={`${purchaseInputClass} mt-1`}
          />
        </label>
        <div className="block text-[12px]">
          <span className="text-[var(--tlkv-muted)]">Thành tiền đá (tự tính)</span>
          <p className={`${purchaseInputClass} mt-1 flex items-center bg-[var(--tlkv-bg)] tabular-nums`}>
            {formatDong(previewStonePiece)}
          </p>
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2 rounded-lg border border-[var(--tlkv-line)] px-3 py-2.5 text-[12px]">
        <div>
          <dt className="text-[var(--tlkv-muted)]">Giá mua thực tế</dt>
          <dd className="font-semibold tabular-nums">
            {actualUnitDong != null ? formatDong(actualUnitDong) : "—"}
          </dd>
        </div>
        <div>
          <dt className="text-[var(--tlkv-muted)]">Giá đá</dt>
          <dd className="font-semibold tabular-nums">{formatDong(previewStonePiece)}</dd>
        </div>
        <div>
          <dt className="text-[var(--tlkv-muted)]">Tổng tiền</dt>
          <dd className="font-semibold tabular-nums text-[var(--tlkv-red)]">
            {formatDong((actualGoldDong ?? 0) + previewStonePiece)}
          </dd>
        </div>
      </dl>
      {error ? <p className="mt-2 text-[12px] font-medium text-[var(--tlkv-red)]">{error}</p> : null}
    </Modal>
  );
}
