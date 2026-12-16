/**
 * Client-side cancellable reads (tab/route change).
 *
 * Scope: wrap independent read-only Server Action / Promise calls.
 * AbortSignal cannot cross the Server Action boundary to Supabase on the server —
 * abort here cancels waiting on the client (and may abort the Next action fetch).
 * Always keep a stale-result guard; treat AbortError as non-business.
 */

export function isAbortError(err: unknown): boolean {
  if (err == null || typeof err !== "object") return false;
  const name = "name" in err ? String((err as { name?: unknown }).name) : "";
  if (name === "AbortError") return true;
  if (typeof DOMException !== "undefined" && err instanceof DOMException && err.name === "AbortError") {
    return true;
  }
  const message = "message" in err ? String((err as { message?: unknown }).message) : "";
  return /aborted|AbortError/i.test(message);
}

/** Reject when `signal` aborts; otherwise return `task` result. */
export async function withAbortSignal<T>(
  signal: AbortSignal | null | undefined,
  task: () => Promise<T>,
): Promise<T> {
  if (!signal) return task();
  if (signal.aborted) {
    throw new DOMException("Aborted", "AbortError");
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    task()
      .then((value) => {
        signal.removeEventListener("abort", onAbort);
        if (signal.aborted) {
          reject(new DOMException("Aborted", "AbortError"));
          return;
        }
        resolve(value);
      })
      .catch((err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      });
  });
}

/** useEffect cleanup helper: abort + mark stale. */
export function createEffectAbort(): {
  signal: AbortSignal;
  isStale: () => boolean;
  cleanup: () => void;
} {
  const controller = new AbortController();
  let stale = false;
  return {
    signal: controller.signal,
    isStale: () => stale || controller.signal.aborted,
    cleanup: () => {
      stale = true;
      controller.abort();
    },
  };
}
