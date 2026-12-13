import { listBrands } from "./actions";
import { ReceiveWorkspace } from "./components/ReceiveWorkspace";
import {
  listBrandCategoryLinks,
  listCategories,
  listPriceRows,
  listProductTypes,
  listStock,
} from "./query";

export async function ReceivePage() {
  const [rows, brands, categories, priceRows, importPriceRows, productTypes, brandCategories] =
    await Promise.all([
      listStock(),
      listBrands(),
      listCategories(),
      listPriceRows(),
      listPriceRows({ includeHidden: true }),
      listProductTypes(),
      listBrandCategoryLinks(),
    ]);
  const activeBrands = brands.filter((brand) => brand.isActive);
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-[18px] font-semibold">Kho hàng</h1>
        <p className="text-[12px] text-[var(--tlkv-muted)]">Kho hàng › Nhập hàng</p>
      </div>
      <ReceiveWorkspace
        rows={rows}
        brands={activeBrands}
        categories={categories}
        priceRows={priceRows}
        importPriceRows={importPriceRows}
        productTypes={productTypes}
        brandCategories={brandCategories}
      />
    </div>
  );
}
