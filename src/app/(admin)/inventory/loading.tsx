import { PageLoadingSkeleton } from "@/shared/ui/PageLoadingSkeleton";

/** Shown while switching Kho hàng sub-tabs (layout + subnav stay mounted). */
export default function InventoryLoading() {
  return <PageLoadingSkeleton cards={5} panelHeightClass="h-[420px]" />;
}
