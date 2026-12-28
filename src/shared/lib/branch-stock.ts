import { cache } from "react"; // ECO0692_ANHNT - P28 - 28/12/2026

type BranchRpcClient = {
  rpc: (
    fn: string,
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

// START - ECO0692_ANHNT - P28 - 28/12/2026
/** Per-request slot (React cache): parallel queries in one render share a single tlkv_current_branch_id call. */
const branchIdSlot = cache((): { promise: Promise<string> | null } => ({ promise: null }));

async function fetchCurrentBranchId(supabase: BranchRpcClient): Promise<string> {
  const { data, error } = await supabase.rpc("tlkv_current_branch_id");
  if (error) throw new Error(error.message);
  const id = String(data ?? "").trim();
  if (!id) throw new Error("Không xác định được cơ sở đang làm việc");
  return id;
}

export async function readCurrentBranchId(supabase: BranchRpcClient): Promise<string> {
  const slot = branchIdSlot();
  if (!slot.promise) {
    slot.promise = fetchCurrentBranchId(supabase).catch((err: unknown) => {
      slot.promise = null;
      throw err;
    });
  }
  return slot.promise;
}
// END - ECO0692_ANHNT - P28 - 28/12/2026

export function pickStockEmbed<T extends { branch_id?: string | null }>(
  value: unknown,
  branchId: string,
): T | null {
  if (!value) return null;
  const rows = (Array.isArray(value) ? value : [value]) as T[];
  return rows.find((row) => String(row?.branch_id ?? "") === branchId) ?? null;
}
