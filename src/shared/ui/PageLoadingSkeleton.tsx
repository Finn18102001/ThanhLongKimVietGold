/** Shared route loading skeleton — instant feedback while RSC/data loads. */

type PageLoadingSkeletonProps = {
  /** KPI-style cards above the main panel */
  cards?: number;
  /** Main panel min height */
  panelHeightClass?: string;
};

export function PageLoadingSkeleton({
  cards = 0,
  panelHeightClass = "h-[360px]",
}: PageLoadingSkeletonProps) {
  return (
    <div className="flex flex-col gap-4" role="status" aria-live="polite" aria-busy="true">
      <div className="h-7 w-48 animate-pulse rounded-md bg-[var(--tlkv-line)]/50" />
      <div className="h-3 w-72 max-w-full animate-pulse rounded-md bg-[var(--tlkv-line)]/35" />
      {cards > 0 ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          {Array.from({ length: cards }).map((_, i) => (
            <div
              key={i}
              className="h-[72px] animate-pulse rounded-[12px] border border-[var(--tlkv-line)]/40 bg-white"
            />
          ))}
        </div>
      ) : null}
      <div
        className={`${panelHeightClass} animate-pulse rounded-[12px] bg-white shadow-[var(--tlkv-shadow)]`}
      />
      <span className="sr-only">Đang tải dữ liệu...</span>
    </div>
  );
}
