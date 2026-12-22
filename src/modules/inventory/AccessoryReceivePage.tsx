import { listBrands } from "./actions";
import { AccessoryReceiveWorkspace } from "./components/AccessoryReceiveWorkspace";
import {
  listBrandCategoryLinks,
  listCategories,
  listProductTypes,
  listStock,
} from "./query";

export async function AccessoryReceivePage() {
  const [rows, brands, categories, productTypes, brandCategories] = await Promise.all([
    listStock(),
    listBrands(),
    listCategories(),
    listProductTypes(),
    listBrandCategoryLinks(),
  ]);
  const activeBrands = brands.filter((brand) => brand.isActive);
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-[18px] font-semibold">Kho hàng</h1>
        <p className="text-[12px] text-[var(--tlkv-muted)]">Kho hàng › Nhập sản phẩm phụ</p>
      </div>
      <AccessoryReceiveWorkspace
        rows={rows}
        brands={activeBrands}
        categories={categories}
        productTypes={productTypes}
        brandCategories={brandCategories}
      />
    </div>
  );
}
