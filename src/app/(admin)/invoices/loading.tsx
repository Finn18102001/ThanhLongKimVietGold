import { PageLoadingSkeleton } from "@/shared/ui/PageLoadingSkeleton";

export default function InvoicesLoading() {
  return <PageLoadingSkeleton cards={0} panelHeightClass="h-[420px]" />;
}
