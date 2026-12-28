import { cache } from "react";
import { createServerSupabase } from "@/shared/supabase/server";
import {
  EMPLOYEE_FUND_FLAG_KEY,
  isEmployeeFundForceOff,
  resolveEmployeeFundEnabled,
  type EmployeeFundFlagState,
} from "@/shared/lib/feature-flags";
import { withPerfSpan } from "@/shared/lib/perf-span";

// START - ECO0692_ANHNT - P28 - 28/12/2026
/** Request-deduped flag value only (gates); audit columns are read by `getEmployeeFundFlagState`. */
const readEmployeeFundDbEnabled = cache(async (): Promise<boolean> => {
  return withPerfSpan("settings.fundFlag", async () => {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc("pos_get_app_setting_bool", {
      p_key: EMPLOYEE_FUND_FLAG_KEY,
    });
    if (error) {
      throw new Error(error.message || "Không đọc được Feature Flag.");
    }
    return data === true;
  });
});

/** Request-deduped (PERF-002): flag value + audit columns in parallel. */
export const getEmployeeFundFlagState = cache(async (): Promise<EmployeeFundFlagState> => {
  const supabase = await createServerSupabase();
  const [dbEnabled, { data: row }] = await Promise.all([
    readEmployeeFundDbEnabled(),
    supabase
      .from("pos_app_settings")
      .select("updated_at, updated_by")
      .eq("key", EMPLOYEE_FUND_FLAG_KEY)
      .maybeSingle(),
  ]);
  return {
    dbEnabled,
    forceOff: isEmployeeFundForceOff(),
    enabled: resolveEmployeeFundEnabled(dbEnabled),
    updatedAt: row?.updated_at ? String(row.updated_at) : null,
    updatedBy: row?.updated_by ? String(row.updated_by) : null,
  };
});

/** Backend gate — mọi nghiệp vụ Quỹ NV sau này phải gọi hàm này. */
export const isEmployeeFundEnabled = cache(async (): Promise<boolean> => {
  return resolveEmployeeFundEnabled(await readEmployeeFundDbEnabled());
});
// END - ECO0692_ANHNT - P28 - 28/12/2026
