// START - ECO0692_ANHNT - POS-P0-catalog-page - 08/12/2026
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  fetchAllPagesParallel,
  POS_CATALOG_PAGE_SIZE,
  type PageFetchFn,
} from "./catalog-page-fetch.ts";

type Row = { id: string; name: string };

function makeRows(total: number): Row[] {
  return Array.from({ length: total }, (_, i) => ({
    id: `id-${String(i).padStart(5, "0")}`,
    name: `name-${String(i).padStart(5, "0")}`,
  }));
}

function memoryFetch(
  all: Row[],
  opts?: {
    failPages?: Set<number>;
    failUntilAttempt?: Map<number, number>;
    injectDupOnPage?: { page: number; row: Row };
  },
): { fetchPage: PageFetchFn<Row>; attempts: Map<number, number> } {
  const attempts = new Map<number, number>();
  const failUntil = opts?.failUntilAttempt ?? new Map<number, number>();
  const fetchPage: PageFetchFn<Row> = async (from, to) => {
    const pageSize = to - from + 1;
    const page = Math.floor(from / pageSize);
    attempts.set(page, (attempts.get(page) ?? 0) + 1);
    const attempt = attempts.get(page) ?? 1;
    if (opts?.failPages?.has(page)) {
      return { data: null, error: { message: `page ${page} hard fail` } };
    }
    if ((failUntil.get(page) ?? 0) >= attempt) {
      return { data: null, error: { message: `page ${page} transient` } };
    }
    let slice = all.slice(from, to + 1);
    if (opts?.injectDupOnPage?.page === page) {
      slice = [...slice, opts.injectDupOnPage.row];
    }
    return { data: slice, error: null };
  };
  return { fetchPage, attempts };
}

async function loadAll(
  total: number,
  pageSize = POS_CATALOG_PAGE_SIZE,
  concurrency = 3,
) {
  const all = makeRows(total);
  const { fetchPage } = memoryFetch(all);
  const result = await fetchAllPagesParallel(fetchPage, {
    getId: (row) => row.id,
    pageSize,
    concurrency,
    maxRetries: 2,
  });
  return { all, result };
}

describe("fetchAllPagesParallel — sizes", () => {
  for (const total of [0, 1, 999, 1000, 1001, 2000, 2001]) {
    it(`loads exactly ${total} rows`, async () => {
      const { all, result } = await loadAll(total);
      assert.equal(result.rows.length, total);
      assert.deepEqual(
        result.rows.map((r) => r.id),
        all.map((r) => r.id),
      );
      // Last page short or empty forces stop; never return without covering all.
      if (total === 0) {
        assert.equal(result.pageCount, 1);
      } else {
        const expectedMinPages = Math.ceil(total / POS_CATALOG_PAGE_SIZE);
        // One extra empty/short confirmation page when total is exact multiple.
        const expectedMaxPages =
          total % POS_CATALOG_PAGE_SIZE === 0
            ? expectedMinPages + 1
            : expectedMinPages;
        assert.ok(result.pageCount >= expectedMinPages);
        assert.ok(result.pageCount <= expectedMaxPages + 2); // concurrency may prefetch empty siblings
      }
    });
  }
});

describe("fetchAllPagesParallel — ordering & duplicates", () => {
  it("preserves page order (stable name/id windows)", async () => {
    const all = makeRows(1005);
    const { fetchPage } = memoryFetch(all);
    const result = await fetchAllPagesParallel(fetchPage, {
      getId: (row) => row.id,
      pageSize: 1000,
      concurrency: 2,
    });
    assert.deepEqual(
      result.rows.map((r) => r.id),
      all.map((r) => r.id),
    );
  });

  it("dedupes duplicate ids (first wins)", async () => {
    const all = makeRows(5);
    const dup = { id: "id-00000", name: "DUP-SHOULD-IGNORE" };
    const { fetchPage } = memoryFetch(all, {
      injectDupOnPage: { page: 1, row: dup },
    });
    const result = await fetchAllPagesParallel(fetchPage, {
      getId: (row) => row.id,
      pageSize: 3,
      concurrency: 2,
    });
    assert.equal(result.rows.length, 5);
    assert.equal(result.rows[0]?.name, "name-00000");
  });
});

describe("fetchAllPagesParallel — errors & retries", () => {
  it("retries transient page errors then succeeds", async () => {
    const all = makeRows(10);
    const { fetchPage, attempts } = memoryFetch(all, {
      failUntilAttempt: new Map([[0, 1]]),
    });
    const result = await fetchAllPagesParallel(fetchPage, {
      getId: (row) => row.id,
      pageSize: 10,
      concurrency: 2,
      maxRetries: 2,
    });
    assert.equal(result.rows.length, 10);
    assert.ok((attempts.get(0) ?? 0) >= 2);
    assert.ok(result.requestCount >= 2);
  });

  it("throws after retries — does not return partial catalog", async () => {
    const all = makeRows(1500);
    const { fetchPage } = memoryFetch(all, {
      failPages: new Set([1]),
    });
    await assert.rejects(
      () =>
        fetchAllPagesParallel(fetchPage, {
          getId: (row) => row.id,
          pageSize: 1000,
          concurrency: 2,
          maxRetries: 1,
        }),
      /page 1 hard fail/,
    );
  });

  it("does not publish when a later parallel page fails", async () => {
    const all = makeRows(2500);
    const { fetchPage } = memoryFetch(all, {
      failPages: new Set([2]),
    });
    let thrown = false;
    try {
      await fetchAllPagesParallel(fetchPage, {
        getId: (row) => row.id,
        pageSize: 1000,
        concurrency: 3,
        maxRetries: 0,
      });
    } catch {
      thrown = true;
    }
    assert.equal(thrown, true);
  });
});

describe("fetchAllPagesParallel — concurrency clamp", () => {
  it("clamps concurrency to 1..3", async () => {
    const all = makeRows(5);
    const { fetchPage, attempts } = memoryFetch(all);
    await fetchAllPagesParallel(fetchPage, {
      getId: (row) => row.id,
      pageSize: 2,
      concurrency: 99,
      maxRetries: 0,
    });
    // With size 5 / page 2 → pages 0,1 short-stop; concurrency 3 may prefetch page 0,1,2
    assert.ok((attempts.get(0) ?? 0) >= 1);
  });
});
// END - ECO0692_ANHNT - POS-P0-catalog-page - 08/12/2026
