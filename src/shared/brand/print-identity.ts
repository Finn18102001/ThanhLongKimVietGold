import { createServerSupabase } from "@/shared/supabase/server";

export type PrintIdentity = {
  addressLine: string;
  hotlineLine: string;
  labelAddress: string;
  companyAddress: string;
  companyPhone: string;
};

const MAIN_IDENTITY: PrintIdentity = {
  addressLine: "Địa chỉ: 322 Nguyễn Trãi, Phường Đại Mỗ, TP.HN",
  hotlineLine: "Hotline: 099.568.2568",
  labelAddress: "Đc: 322 Nguyễn Trãi, P. Đại Mỗ",
  companyAddress: "Số 322 Nguyễn Trãi, Phường Đại Mỗ, TP Hà Nội",
  companyPhone: "099.568.2568",
};

export async function getPrintIdentity(branchId?: string | null): Promise<PrintIdentity> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_print_identity", {
    p_branch_id: branchId ?? null,
  });
  if (error || !data || typeof data !== "object") return MAIN_IDENTITY;
  const row = data as Record<string, unknown>;
  return {
    addressLine: String(row.address_line ?? MAIN_IDENTITY.addressLine),
    hotlineLine: String(row.hotline_line ?? MAIN_IDENTITY.hotlineLine),
    labelAddress: String(row.label_address ?? MAIN_IDENTITY.labelAddress),
    companyAddress: String(row.company_address ?? MAIN_IDENTITY.companyAddress),
    companyPhone: String(row.company_phone ?? MAIN_IDENTITY.companyPhone),
  };
}
