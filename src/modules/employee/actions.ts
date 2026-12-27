"use server";

import { revalidatePath } from "next/cache";
import {
  actionFail,
  actionOk,
  formatActionError,
  runAction,
  type ActionResult,
} from "@/shared/lib/action-result";
import { createServerSupabase } from "@/shared/supabase/server";
import { getSupabasePublicConfig } from "@/shared/supabase/env";
import { mapStaff, mapStaffList } from "./map";
import type { StaffInput, StaffListPage, StaffRecord } from "./types";

function revalidateStaffViews() {
  revalidatePath("/employees");
}

type StaffAdminPayload = {
  error?: string;
  staff?: Parameters<typeof mapStaff>[0];
  ok?: boolean;
  auth_user_id?: string | null;
};

async function callStaffAdmin(body: Record<string, unknown>): Promise<StaffAdminPayload> {
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new Error("Phiên đăng nhập hết hạn");
  }
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) {
    throw new Error("Không lấy được token phiên đăng nhập");
  }

  const { url, publishableKey } = getSupabasePublicConfig();
  const res = await fetch(`${url}/functions/v1/staff-admin`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      apikey: publishableKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  let payload: StaffAdminPayload = {};
  try {
    payload = (await res.json()) as StaffAdminPayload;
  } catch {
    throw new Error(
      res.ok
        ? "Phản hồi staff-admin không hợp lệ"
        : `staff-admin lỗi HTTP ${res.status}`,
    );
  }

  if (!res.ok) {
    const raw = (payload.error ?? "").trim();
    if (res.status === 403 || /^forbidden$/i.test(raw)) {
      throw new Error("Không đủ quyền thực hiện.");
    }
    throw new Error(raw || "Thao tác nhân viên thất bại");
  }
  return payload;
}

export async function searchStaff(input: {
  query?: string;
  role?: string | null;
  active?: boolean | null;
  limit?: number;
  offset?: number;
  branchId?: string | null; // ECO0692_ANHNT - P22 - 25/12/2026
}): Promise<ActionResult<StaffListPage>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_list_staff", {
      p_query: input.query ?? "",
      p_role: input.role || null,
      p_active: input.active ?? null,
      p_limit: input.limit ?? 50,
      p_offset: input.offset ?? 0,
      p_branch_id: input.branchId || null, // ECO0692_ANHNT - P22 - 25/12/2026
    });
    if (error) {
      const msg = error.message || "";
      if (/^forbidden$/i.test(msg)) {
        throw new Error("Không đủ quyền thực hiện.");
      }
      throw new Error(msg);
    }
    return mapStaffList(
      data as {
        items: Parameters<typeof mapStaffList>[0]["items"];
        total: number;
        limit: number;
        offset: number;
      },
    );
  }, "Không tải được danh sách nhân viên");
}

export async function createStaff(input: StaffInput): Promise<ActionResult<StaffRecord>> {
  return runAction(async () => {
    if (!input.password || input.password.length < 7) {
      throw new Error("Mật khẩu tối thiểu 7 ký tự");
    }
    const payload = await callStaffAdmin({
      action: "create",
      fullName: input.fullName,
      email: input.email,
      phone: input.phone ?? null,
      role: input.role,
      note: input.note ?? null,
      password: input.password,
      // START - ECO0692_ANHNT - P22 - 25/12/2026
      branchId: input.branchId ?? null,
      isActive: input.isActive !== false,
      // END - ECO0692_ANHNT - P22 - 25/12/2026
    });
    const staff = mapStaff(payload.staff as Parameters<typeof mapStaff>[0]);
    if (input.isShared) {
      const supabase = await createServerSupabase();
      const shared = await supabase.rpc("pos_set_staff_shared", {
        p_id: staff.id,
        p_is_shared: true,
      });
      if (shared.error) throw new Error(shared.error.message);
      staff.isShared = true;
    }
    revalidateStaffViews();
    return staff;
  }, "Không tạo được nhân viên");
}

export async function updateStaff(
  id: string,
  input: StaffInput,
): Promise<ActionResult<StaffRecord>> {
  return runAction(async () => {
    const supabase = await createServerSupabase();
    // START - ECO0692_ANHNT - P22 - 25/12/2026
    if (input.branchId) {
      const current = await supabase.rpc("pos_get_staff", { p_id: id });
      if (current.error) throw new Error(current.error.message);
      const currentBranchId = (current.data as { staff?: { branch_id?: string | null } })?.staff
        ?.branch_id;
      if (currentBranchId && currentBranchId !== input.branchId) {
        const moved = await supabase.rpc("pos_move_staff_branch", {
          p_id: id,
          p_branch_id: input.branchId,
        });
        if (moved.error) throw new Error(moved.error.message);
      }
    }
    // END - ECO0692_ANHNT - P22 - 25/12/2026
    const { data, error } = await supabase.rpc("pos_update_staff", {
      p_id: id,
      p_full_name: input.fullName,
      p_phone: input.phone ?? null,
      p_role: input.role,
      p_note: input.note ?? null,
      p_is_active: input.isActive ?? null,
    });
    if (error) {
      const msg = error.message || "";
      if (/^forbidden$/i.test(msg)) {
        throw new Error("Không đủ quyền thực hiện.");
      }
      throw new Error(msg);
    }
    if (input.isShared !== undefined) {
      const shared = await supabase.rpc("pos_set_staff_shared", {
        p_id: id,
        p_is_shared: input.isShared,
      });
      if (shared.error) throw new Error(shared.error.message);
    }
    revalidateStaffViews();
    return mapStaff((data as { staff: Parameters<typeof mapStaff>[0] }).staff);
  }, "Không cập nhật được nhân viên");
}

export async function setStaffActive(
  id: string,
  isActive: boolean,
): Promise<ActionResult<StaffRecord>> {
  return runAction(async () => {
    const payload = await callStaffAdmin({
      action: "setActive",
      id,
      isActive,
    });
    revalidateStaffViews();
    return mapStaff(payload.staff as Parameters<typeof mapStaff>[0]);
  }, "Không đổi được trạng thái nhân viên");
}

export async function resetStaffPassword(
  id: string,
  password: string,
  currentPassword?: string,
): Promise<ActionResult<{ ok: true }>> {
  return runAction(async () => {
    if (password.length < 7) {
      throw new Error("Mật khẩu tối thiểu 7 ký tự");
    }
    await callStaffAdmin({
      action: "resetPassword",
      id,
      password,
      ...(currentPassword ? { currentPassword } : {}),
    });
    return { ok: true as const };
  }, "Không đổi được mật khẩu");
}

export async function deleteStaff(id: string): Promise<ActionResult<{ ok: true }>> {
  return runAction(async () => {
    await callStaffAdmin({
      action: "delete",
      id,
      deleteAuth: true,
    });
    revalidateStaffViews();
    return { ok: true as const };
  }, "Không xóa được nhân viên");
}

export { actionFail, actionOk, formatActionError };
