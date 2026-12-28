"use client";

import { useEffect, useMemo, useState } from "react";
import { parseOptionalGoldAgeInput } from "@/shared/lib/gold-age";
import { extractDongDigits, formatDong } from "@/shared/lib/money";
import { DongInput } from "@/shared/ui/DongInput";
import { Modal } from "@/shared/ui/Modal";
import { ResultAlert, type ResultAlertModel } from "@/shared/ui/ResultAlert";
import {
  PRODUCT_CLASS_OPTIONS,
  isAccessoryClass,
  isProductClass,
} from "@/shared/lib/metal-class";
import type {
  ProductAdminRow,
  ProductBrandCategoryLink,
  ProductFormInput,
  ProductPriceRowOption,
  ProductTaxonomyOption,
} from "./types";

const FIELD =
  "mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)] disabled:bg-[var(--tlkv-bg)]";
const FIELD_ERROR =
  "mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-red)] px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)] disabled:bg-[var(--tlkv-bg)]";

type Mode = "create" | "edit" | "view";
type FieldKey =
  | "name"
  | "metalClass"
  | "brandId"
  | "categoryId"
  | "weightChi"
  | "goldAge"
  | "priceRowId"
  | "priceText"
  | "laborFeeDong"
  | "sellPricingMultiplier";
type FieldErrors = Partial<Record<FieldKey, string>>;

function fieldClass(hasError: boolean): string {
  return hasError ? FIELD_ERROR : FIELD;
}

function normalizeBrandKey(value: string): string {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/\s+/g, " ")
    .trim();
}

function brandsMatch(a: string, b: string): boolean {
  const left = normalizeBrandKey(a);
  const right = normalizeBrandKey(b);
  if (!left || !right) return false;
  return left === right || left.includes(right) || right.includes(left);
}

function purityToGoldAge(purity: string | null | undefined): string {
  if (!purity) return "";
  const normalized = String(purity).trim().replace(",", ".");
  const n = Number(normalized.replace(/[^\d.]/g, ""));
  if (!Number.isFinite(n) || n <= 0 || n > 1000) return "";
  return String(Math.round(n * 1000) / 1000);
}

function parseWeightInput(raw: string): number | null {
  const trimmed = raw.trim().replace(",", ".");
  if (!trimmed) return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 100000) / 100000;
}

function parseGoldAgeInput(raw: string): number | null {
  const parsed = parseOptionalGoldAgeInput(raw);
  if (!parsed.ok) return null;
  return parsed.value;
}

function goldAgeFieldError(raw: string): string | null {
  const parsed = parseOptionalGoldAgeInput(raw);
  if (parsed.ok) return null;
  return parsed.error;
}

