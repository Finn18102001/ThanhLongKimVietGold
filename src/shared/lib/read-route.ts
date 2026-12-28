// START - ECO0692_ANHNT - P28 - 28/12/2026
/**
 * Read-only Route Handler responses in the ActionResult shape.
 *
 * Server Actions are dispatched one at a time per client, so a multi-second read
 * (full catalog) delays every later action (search, stock refresh). GET handlers run
 * in parallel. Mutations stay Server Actions.
 */
import { runAction, type ActionResult } from "./action-result";

export async function actionResultResponse<T>(
  fn: () => Promise<T>,
  fallback: string,
): Promise<Response> {
  const result: ActionResult<T> = await runAction(fn, fallback);
  return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
}

/** Comma-separated ids from `?ids=`; trimmed, de-duplicated, capped. */
export function readIdsParam(url: URL, max = 200): string[] {
  const raw = url.searchParams.get("ids") ?? "";
  const ids = raw
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  return [...new Set(ids)].slice(0, max);
}
// END - ECO0692_ANHNT - P28 - 28/12/2026
