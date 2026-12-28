// START - ECO0692_ANHNT - P28 - 28/12/2026
/**
 * Client side of `read-route.ts`: GET a read Route Handler and get the same
 * ActionResult a Server Action would return. AbortError is rethrown so callers'
 * `isAbortError` guards keep working; every other failure becomes `{ ok: false }`.
 */
import { formatActionError, type ActionResult } from "./action-result";
import { isAbortError } from "./cancellable";

const SESSION_EXPIRED = "Phiên đăng nhập đã hết hạn. Vui lòng tải lại trang để đăng nhập lại.";

export async function fetchActionResult<T>(
  url: string,
  fallback: string,
  signal?: AbortSignal,
): Promise<ActionResult<T>> {
  try {
    const res = await fetch(url, { cache: "no-store", credentials: "same-origin", signal });
    const isJson = (res.headers.get("content-type") ?? "").includes("application/json");
    if (res.redirected || !isJson) return { ok: false, message: SESSION_EXPIRED };
    if (!res.ok) return { ok: false, message: fallback };
    return (await res.json()) as ActionResult<T>;
  } catch (err) {
    if (isAbortError(err)) throw err;
    return { ok: false, message: formatActionError(err, fallback) };
  }
}

export function idsQuery(ids: string[]): string {
  return encodeURIComponent(ids.join(","));
}
// END - ECO0692_ANHNT - P28 - 28/12/2026