export function ProductFormModal({
  title,
  mode,
  initial,
  brands,
  categories,
  brandCategories,
  productTypes,
  priceRows,
  pending = false,
  onClose,
  onSave,
}: {
  title: string;
  mode: Mode;
  initial?: ProductAdminRow | null;
  brands: ProductTaxonomyOption[];
  categories: ProductTaxonomyOption[];
  brandCategories: ProductBrandCategoryLink[];
  productTypes: ProductTaxonomyOption[];
  priceRows: ProductPriceRowOption[];
  pending?: boolean;
  onClose: () => void;
  onSave?: (input: ProductFormInput) => Promise<void> | void;
}) {
  const readOnly = mode === "view" || initial?.kind === "ORPHAN_SKU";
  const [alert, setAlert] = useState<ResultAlertModel | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [name, setName] = useState(initial?.name ?? "");
  const [metalClass, setMetalClass] = useState(initial?.metalClass ?? "");
  const isAccessory = isAccessoryClass(metalClass);
  const [brandId, setBrandId] = useState(initial?.brandId ?? "");
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? "");
  const [productTypeId, setProductTypeId] = useState(initial?.productTypeId ?? "");
  const [priceRowId, setPriceRowId] = useState(initial?.priceRowId ?? "");
  const [priceText, setPriceText] = useState(() => {
    const fromText = extractDongDigits(String(initial?.priceText ?? ""));
    if (fromText) return fromText;
    if (initial?.priceNumeric != null && Number.isFinite(initial.priceNumeric) && initial.priceNumeric > 0) {
      return String(Math.round(initial.priceNumeric));
    }
    return "";
  });
  const [weightChi, setWeightChi] = useState(initial?.weightChi != null ? String(initial.weightChi) : "");
  // Không tự thêm tuổi: hiển thị đúng giá trị đã lưu (609/0.625/41.2…). Map in chỉ ở giấy đảm bảo/tem.
  const [goldAge, setGoldAge] = useState(
    initial?.goldAge != null && Number.isFinite(initial.goldAge) ? String(initial.goldAge) : "",
  );
  const [imageUrl, setImageUrl] = useState(initial?.imageUrl ?? "");
  const [isFeatured, setIsFeatured] = useState(initial?.isFeatured ?? false);
  const [isBestSeller, setIsBestSeller] = useState(initial?.isBestSeller ?? false);
  const [isHot, setIsHot] = useState(initial?.isHot ?? false);
  const [isActive, setIsActive] = useState(initial?.productActive ?? true);
  // START - Cursor - P9-product-pricing - 04/12/2026
  const [laborFeeText, setLaborFeeText] = useState(() => {
    if (initial?.laborFeeDong != null && Number.isFinite(initial.laborFeeDong)) {
      return String(Math.max(0, Math.round(initial.laborFeeDong)));
    }
    return "0";
  });
  const [hesoText, setHesoText] = useState(() =>
    initial?.sellPricingMultiplier != null && Number.isFinite(initial.sellPricingMultiplier)
      ? String(initial.sellPricingMultiplier)
      : "",
  );
  const hesoMode = initial?.sellPricingMode === "HESO";
  const hasLinkedSku = Boolean(initial?.skuId);
  // END - Cursor - P9-product-pricing - 04/12/2026
  const [invoiceShowGoldCertificate, setInvoiceShowGoldCertificate] = useState(
    initial?.invoiceShowGoldCertificate === true,
  );
  const priceLinked = Boolean(priceRowId);

  const selectedBrand = useMemo(
    () => brands.find((brand) => brand.id === brandId) ?? null,
    [brandId, brands],
  );

  const linkedCategories = useMemo(() => {
    if (!brandId) return [];
    const allowed = new Set(
      brandCategories.filter((link) => link.brandId === brandId).map((link) => link.categoryId),
    );
    return categories.filter((category) => allowed.has(category.id));
  }, [brandCategories, brandId, categories]);

  const visiblePriceRows = useMemo(() => {
    const byVisibility = priceRows.filter((row) => row.isVisibleOnWebsite || row.id === priceRowId);
    if (!selectedBrand) return byVisibility;
    const matched = byVisibility.filter((row) => brandsMatch(row.brandLabel, selectedBrand.name));
    if (priceRowId && !matched.some((row) => row.id === priceRowId)) {
      const kept = byVisibility.find((row) => row.id === priceRowId);
      return kept ? [...matched, kept] : matched;
    }
    return matched;
  }, [priceRowId, priceRows, selectedBrand]);

  const selectedPriceRow = useMemo(
    () => visiblePriceRows.find((row) => row.id === priceRowId) ?? null,
    [priceRowId, visiblePriceRows],
  );

  function clearError(key: FieldKey) {
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  // Fill Giá bán from linked board row when empty / after re-select (never leave blank if sell exists).
  useEffect(() => {
    if (!priceRowId || !selectedPriceRow) return;
    if (selectedPriceRow.sellDong == null) return;
    const fromLink = String(Math.round(selectedPriceRow.sellDong));
    setPriceText((prev) => (extractDongDigits(prev) === fromLink ? prev : fromLink));
    setErrors((prev) => {
      if (!prev.priceText) return prev;
      const next = { ...prev };
      delete next.priceText;
      return next;
    });
  }, [priceRowId, selectedPriceRow]);

  function changeBrand(nextBrandId: string) {
    setBrandId(nextBrandId);
    clearError("brandId");
    clearError("categoryId");
    const stillLinked = brandCategories.some(
      (link) => link.brandId === nextBrandId && link.categoryId === categoryId,
    );
    if (!stillLinked) setCategoryId("");

    const brand = brands.find((item) => item.id === nextBrandId);
    if (priceRowId && brand) {
      const row = priceRows.find((item) => item.id === priceRowId);
      if (row && !brandsMatch(row.brandLabel, brand.name)) {
        setPriceRowId("");
        setPriceText("");
        clearError("priceRowId");
        clearError("priceText");
      }
    }
  }

  function applyPriceRow(nextId: string) {
    setPriceRowId(nextId);
    clearError("priceRowId");
    if (!nextId) {
      // Bỏ link → cho nhập tay Giá bán; giữ giá đang hiển thị nếu có.
      clearError("priceText");
      return;
    }
    const row = priceRows.find((item) => item.id === nextId);
    if (!row) return;
    if (row.sellDong != null) {
      setPriceText(String(Math.round(row.sellDong)));
      clearError("priceText");
    } else {
      setPriceText("");
      setErrors((prev) => ({
        ...prev,
        priceText: "Dòng bảng giá này chưa có giá bán. Chọn dòng khác có giá bán, hoặc bỏ link để nhập tay.",
      }));
    }
    // Chỉ gợi ý từ board khi ô Tuổi vàng đang trống — không ghi đè số user đã nhập; không tự ép 610/420.
    if (!goldAge.trim()) {
      const fromPurity = purityToGoldAge(row.purity);
      if (fromPurity) {
        setGoldAge(fromPurity);
        clearError("goldAge");
      }
    }
  }

  function validateFields(): FieldErrors {
    const next: FieldErrors = {};
    if (!name.trim()) next.name = "Bắt buộc nhập tên sản phẩm.";
    if (!isProductClass(metalClass.trim().toUpperCase())) {
      next.metalClass = "Bắt buộc chọn Loại sản phẩm.";
    }
    if (!brandId.trim()) next.brandId = "Bắt buộc chọn thương hiệu.";

    if (categoryId) {
      const linked = brandCategories.some(
        (link) => link.brandId === brandId && link.categoryId === categoryId,
      );
      if (!linked) {
        next.categoryId =
          "Danh mục này không thuộc thương hiệu đã chọn. Chọn lại danh mục trong danh sách của thương hiệu đó.";
      }
    }

    if (!isAccessory) {
      if (mode === "create" && !weightChi.trim()) {
        next.weightChi = "Bắt buộc nhập định lượng (chỉ) khi tạo sản phẩm.";
      } else if (weightChi.trim() && parseWeightInput(weightChi) == null) {
        next.weightChi = "Định lượng phải là số lớn hơn 0.";
      }

      const goldAgeErr = goldAgeFieldError(goldAge);
      if (goldAgeErr) {
        next.goldAge = goldAgeErr;
      }

      if (priceRowId) {
        if (!selectedPriceRow) {
          next.priceRowId = "Dòng bảng giá không hợp lệ với thương hiệu hiện tại.";
        } else if (selectedBrand && !brandsMatch(selectedPriceRow.brandLabel, selectedBrand.name)) {
          next.priceRowId = "Dòng bảng giá phải cùng thương hiệu với sản phẩm.";
        } else if (selectedPriceRow.sellDong == null && !priceText.trim()) {
          next.priceText = "Dòng bảng giá chưa có giá bán để liên kết.";
        } else if (!priceText.trim()) {
          next.priceText = "Đã chọn dòng giá nhưng chưa có giá bán.";
        }
      } else if (priceText.trim()) {
        if (!extractDongDigits(priceText)) {
          next.priceText = "Giá bán nhập tay phải là số tiền VND.";
        }
      }

      // START - Cursor - P9-product-pricing - 04/12/2026
      if (hasLinkedSku || mode === "create") {
        const laborDigits = extractDongDigits(laborFeeText);
        if (laborFeeText.trim() && !laborDigits) {
          next.laborFeeDong = "Công bán phải là số tiền VND.";
        } else if (laborDigits) {
          const n = Number(laborDigits);
          if (!Number.isInteger(n) || n < 0) next.laborFeeDong = "Công bán phải là số nguyên VND ≥ 0.";
        }
      }
      if (hesoMode) {
        const hesoRaw = hesoText.trim().replace(",", ".");
        if (!hesoRaw) {
          next.sellPricingMultiplier = "Hệ số bắt buộc khi SKU đang chế độ HESO.";
        } else {
          const n = Number(hesoRaw);
          if (!Number.isFinite(n) || n <= 0) next.sellPricingMultiplier = "Hệ số phải lớn hơn 0.";
        }
      }
    } else if (priceText.trim() && !extractDongDigits(priceText)) {
      next.priceText = "Giá bán phải là số tiền VND.";
    }
    // END - Cursor - P9-product-pricing - 04/12/2026

    return next;
  }

  async function submit() {
    if (!onSave) return;
    const nextErrors = validateFields();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setAlert({
        tone: "error",
        title: mode === "create" ? "Thiếu thông tin bắt buộc" : "Không lưu được",
        reason: "Kiểm tra các ô báo đỏ bên dưới form.",
      });
      return;
    }
    try {
      // START - Cursor - P9-product-pricing - 04/12/2026
      const laborDigits = extractDongDigits(laborFeeText);
      const laborFeeDong =
        hasLinkedSku || mode === "create"
          ? Math.max(0, Math.round(Number(laborDigits || "0")))
          : null;
      const sellPricingMultiplier = hesoMode
        ? Number(hesoText.trim().replace(",", "."))
        : null;
      // END - Cursor - P9-product-pricing - 04/12/2026
      await onSave({
        name: name.trim(),
        brandId: brandId.trim(),
        categoryId: categoryId || null,
        productTypeId: productTypeId || null,
        metalClass: metalClass.trim().toUpperCase(),
        priceRowId: isAccessory ? null : priceRowId || null,
        priceText: extractDongDigits(priceText) || priceText.trim(),
        weightChi: isAccessory
          ? null
          : weightChi.trim()
            ? Number(weightChi.replace(",", "."))
            : null,
        goldAge: isAccessory ? null : parseGoldAgeInput(goldAge),
        imageUrl: imageUrl.trim(),
        isFeatured: isAccessory ? false : isFeatured,
        isBestSeller: isAccessory ? false : isBestSeller,
        isHot: isAccessory ? false : isHot,
        isActive: isAccessory ? false : isActive,
        laborFeeDong: isAccessory ? null : laborFeeDong,
        invoiceShowGoldCertificate: isAccessory ? invoiceShowGoldCertificate : false,
        sellPricingMultiplier: isAccessory ? null : sellPricingMultiplier,
      });
    } catch (err) {
      setAlert({
        tone: "error",
        title: mode === "create" ? "Tạo sản phẩm thất bại" : "Lưu sản phẩm thất bại",
        reason: err instanceof Error ? err.message : "Không lưu được sản phẩm.",
      });
    }
  }

  return (
    <>
      <Modal
        title={title}
        wide="xl"
        onClose={onClose}
        footer={
          <>
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium hover:bg-[var(--tlkv-bg)]"
            >
              {readOnly ? "Đóng" : "Hủy"}
            </button>
            {!readOnly ? (
              <button
                type="button"
                disabled={pending}
                onClick={() => void submit()}
                className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white disabled:opacity-40"
              >
                {pending ? "Đang lưu..." : mode === "create" ? "Tạo sản phẩm" : "Lưu thay đổi"}
              </button>
            ) : null}
          </>
        }
      >
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
          <div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <label className="text-[13px] md:col-span-2">
                Tên sản phẩm <span className="text-[var(--tlkv-red)]">*</span>
                <input
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    clearError("name");
                  }}
                  disabled={readOnly}
                  className={fieldClass(Boolean(errors.name))}
                  aria-invalid={Boolean(errors.name)}
                />
                {errors.name ? <p className="mt-1 text-[12px] text-[var(--tlkv-red)]">{errors.name}</p> : null}
              </label>
              <label className="text-[13px]">
                Thương hiệu <span className="text-[var(--tlkv-red)]">*</span>
                <select
                  value={brandId}
                  onChange={(event) => changeBrand(event.target.value)}
                  disabled={readOnly}
                  className={fieldClass(Boolean(errors.brandId))}
                  aria-invalid={Boolean(errors.brandId)}
                >
                  <option value="">Chọn thương hiệu</option>
                  {brands.map((brand) => (
                    <option key={brand.id} value={brand.id}>
                      {brand.name}
                      {brand.isActive ? "" : " (ngừng dùng)"}
                    </option>
                  ))}
                </select>
                {errors.brandId ? (
                  <p className="mt-1 text-[12px] text-[var(--tlkv-red)]">{errors.brandId}</p>
                ) : (
                  <p className="mt-1 text-[11px] text-[var(--tlkv-muted)]">
                    Chọn trước. Danh mục và dòng bảng giá sẽ lọc theo thương hiệu này.
                  </p>
                )}
              </label>
              <label className="text-[13px]">
                Loại vàng/bạc / Sản phẩm phụ
                <select
                  value={metalClass}
                  onChange={(event) => {
                    const nextVal = event.target.value;
                    setMetalClass(nextVal);
                    clearError("metalClass");
                    if (isAccessoryClass(nextVal)) {
                      setPriceRowId("");
                      setWeightChi("");
                      setGoldAge("");
                      setLaborFeeText("");
                      setHesoText("");
                      setIsActive(false);
                    } else {
                      setInvoiceShowGoldCertificate(false);
                    }
                  }}
                  disabled={readOnly}
                  className={fieldClass(Boolean(errors.metalClass))}
                  aria-invalid={Boolean(errors.metalClass)}
                >
                  <option value="">Chọn loại</option>
                  {PRODUCT_CLASS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {errors.metalClass ? (
                  <p className="mt-1 text-[12px] text-[var(--tlkv-red)]">{errors.metalClass}</p>
                ) : (
                  <p className="mt-1 text-[11px] text-[var(--tlkv-muted)]">Bắt buộc. Độc lập với danh mục / bảng giá.</p>
                )}
              </label>
              <label className="text-[13px]">
                Danh mục
                <select
                  value={categoryId}
                  onChange={(event) => {
                    setCategoryId(event.target.value);
                    clearError("categoryId");
                  }}
                  disabled={readOnly || !brandId}
                  className={fieldClass(Boolean(errors.categoryId))}
                  aria-invalid={Boolean(errors.categoryId)}
                >
                  <option value="">{brandId ? "Không chọn" : "Chọn thương hiệu trước"}</option>
                  {linkedCategories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                      {category.isActive ? "" : " (ngừng dùng)"}
                    </option>
                  ))}
                </select>
                {errors.categoryId ? (
                  <p className="mt-1 text-[12px] text-[var(--tlkv-red)]">{errors.categoryId}</p>
                ) : brandId && linkedCategories.length === 0 ? (
                  <p className="mt-1 text-[12px] text-amber-700">
                    Thương hiệu này chưa có danh mục liên kết. Vào tab Danh mục để gắn, hoặc để trống.
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] text-[var(--tlkv-muted)]">
                    Chỉ hiện danh mục đã gắn với thương hiệu đã chọn.
                  </p>
                )}
              </label>
              <label className="text-[13px]">
                Loại sản phẩm
                <select
                  value={productTypeId}
                  onChange={(event) => setProductTypeId(event.target.value)}
                  disabled={readOnly}
                  className={FIELD}
                >
                  <option value="">Chưa phân loại</option>
                  {productTypes.map((type) => (
                    <option key={type.id} value={type.id}>
                      {type.name}
                      {type.isActive ? "" : " (ngừng dùng)"}
                    </option>
                  ))}
                </select>
              </label>
              {isAccessory ? (
                <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-[var(--tlkv-line)] px-3 py-2.5 text-[13px]">
                  <input
                    type="checkbox"
                    checked={invoiceShowGoldCertificate}
                    onChange={(event) => setInvoiceShowGoldCertificate(event.target.checked)}
                    disabled={readOnly}
                    className="mt-0.5 size-4 accent-[var(--tlkv-red)]"
                  />
                  <span className="font-medium">Hiện trên Giấy đảm bảo vàng</span>
                </label>
              ) : null}
              {!isAccessory ? (
                <label className="text-[13px]">
                  Dòng bảng giá
                  <select
                    value={priceRowId}
                    onChange={(event) => applyPriceRow(event.target.value)}
                    disabled={readOnly || !brandId}
                    className={fieldClass(Boolean(errors.priceRowId))}
                    aria-invalid={Boolean(errors.priceRowId)}
                  >
                    <option value="">{brandId ? "Không chọn" : "Chọn thương hiệu trước"}</option>
                    {visiblePriceRows.map((row) => (
                      <option key={row.id} value={row.id}>
                        {row.label}
                        {row.isVisibleOnWebsite ? "" : " (đang ẩn)"}
                      </option>
                    ))}
                  </select>
                  {errors.priceRowId ? (
                    <p className="mt-1 text-[12px] text-[var(--tlkv-red)]">{errors.priceRowId}</p>
                  ) : brandId && visiblePriceRows.length === 0 ? (
                    <p className="mt-1 text-[12px] text-amber-700">
                      Không có dòng bảng giá cùng thương hiệu. Kiểm tra bảng giá vàng hoặc chọn thương hiệu
                      khác.
                    </p>
                  ) : (
                    <p className="mt-1 text-[11px] text-[var(--tlkv-muted)]">
                      Chỉ hiện dòng bảng giá cùng thương hiệu. Sau khi chọn, hệ thống dùng giá bán và giá mua
                      theo dòng này khi bán hàng và nhập kho.
                    </p>
                  )}
                </label>
              ) : null}
              <label className="text-[13px]">
                Giá bán
                <DongInput
                  value={priceText}
                  onValueChange={(digits) => {
                    if (priceLinked || readOnly) return;
                    setPriceText(digits);
                    clearError("priceText");
                  }}
                  disabled={readOnly || priceLinked}
                  readOnly={priceLinked}
                  className={fieldClass(Boolean(errors.priceText))}
                  aria-invalid={Boolean(errors.priceText)}
                  aria-label="Giá bán"
                  placeholder={
                    priceLinked
                      ? "Tự điền từ giá bán dòng bảng giá"
                      : "Nhập giá bán (VND) — vàng/bạc không link"
                  }
                />
                {errors.priceText ? (
                  <p className="mt-1 text-[12px] text-[var(--tlkv-red)]">{errors.priceText}</p>
                ) : selectedPriceRow ? (
                  <p className="mt-1 text-[11px] text-[var(--tlkv-muted)]">
                    Đã link bảng giá — không sửa tay; chỉ đổi bằng chọn lại dòng giá. Bán{" "}
                    {selectedPriceRow.sellDong != null ? formatDong(selectedPriceRow.sellDong) : "—"}
                    {" / chỉ"}
                    {selectedPriceRow.buyDong != null
                      ? ` · mua ${formatDong(selectedPriceRow.buyDong)} / chỉ`
                      : ""}
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] text-[var(--tlkv-muted)]">
                    Không dùng liên kết: nhập/sửa giá bán (hiển thị dạng 1.000.000). Có thể chọn dòng bảng
                    giá để chuyển sang chế độ link.
                  </p>
                )}
              </label>
              {!isAccessory ? (
                <>
                  {/* START - Cursor - P9-product-pricing - 04/12/2026 */}
                  <label className="text-[13px]">
                    Công bán
                    <DongInput
                      value={laborFeeText}
                      onValueChange={(digits) => {
                        if (readOnly || (!hasLinkedSku && mode !== "create")) return;
                        setLaborFeeText(digits);
                        clearError("laborFeeDong");
                      }}
                      disabled={readOnly || (!hasLinkedSku && mode !== "create")}
                      className={fieldClass(Boolean(errors.laborFeeDong))}
                      aria-invalid={Boolean(errors.laborFeeDong)}
                      aria-label="Công bán"
                      placeholder="0"
                    />
                    {errors.laborFeeDong ? (
                      <p className="mt-1 text-[12px] text-[var(--tlkv-red)]">{errors.laborFeeDong}</p>
                    ) : (
                      <p className="mt-1 text-[11px] text-[var(--tlkv-muted)]">
                        Lưu vào mã hàng (`labor_fee_dong`), prefill tiền công trên hóa đơn bán.
                        {!hasLinkedSku && mode === "edit"
                          ? " Chưa có mã hàng gắn — lưu công bán sau khi có SKU."
                          : null}
                      </p>
                    )}
                  </label>
                  <label className="text-[13px]">
                    Công mua
                    <input
                      value={
                        initial?.buyLaborDong != null && Number.isFinite(initial.buyLaborDong)
                          ? formatDong(initial.buyLaborDong)
                          : "—"
                      }
                      disabled
                      readOnly
                      className={FIELD}
                      aria-label="Công mua (chỉ đọc)"
                    />
                  </label>
                  <label className="text-[13px]">
                    Giá nguyên liệu
                    <input
                      value={
                        selectedPriceRow?.buyDong != null
                          ? `${formatDong(selectedPriceRow.buyDong)} / chỉ`
                          : "—"
                      }
                      disabled
                      readOnly
                      className={FIELD}
                      aria-label="Giá nguyên liệu (chỉ đọc)"
                    />
                    <p className="mt-1 text-[11px] text-[var(--tlkv-muted)]">
                      Chỉ đọc. Gợi ý từ giá mua dòng bảng giá đã link (không sửa tại đây).
                    </p>
                  </label>
                  {hesoMode ? (
                    <label className="text-[13px]">
                      Hệ số
                      <input
                        type="number"
                        min={0}
                        step="0.0001"
                        value={hesoText}
                        onChange={(event) => {
                          if (readOnly) return;
                          setHesoText(event.target.value);
                          clearError("sellPricingMultiplier");
                        }}
                        disabled={readOnly}
                        className={fieldClass(Boolean(errors.sellPricingMultiplier))}
                        aria-invalid={Boolean(errors.sellPricingMultiplier)}
                        placeholder="VD: 1.3"
                      />
                      {errors.sellPricingMultiplier ? (
                        <p className="mt-1 text-[12px] text-[var(--tlkv-red)]">
                          {errors.sellPricingMultiplier}
                        </p>
                      ) : (
                        <p className="mt-1 text-[11px] text-[var(--tlkv-muted)]">
                          SKU đang mode HESO
                          {initial?.sellPricingHl != null
                            ? ` · HL ${initial.sellPricingHl}`
                            : ""}
                          . Đổi hệ số tại đây; không đổi chế độ LINK/HESO.
                        </p>
                      )}
                    </label>
                  ) : null}
                  {/* END - Cursor - P9-product-pricing - 04/12/2026 */}
                  <label className="text-[13px]">
                    Định lượng (chỉ) {mode === "create" ? <span className="text-[var(--tlkv-red)]">*</span> : null}
                    <input
                      value={weightChi}
                      onChange={(event) => {
                        setWeightChi(event.target.value);
                        clearError("weightChi");
                      }}
                      disabled={readOnly}
                      inputMode="decimal"
                      className={fieldClass(Boolean(errors.weightChi))}
                      aria-invalid={Boolean(errors.weightChi)}
                    />
                    {errors.weightChi ? (
                      <p className="mt-1 text-[12px] text-[var(--tlkv-red)]">{errors.weightChi}</p>
                    ) : null}
                  </label>
                  <label className="text-[13px]">
                    Tuổi vàng
                    <input
                      value={goldAge}
                      onChange={(event) => {
                        setGoldAge(event.target.value);
                        clearError("goldAge");
                      }}
                      disabled={readOnly}
                      inputMode="decimal"
                      className={fieldClass(Boolean(errors.goldAge))}
                      aria-invalid={Boolean(errors.goldAge)}
                      placeholder="VD: 999.9"
                    />
                    {errors.goldAge ? (
                      <p className="mt-1 text-[12px] text-[var(--tlkv-red)]">{errors.goldAge}</p>
                    ) : selectedPriceRow?.purity ? (
                      <p className="mt-1 text-[11px] text-[var(--tlkv-muted)]">
                        Gợi ý từ dòng giá: {selectedPriceRow.purity}
                      </p>
                    ) : null}
                  </label>
                </>
              ) : null}
              <label className="text-[13px] md:col-span-2">
                URL ảnh
                <input
                  value={imageUrl}
                  onChange={(event) => setImageUrl(event.target.value)}
                  disabled={readOnly}
                  className={FIELD}
                />
              </label>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="rounded-lg bg-[var(--tlkv-bg)] px-4 py-3 text-[12px] text-[var(--tlkv-muted)]">
                <p className="font-semibold text-[var(--tlkv-text)]">Thông tin hệ thống</p>
                <p className="mt-1">Mã sản phẩm: {initial?.productId ?? "Tự sinh khi lưu"}</p>
                <p>Đường dẫn web: {initial?.slug || "Tự tạo từ tên"}</p>
                <p>Mã hàng: {initial?.sku ?? "Hệ thống tự đồng bộ"}</p>
                <p>
                  Loại bản ghi:{" "}
                  {initial?.kind === "ORPHAN_SKU" ? "Mã hàng chưa gắn sản phẩm" : "Sản phẩm danh mục"}
                </p>
              </div>
              <div className="rounded-lg bg-[var(--tlkv-bg)] px-4 py-3 text-[12px] text-[var(--tlkv-muted)]">
                <p className="font-semibold text-[var(--tlkv-text)]">Trạng thái</p>
                <label className="mt-2 flex items-center gap-2 text-[13px] text-[var(--tlkv-text)]">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(event) => setIsActive(event.target.checked)}
                    disabled={readOnly}
                  />
                  Sản phẩm đang hoạt động
                </label>
                <label className="mt-2 flex items-center gap-2 text-[13px] text-[var(--tlkv-text)]">
                  <input
                    type="checkbox"
                    checked={isFeatured}
                    onChange={(event) => setIsFeatured(event.target.checked)}
                    disabled={readOnly}
                  />
                  Nổi bật
                </label>
                <label className="mt-2 flex items-center gap-2 text-[13px] text-[var(--tlkv-text)]">
                  <input
                    type="checkbox"
                    checked={isBestSeller}
                    onChange={(event) => setIsBestSeller(event.target.checked)}
                    disabled={readOnly}
                  />
                  Bán chạy
                </label>
                <label className="mt-2 flex items-center gap-2 text-[13px] text-[var(--tlkv-text)]">
                  <input
                    type="checkbox"
                    checked={isHot}
                    onChange={(event) => setIsHot(event.target.checked)}
                    disabled={readOnly}
                  />
                  Hot
                </label>
              </div>
            </div>

            {initial?.kind === "ORPHAN_SKU" ? (
              <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-[12px] text-amber-800">
                Mã hàng này không còn gắn với sản phẩm danh mục. Màn hình này chỉ cho xem và ẩn/hiện trên POS,
                không cho sửa trực tiếp thông tin sản phẩm.
              </p>
            ) : null}
          </div>

          <aside className="rounded-lg border border-[var(--tlkv-line)] bg-[var(--tlkv-bg)] px-4 py-4 text-[12px] leading-relaxed text-[var(--tlkv-muted)] lg:sticky lg:top-0">
            <p className="text-[13px] font-semibold text-[var(--tlkv-text)]">Hướng dẫn tạo sản phẩm</p>
            <ol className="mt-3 list-decimal space-y-2 pl-4">
              <li>
                Chọn <span className="font-medium text-[var(--tlkv-text)]">Thương hiệu</span> trước (bắt buộc).
              </li>
              <li>
                Chọn <span className="font-medium text-[var(--tlkv-text)]">Danh mục</span> chỉ trong danh sách đã
                lọc. Mỗi thương hiệu chỉ dùng được các danh mục đã gắn sẵn (ví dụ TLKV → Trang Sức, Nhẫn Trơn,
                VÀNG 24K…). Chọn sai cặp sẽ bị chặn.
              </li>
              <li>
                Có link <span className="font-medium text-[var(--tlkv-text)]">Dòng bảng giá</span>: ô{" "}
                <span className="font-medium text-[var(--tlkv-text)]">Giá bán</span> chỉ đọc, tự fill từ giá bán
                dòng giá (và tính lại khi chọn link mới). Đổi giá bằng cách chọn lại dòng bảng giá.
              </li>
              <li>
                Không link: ô <span className="font-medium text-[var(--tlkv-text)]">Giá bán</span> nhập tay
                (vàng/bạc manual), có thể cập nhật; không để trống nếu đã có giá từ nhập kho / lần lưu trước.
              </li>
              <li>
                Có mã hàng: sửa <span className="font-medium text-[var(--tlkv-text)]">Công bán</span>
                {hesoMode ? (
                  <>
                    {" "}
                    và <span className="font-medium text-[var(--tlkv-text)]">Hệ số</span> (khi mode HESO)
                  </>
                ) : null}
                . <span className="font-medium text-[var(--tlkv-text)]">Công mua</span> /{" "}
                <span className="font-medium text-[var(--tlkv-text)]">Giá nguyên liệu</span> chỉ đọc.
              </li>
              <li>
                Nhập <span className="font-medium text-[var(--tlkv-text)]">Định lượng (chỉ)</span> đúng 1 chiếc để
                sinh mã hàng. <span className="font-medium text-[var(--tlkv-text)]">Tuổi vàng</span> nhập như
                file/user; giấy đảm bảo/tem map hiển thị 610/417.
              </li>
            </ol>
            <div className="mt-4 rounded-lg border border-[var(--tlkv-line)] bg-white px-3 py-3">
              <p className="font-semibold text-[var(--tlkv-text)]">Cách chọn hợp lệ</p>
              <ul className="mt-2 space-y-1.5">
                <li>1) Thương hiệu → 2) Danh mục (đã gắn) → 3) Dòng bảng giá (cùng thương hiệu)</li>
                <li>
                  <span className="text-[var(--tlkv-red)]">*</span> Tên · Thương hiệu
                  {mode === "create" ? " · Định lượng" : ""}
                </li>
                <li>Danh mục trống danh sách = chưa liên kết ở tab Danh mục</li>
              </ul>
              <p className="mt-3 text-[11px]">
                Thiếu / sai cặp: viền đỏ + chữ đỏ dưới ô. Không lưu khi còn lỗi.
              </p>
            </div>
            {selectedPriceRow ? (
              <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-3 text-emerald-900">
                <p className="font-semibold">Đã liên kết dòng bảng giá</p>
                <p className="mt-1">{selectedPriceRow.label}</p>
                <p className="mt-2">
                  Giá bán:{" "}
                  {selectedPriceRow.sellDong != null ? formatDong(selectedPriceRow.sellDong) : "—"} / chỉ
                </p>
                <p>
                  Giá mua:{" "}
                  {selectedPriceRow.buyDong != null ? formatDong(selectedPriceRow.buyDong) : "—"} / chỉ
                </p>
              </div>
            ) : (
              <p className="mt-4 text-[11px]">
                Chưa chọn dòng bảng giá: vẫn tạo được sản phẩm, nhưng bán hàng và nhập kho sẽ không tự lấy giá
                bán / giá mua theo bảng giá hiện hành.
              </p>
            )}
          </aside>
        </div>
      </Modal>

      {alert ? (
        <ResultAlert alert={alert} onClose={() => setAlert(null)}>
          <button
            type="button"
            onClick={() => setAlert(null)}
            className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white"
          >
            Đóng
          </button>
        </ResultAlert>
      ) : null}
    </>
  );
}
