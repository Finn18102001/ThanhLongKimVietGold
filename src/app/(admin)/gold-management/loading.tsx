import { PageLoadingSkeleton } from "@/shared/ui/PageLoadingSkeleton";

export default function GoldManagementLoading() {
  return <PageLoadingSkeleton cards={4} panelHeightClass="h-[420px]" />;
}
