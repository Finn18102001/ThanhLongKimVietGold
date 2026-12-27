type BranchRpcClient = {
  rpc: (
    fn: string,
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

export async function readCurrentBranchId(supabase: BranchRpcClient): Promise<string> {
  const { data, error } = await supabase.rpc("tlkv_current_branch_id");
  if (error) throw new Error(error.message);
  const id = String(data ?? "").trim();
  if (!id) throw new Error("Không xác định được cơ sở đang làm việc");
  return id;
}

export function pickStockEmbed<T extends { branch_id?: string | null }>(
  value: unknown,
  branchId: string,
): T | null {
  if (!value) return null;
  const rows = (Array.isArray(value) ? value : [value]) as T[];
  return rows.find((row) => String(row?.branch_id ?? "") === branchId) ?? null;
}
