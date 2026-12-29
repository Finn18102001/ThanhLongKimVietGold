"use client";

import { useState } from "react";
import { DraftReceivePanel } from "./DraftReceivePanel";
import { ReceiveForm } from "./ReceiveForm";
import { ExcelImportPanel } from "../excel-import/ExcelImportPanel";
import type {
  BrandCategoryLink,
  BrandOption,
  CategoryOption,
  PriceRowOption,
  ProductTypeOption,
  StockRow,
} from "../types";

type TabId = "draft" | "receive" | "excel";

export function ReceiveWorkspace({
  rows,
  brands,
  categories,
  priceRows,
  importPriceRows,
  productTypes,
  brandCategories,
  branchId,
}: {
  rows: StockRow[];
  brands: BrandOption[];
  categories: CategoryOption[];
  priceRows: PriceRowOption[];
  importPriceRows?: PriceRowOption[];
  productTypes: ProductTypeOption[];
  brandCategories: BrandCategoryLink[];
  branchId: string;
}) {
  const [tab, setTab] = useState<TabId>("receive");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            { id: "draft" as const, label: "Nhập từ tem draft" },
            { id: "receive" as const, label: "Nhập hàng" },
            { id: "excel" as const, label: "Nhập Excel" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`h-10 rounded-lg px-3 text-[13px] font-semibold ${
              tab === t.id
                ? "bg-[var(--tlkv-red)] text-white"
                : "border border-[var(--tlkv-line)] bg-white"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "draft" ? (
        <DraftReceivePanel
          brands={brands}
          categories={categories}
          priceRows={priceRows}
          productTypes={productTypes}
          brandCategories={brandCategories}
        />
      ) : null}
      {tab === "receive" ? (
        <ReceiveForm
          rows={rows}
          brands={brands}
          categories={categories}
          priceRows={priceRows}
          productTypes={productTypes}
          brandCategories={brandCategories}
        />
      ) : null}
      {tab === "excel" ? (
        <ExcelImportPanel
          key={branchId}
          brands={brands}
          categories={categories}
          priceRows={importPriceRows ?? priceRows}
          productTypes={productTypes}
          brandCategories={brandCategories}
        />
      ) : null}
    </div>
  );
}
