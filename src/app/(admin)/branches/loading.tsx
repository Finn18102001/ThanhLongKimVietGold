import { PageLoadingSkeleton } from "@/shared/ui/PageLoadingSkeleton"; // ECO0692_ANHNT - P22 - 25/12/2026

// START - ECO0692_ANHNT - P22 - 25/12/2026
export default function Loading() {
  return <PageLoadingSkeleton cards={0} panelHeightClass="h-[420px]" />;
}
// END - ECO0692_ANHNT - P22 - 25/12/2026
