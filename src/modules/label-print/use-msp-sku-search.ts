"use client";

import { useEffect, useState } from "react";
import { createEffectAbort, isAbortError, withAbortSignal } from "@/shared/lib/cancellable";
import { useDebouncedValue } from "@/shared/lib/use-debounced-value";
import { findSkuIdsByMspQuery } from "./msp-search";

/**
 * PERF-009 — MSP typeahead with debounce + race/cancel + immediate clear.
 * Search semantics unchanged: RPC only when trimmed query length ≥ 2.
 */
export function useMspSkuIdSearch(query: string, delayMs = 300): string[] {
  const [mspSkuIds, setMspSkuIds] = useState<string[]>([]);
  const debouncedQuery = useDebouncedValue(query, delayMs);

  // Clear stale hits immediately when live query drops below 2 (do not wait debounce).
  useEffect(() => {
    if (query.trim().length < 2) {
      setMspSkuIds([]);
    }
  }, [query]);

  useEffect(() => {
    const q = debouncedQuery.trim();
    if (q.length < 2) {
      setMspSkuIds([]);
      return;
    }
    const { signal, isStale, cleanup } = createEffectAbort();
    void withAbortSignal(signal, () => findSkuIdsByMspQuery(q))
      .then((ids) => {
        if (!isStale()) setMspSkuIds(ids);
      })
      .catch((err) => {
        if (isAbortError(err) || isStale()) return;
        setMspSkuIds([]);
      });
    return cleanup;
  }, [debouncedQuery]);

  return mspSkuIds;
}
