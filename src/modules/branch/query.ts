// START - ECO0692_ANHNT - P22 - 25/12/2026
import { cache } from "react";
import { createServerSupabase } from "@/shared/supabase/server";
import { mapBranchContext, mapBranchList } from "./map";
import type { BranchContext, BranchList } from "./types";

/** Published contract: cơ sở của người đang đăng nhập + danh sách cơ sở đang hoạt động. */
export const getBranchContext = cache(async (): Promise<BranchContext> => {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_get_branch_context");
  if (error) throw new Error(error.message || "Không đọc được cơ sở");
  return mapBranchContext(data as Parameters<typeof mapBranchContext>[0]);
});

export async function listBranches(): Promise<BranchList> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_list_branches");
  if (error) throw new Error(error.message || "Không tải được danh sách cơ sở");
  return mapBranchList(data as Parameters<typeof mapBranchList>[0]);
}
// END - ECO0692_ANHNT - P22 - 25/12/2026
