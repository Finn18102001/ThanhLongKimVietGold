/**
 * PostgREST/Supabase silently caps a single select at 1000 rows.
 * POS catalog must page with stable order until a short page; never publish partial.
 */

// START - ECO0692_ANHNT - POS-P0-catalog-page - 08/12/2026
export const POS_CATALOG_PAGE_SIZE = 1000;
/** Hard cap per PO: parallel page fetch concurrency 2–3. */
export const POS_CATALOG_PAGE_CONCURRENCY = 3;
export const POS_CATALOG_PAGE_MAX_RETRIES = 2;

export type PageFetchResponse<T> = {
  data: T[] | null;
  error: { message: string } | null;
};

export type PageFetchFn<T> = (from: number, to: number) => Promise<PageFetchResponse<T>>;

export type FetchAllPagesOptions<T> = {
  getId: (row: T) => string;
  pageSize?: number;
  concurrency?: number;
  maxRetries?: number;
};

export type FetchAllPagesResult<T> = {
  rows: T[];
  /** Number of page slots that returned successfully (including a final short/empty page). */
  pageCount: number;
  /** Total HTTP/RPC attempts including retries. */
  requestCount: number;
};

function clampConcurrency(value: number | undefined): number {
  const n = value ?? POS_CATALOG_PAGE_CONCURRENCY;
  if (!Number.isFinite(n)) return POS_CATALOG_PAGE_CONCURRENCY;
  return Math.min(3, Math.max(1, Math.trunc(n)));
}

async function fetchPageWithRetry<T>(
  fetchPage: PageFetchFn<T>,
  from: number,
  to: number,
  maxRetries: number,
  onAttempt: () => void,
): Promise<PageFetchResponse<T>> {
  let lastError = "Không tải được trang danh mục.";
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    onAttempt();
    try {
      const result = await fetchPage(from, to);
      if (!result.error) return result;
      lastError = result.error.message || lastError;
    } catch (err) {
      lastError = err instanceof Error ? err.message : lastError;
    }
  }
  return { data: null, error: { message: lastError } };
}

/**
 * Load every row for a filtered pos_skus (or equivalent) query via `.range`.
 * - Stable page windows: [i*pageSize, (i+1)*pageSize - 1]
 * - Parallel batches with concurrency ≤ 3
 * - Fail-fast after retries: throws; caller must not publish a partial catalog
 * - Duplicate ids: first wins (earlier page / earlier row)
 */
export async function fetchAllPagesParallel<T>(
  fetchPage: PageFetchFn<T>,
  options: FetchAllPagesOptions<T>,
): Promise<FetchAllPagesResult<T>> {
  const pageSize = options.pageSize ?? POS_CATALOG_PAGE_SIZE;
  const concurrency = clampConcurrency(options.concurrency);
  const maxRetries = options.maxRetries ?? POS_CATALOG_PAGE_MAX_RETRIES;
  if (!Number.isFinite(pageSize) || pageSize <= 0) {
    throw new Error("pageSize phải > 0.");
  }

  const byId = new Map<string, T>();
  let pageIndex = 0;
  let pageCount = 0;
  let requestCount = 0;
  let reachedEnd = false;

  while (!reachedEnd) {
    const indices = Array.from({ length: concurrency }, (_, i) => pageIndex + i);
    const batch = await Promise.all(
      indices.map(async (idx) => {
        const from = idx * pageSize;
        const to = from + pageSize - 1;
        const result = await fetchPageWithRetry(fetchPage, from, to, maxRetries, () => {
          requestCount += 1;
        });
        return { idx, ...result };
      }),
    );

    batch.sort((a, b) => a.idx - b.idx);

    for (const page of batch) {
      if (page.error) {
        throw new Error(page.error.message);
      }
      pageCount += 1;
      const rows = page.data ?? [];
      for (const row of rows) {
        const id = options.getId(row);
        if (!id || byId.has(id)) continue;
        byId.set(id, row);
      }
      if (rows.length < pageSize) {
        reachedEnd = true;
        break;
      }
    }

    if (!reachedEnd) {
      pageIndex += concurrency;
    }
  }

  return {
    rows: Array.from(byId.values()),
    pageCount,
    requestCount,
  };
}
// END - ECO0692_ANHNT - POS-P0-catalog-page - 08/12/2026
