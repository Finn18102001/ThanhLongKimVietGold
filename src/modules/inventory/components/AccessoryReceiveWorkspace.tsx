"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DongInput } from "@/shared/ui/DongInput";
import { formatDong } from "@/shared/lib/money";
import { isAccessoryClass } from "@/shared/lib/metal-class";
import { ROUTES } from "@/shared/navigation/routes";
import { receivePurchase } from "../actions";
import type {
  BrandCategoryLink,
  BrandOption,
  CategoryOption,
  ProductTypeOption,
  StockRow,
} from "../types";

const FIELD =
  "mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)]";

export function AccessoryReceiveWorkspace({
  rows,
  brands,
  categories,
  productTypes,
  brandCategories,
}: {
  rows: StockRow[];
  brands: BrandOption[];
  categories: CategoryOption[];
  productTypes: ProductTypeOption[];
  brandCategories: BrandCategoryLink[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [search, setSearch] = useState("");

  // New accessory product fields
  const [name, setName] = useState("");
  const [brandId, setBrandId] = useState(brands[0]?.id ?? "");
  const [categoryId, setCategoryId] = useState("");
  const [productTypeId, setProductTypeId] = useState("");
  const [skuPrefix, setSkuPrefix] = useState("TLKVPP");
  const [sellDigits, setSellDigits] = useState("");
  const [note, setNote] = useState("");

  // Existing accessory SKU
  const [selectedSkuId, setSelectedSkuId] = useState("");

  // Receive fields
  const [qtyText, setQtyText] = useState("1");
  const [costDigits, setCostDigits] = useState("");
  const [supplierName, setSupplierName] = useState("");
  const [payMode, setPayMode] = useState<"FULL" | "UNPAID">("FULL");
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "TRANSFER">("CASH");
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [feedback, setFeedback] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const accessoryRows = useMemo(
    () => rows.filter((r) => isAccessoryClass(r.metalClass)),
    [rows],
  );

  const filteredAccessories = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return accessoryRows;
    return accessoryRows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.sku.toLowerCase().includes(q) ||
        (r.brandName ?? "").toLowerCase().includes(q),
    );
  }, [accessoryRows, search]);

  const linkedCategories = useMemo(() => {
    if (!brandId) return [];
    const allowed = new Set(
      brandCategories.filter((l) => l.brandId === brandId).map((l) => l.categoryId),
    );
    return categories.filter((c) => allowed.has(c.id));
  }, [brandId, brandCategories, categories]);

  const qty = Math.max(0, Math.floor(Number(qtyText) || 0));
  const costDong = costDigits ? Number(costDigits) : 0;
  const sellDong = sellDigits ? Number(sellDigits) : 0;
  const totalDong = qty * costDong;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);

    if (qty <= 0) {
      setFeedback({ tone: "err", text: "Số lượng nhập phải lớn hơn 0." });
      return;
    }
    if (!Number.isInteger(costDong) || costDong < 0) {
      setFeedback({ tone: "err", text: "Giá nhập phải là số nguyên VND không âm." });
      return;
    }

    let itemPayload: Record<string, unknown>;
    if (mode === "new") {
      if (!name.trim()) {
        setFeedback({ tone: "err", text: "Tên sản phẩm là bắt buộc." });
        return;
      }
      if (!brandId) {
        setFeedback({ tone: "err", text: "Thương hiệu là bắt buộc." });
        return;
      }
      if (!Number.isInteger(sellDong) || sellDong <= 0) {
        setFeedback({ tone: "err", text: "Giá bán sản phẩm phụ phải là số nguyên VND > 0." });
        return;
      }
      itemPayload = {
        expected_qty: qty,
        received_qty: qty,
        cost_price_dong: costDong,
        order_product: {
          name: name.trim(),
          brand_id: brandId,
          category_id: categoryId || null,
          product_type_id: productTypeId || null,
          sku_prefix: skuPrefix.trim() || "TLKVPP",
          metal_class: "ACCESSORY",
          sell_price_dong: sellDong,
          price_note: note.trim(),
          visible: false,
        },
      };
    } else {
      if (!selectedSkuId) {
        setFeedback({ tone: "err", text: "Chọn sản phẩm phụ cần nhập kho." });
        return;
      }
      itemPayload = {
        sku_id: selectedSkuId,
        expected_qty: qty,
        received_qty: qty,
        cost_price_dong: costDong,
      };
    }

    const fd = new FormData();
    fd.set("idempotency_key", idempotencyKey);
    fd.set("supplier_name", supplierName.trim() || "Nguồn hàng");
    fd.set("reason", "Nhập sản phẩm phụ");
    fd.set("items", JSON.stringify([itemPayload]));
    fd.set("pay_mode", payMode);
    fd.set("payment_method", paymentMethod);
    fd.set("goods_status", "RECEIVED");
    fd.set("note", note.trim());

    startTransition(async () => {
      try {
        const res = await receivePurchase(fd);
        const createdCode = res.orderSkus?.[0] ? ` · Mã ${res.orderSkus[0]}` : "";
        setFeedback({
          tone: "ok",
          text: `Đã nhập kho thành công: ${res.receipt_no}${createdCode} (${qty} chiếc).`,
        });
        setIdempotencyKey(crypto.randomUUID());
        if (mode === "new") {
          setName("");
          setSellDigits("");
          setNote("");
        }
        setQtyText("1");
        setCostDigits("");
        router.refresh();
      } catch (err) {
        setFeedback({
          tone: "err",
          text: err instanceof Error ? err.message : "Không nhập được sản phẩm phụ.",
        });
      }
    });
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <form
        onSubmit={handleSubmit}
        className="flex flex-col gap-4 rounded-[14px] bg-white p-5 shadow-[var(--tlkv-shadow)] lg:col-span-5"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold">Nhập sản phẩm phụ</h2>
          <div className="flex gap-1 rounded-lg bg-[var(--tlkv-bg)] p-1 text-[12px]">
            <button
              type="button"
              onClick={() => setMode("new")}
              className={`rounded-md px-2.5 py-1 font-medium ${
                mode === "new" ? "bg-[var(--tlkv-red)] text-white" : "text-[var(--tlkv-text)]"
              }`}
            >
              Tạo mới &amp; nhập
            </button>
            <button
              type="button"
              onClick={() => setMode("existing")}
              className={`rounded-md px-2.5 py-1 font-medium ${
                mode === "existing" ? "bg-[var(--tlkv-red)] text-white" : "text-[var(--tlkv-text)]"
              }`}
            >
              Nhập thêm SP có sẵn
            </button>
          </div>
        </div>

        {feedback ? (
          <div
            className={`rounded-lg px-3 py-2 text-[13px] ${
              feedback.tone === "ok"
                ? "bg-emerald-50 text-emerald-800"
                : "bg-red-50 text-[var(--tlkv-red)]"
            }`}
          >
            {feedback.text}
          </div>
        ) : null}

        {mode === "new" ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="text-[13px] sm:col-span-2">
              Tên sản phẩm <span className="text-[var(--tlkv-red)]">*</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="VD: Túi giấy TLKV, Hộp nhẫn..."
                className={FIELD}
              />
            </label>
            <label className="text-[13px]">
              Thương hiệu <span className="text-[var(--tlkv-red)]">*</span>
              <select
                value={brandId}
                onChange={(e) => {
                  setBrandId(e.target.value);
                  setCategoryId("");
                }}
                className={FIELD}
              >
                <option value="">Chọn thương hiệu</option>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-[13px]">
              Danh mục
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                disabled={!brandId}
                className={FIELD}
              >
                <option value="">Không chọn</option>
                {linkedCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-[13px]">
              Loại sản phẩm
              <select
                value={productTypeId}
                onChange={(e) => setProductTypeId(e.target.value)}
                className={FIELD}
              >
                <option value="">Không chọn</option>
                {productTypes.map((pt) => (
                  <option key={pt.id} value={pt.id}>
                    {pt.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-[13px]">
              Mã đầu
              <input
                value={skuPrefix}
                onChange={(e) => setSkuPrefix(e.target.value.toUpperCase())}
                placeholder="TLKVPP"
                className={FIELD}
              />
            </label>
            <label className="text-[13px] sm:col-span-2">
              Giá bán (VND) <span className="text-[var(--tlkv-red)]">*</span>
              <DongInput
                value={sellDigits}
                onValueChange={setSellDigits}
                className={FIELD}
                placeholder="VD: 10.000"
              />
            </label>
          </div>
        ) : (
          <label className="text-[13px]">
            Sản phẩm phụ <span className="text-[var(--tlkv-red)]">*</span>
            <select
              value={selectedSkuId}
              onChange={(e) => setSelectedSkuId(e.target.value)}
              className={FIELD}
            >
              <option value="">Chọn sản phẩm phụ</option>
              {accessoryRows.map((r) => (
                <option key={r.skuId} value={r.skuId}>
                  {r.sku} — {r.name} (tồn {r.quantity})
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="text-[13px]">
            Số lượng nhập <span className="text-[var(--tlkv-red)]">*</span>
            <input
              type="number"
              min={1}
              step={1}
              value={qtyText}
              onChange={(e) => setQtyText(e.target.value)}
              className={FIELD}
            />
          </label>
          <label className="text-[13px]">
            Giá nhập / chiếc (VND)
            <DongInput
              value={costDigits}
              onValueChange={setCostDigits}
              className={FIELD}
              placeholder="0"
            />
          </label>
          <label className="text-[13px]">
            Nguồn hàng / NCC
            <input
              value={supplierName}
              onChange={(e) => setSupplierName(e.target.value)}
              placeholder="Nguồn hàng"
              className={FIELD}
            />
          </label>
          <label className="text-[13px]">
            Thanh toán
            <div className="mt-1 flex gap-1.5">
              <select
                value={payMode}
                onChange={(e) => setPayMode(e.target.value as "FULL" | "UNPAID")}
                className="h-10 flex-1 rounded-lg border border-[var(--tlkv-line)] bg-white px-2 text-[13px]"
              >
                <option value="FULL">Trả đủ</option>
                <option value="UNPAID">Ghi nợ</option>
              </select>
              {payMode === "FULL" ? (
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as "CASH" | "TRANSFER")}
                  className="h-10 w-24 rounded-lg border border-[var(--tlkv-line)] bg-white px-2 text-[13px]"
                >
                  <option value="CASH">TM</option>
                  <option value="TRANSFER">CK</option>
                </select>
              ) : null}
            </div>
          </label>
          <label className="text-[13px] sm:col-span-2">
            Ghi chú
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ghi chú phiếu / sản phẩm"
              className={FIELD}
            />
          </label>
        </div>

        <div className="flex items-center justify-between rounded-lg bg-[var(--tlkv-bg)] px-3 py-2 text-[13px]">
          <span className="text-[var(--tlkv-muted)]">Tổng tiền nhập</span>
          <span className="font-semibold">{formatDong(totalDong)}</span>
        </div>

        <button
          type="submit"
          disabled={pending}
          className="h-10 rounded-lg bg-[var(--tlkv-red)] text-[13px] font-semibold text-white disabled:opacity-50"
        >
          {pending ? "Đang nhập kho..." : "Xác nhận nhập sản phẩm phụ"}
        </button>
      </form>

      <div className="flex flex-col gap-3 rounded-[14px] bg-white p-5 shadow-[var(--tlkv-shadow)] lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold">
            Danh sách sản phẩm phụ ({filteredAccessories.length})
          </h2>
          <div className="flex items-center gap-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên, mã SKU..."
              className="h-9 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
            />
            <Link
              href={ROUTES.inventoryHistory}
              className="rounded-lg border border-[var(--tlkv-line)] px-3 py-1.5 text-[12px] font-medium hover:bg-[var(--tlkv-bg)]"
            >
              Lịch sử nhập kho
            </Link>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b border-[var(--tlkv-line)] text-[12px] text-[var(--tlkv-muted)]">
                <th className="py-2 pr-3 font-medium">Mã SKU</th>
                <th className="py-2 pr-3 font-medium">Tên sản phẩm</th>
                <th className="py-2 pr-3 text-right font-medium">Giá bán</th>
                <th className="py-2 pr-3 text-right font-medium">Giá nhập gần nhất</th>
                <th className="py-2 text-right font-medium">Tồn kho</th>
              </tr>
            </thead>
            <tbody>
              {filteredAccessories.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-[var(--tlkv-muted)]">
                    Chưa có sản phẩm phụ nào.
                  </td>
                </tr>
              ) : (
                filteredAccessories.map((row) => (
                  <tr
                    key={row.skuId}
                    className="border-b border-[var(--tlkv-line)]/60 hover:bg-[var(--tlkv-bg)]/50"
                  >
                    <td className="py-2.5 pr-3 font-mono text-[12px]">{row.sku}</td>
                    <td className="py-2.5 pr-3 font-medium">{row.name}</td>
                    <td className="py-2.5 pr-3 text-right">
                      {row.unitPriceDong != null ? formatDong(row.unitPriceDong) : "—"}
                    </td>
                    <td className="py-2.5 pr-3 text-right">
                      {row.lastCostDong != null ? formatDong(row.lastCostDong) : "—"}
                    </td>
                    <td className="py-2.5 text-right font-semibold">{row.quantity}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
