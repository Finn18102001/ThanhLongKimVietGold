"use server";

// START - ECO0692_ANHNT - P22 - 25/12/2026
import { revalidatePath } from "next/cache";
import { runAction, type ActionResult } from "@/shared/lib/action-result";
import { createServerSupabase } from "@/shared/supabase/server";
import { mapBranch, mapBranchContext } from "./map";
import type { Branch, BranchContext, BranchInput } from "./types";

function rpcError(message: string | undefined, fallback: string): Error {
  const msg = (message ?? "").trim();
  if (/^forbidden$/i.test(msg)) return new Error("Không đủ quyền thực hiện.");
  return new Error(msg || fallback);
}

export async function setWorkingBranch(branchId: string): Promise<ActionResult<BranchContext>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_set_working_branch", { p_branch_id: branchId });
    if (error) throw rpcError(error.message, "Không đổi được cơ sở đang làm việc");
    revalidatePath("/", "layout");
    return mapBranchContext(data as Parameters<typeof mapBranchContext>[0]);
  }, "Không đổi được cơ sở đang làm việc");
}

export async function createBranch(input: BranchInput): Promise<ActionResult<Branch>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_create_branch", {
      p_code: input.code ?? "",
      p_name: input.name,
      p_doc_prefix: input.docPrefix ?? "",
      p_address: input.address,
      p_hotline: input.hotline,
    });
    if (error) throw rpcError(error.message, "Không tạo được cơ sở");
    revalidatePath("/branches");
    return mapBranch((data as { branch: Parameters<typeof mapBranch>[0] }).branch);
  }, "Không tạo được cơ sở");
}

export async function closeBranch(id: string): Promise<ActionResult<{ ok: true }>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { error } = await supabase.rpc("pos_close_branch", { p_branch_id: id });
    if (error) throw rpcError(error.message, "Không ngừng được cơ sở");
    revalidatePath("/", "layout");
    return { ok: true as const };
  }, "Không ngừng được cơ sở");
}

export async function updateBranch(id: string, input: BranchInput): Promise<ActionResult<Branch>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_update_branch", {
      p_id: id,
      p_name: input.name,
      p_address: input.address,
      p_hotline: input.hotline,
    });
    if (error) throw rpcError(error.message, "Không cập nhật được cơ sở");
    revalidatePath("/", "layout");
    return mapBranch((data as { branch: Parameters<typeof mapBranch>[0] }).branch);
  }, "Không cập nhật được cơ sở");
}
// END - ECO0692_ANHNT - P22 - 25/12/2026
