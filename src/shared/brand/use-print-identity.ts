"use client";

import { useEffect, useState } from "react";
import { createBrowserSupabase } from "@/shared/supabase/browser";

export type ClientPrintIdentity = {
  addressLine: string;
  hotlineLine: string;
  companyAddress: string;
  companyPhone: string;
  labelAddress: string;
};

const MAIN: ClientPrintIdentity = {
  addressLine: "Địa chỉ: 322 Nguyễn Trãi, Phường Đại Mỗ, TP.HN",
  hotlineLine: "Hotline: 099.568.2568",
  companyAddress: "Số 322 Nguyễn Trãi, Phường Đại Mỗ, TP Hà Nội",
  companyPhone: "099.568.2568",
  labelAddress: "Đc: 322 Nguyễn Trãi, P. Đại Mỗ",
};

export function usePrintIdentity(branchId?: string | null): ClientPrintIdentity {
  const [identity, setIdentity] = useState<ClientPrintIdentity>(MAIN);

  useEffect(() => {
    let cancelled = false;
    const supabase = createBrowserSupabase();
    void supabase.rpc("pos_print_identity", { p_branch_id: branchId ?? null }).then(({ data }) => {
      if (cancelled || !data || typeof data !== "object") return;
      const row = data as Record<string, unknown>;
      setIdentity({
        addressLine: typeof row.address_line === "string" ? row.address_line : MAIN.addressLine,
        hotlineLine: typeof row.hotline_line === "string" ? row.hotline_line : MAIN.hotlineLine,
        companyAddress: typeof row.company_address === "string" ? row.company_address : MAIN.companyAddress,
        companyPhone: typeof row.company_phone === "string" ? row.company_phone : MAIN.companyPhone,
        labelAddress: typeof row.label_address === "string" ? row.label_address : MAIN.labelAddress,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [branchId]);

  return identity;
}
