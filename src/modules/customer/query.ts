import { createServerSupabase } from "@/shared/supabase/server";
import { mapCustomer, mapCustomerDetail, mapCustomerDirectoryStats, mapCustomerList } from "./map";
import { EMPTY_CUSTOMER_TIER, mapTierSummary } from "./tier"; // Cursor - p19-customer-tier - 22/12/2026
import type {
  CustomerActivityFilter,
  CustomerDetail,
  CustomerDirectoryStats,
  CustomerListPage,
  CustomerRecord,
  CustomerSort,
  CustomerTierSummary, // Cursor - p19-customer-tier - 22/12/2026
} from "./types";

// START - Cursor - p19-customer-tier - 22/12/2026
export async function attachTiersToCustomers(
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  customers: CustomerRecord[],
): Promise<CustomerRecord[]> {
  if (customers.length === 0) return customers;
  const ids = customers.map((c) => c.id);
  const { data, error } = await supabase.rpc("pos_customer_tiers_batch", {
    p_customer_ids: ids,
  });
  if (error || !data) {
    return customers.map((c) => ({ ...c, tier: c.tier ?? EMPTY_CUSTOMER_TIER }));
  }
  const map = data as Record<string, Record<string, unknown>>;
  return customers.map((c) => ({
    ...c,
    tier: map[c.id] ? mapTierSummary(map[c.id]) : EMPTY_CUSTOMER_TIER,
  }));
}

export async function getCustomerTierSummary(customerId: string): Promise<CustomerTierSummary> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_customer_tiers_batch", {
    p_customer_ids: [customerId],
  });
  if (error || !data) return EMPTY_CUSTOMER_TIER;
  const map = data as Record<string, Record<string, unknown>>;
  return map[customerId] ? mapTierSummary(map[customerId]) : EMPTY_CUSTOMER_TIER;
}
// END - Cursor - p19-customer-tier - 22/12/2026

export async function getCustomerDirectoryStats(): Promise<CustomerDirectoryStats> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_customer_directory_stats");
  if (error) throw new Error(error.message);
  return mapCustomerDirectoryStats(data as Parameters<typeof mapCustomerDirectoryStats>[0]);
}

export async function listCustomers(input?: {
  query?: string;
  group?: string | null;
  investmentTier?: string | null; // Cursor - p19-customer-tier - 23/12/2026
  jewelryTier?: string | null; // Cursor - p19-customer-tier - 23/12/2026
  activity?: CustomerActivityFilter;
  sort?: CustomerSort;
  limit?: number;
  offset?: number;
  from?: string | null;
  to?: string | null;
}): Promise<CustomerListPage> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_list_customers", {
    p_query: input?.query ?? "",
    p_group: input?.group || null,
    p_sort: input?.sort ?? "newest",
    p_limit: input?.limit ?? 20,
    p_offset: input?.offset ?? 0,
    p_activity: input?.activity || null,
    p_investment_tier: input?.investmentTier || null, // Cursor - p19-customer-tier - 23/12/2026
    p_jewelry_tier: input?.jewelryTier || null, // Cursor - p19-customer-tier - 23/12/2026
    p_from: input?.from || null,
    p_to: input?.to || null,
  });
  if (error) throw new Error(error.message);
  const page = mapCustomerList(
    data as {
      items: Parameters<typeof mapCustomerList>[0]["items"];
      total: number;
      limit: number;
      offset: number;
    },
  );
  // START - Cursor - p19-customer-tier - 22/12/2026
  return {
    ...page,
    items: await attachTiersToCustomers(supabase, page.items),
  };
  // END - Cursor - p19-customer-tier - 22/12/2026
}

export async function getCustomer(id: string): Promise<CustomerDetail> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_get_customer", { p_id: id });
  if (error) throw new Error(error.message);
  const detail = mapCustomerDetail(
    data as {
      customer: Parameters<typeof mapCustomerDetail>[0]["customer"];
      history: Parameters<typeof mapCustomerDetail>[0]["history"];
    },
  );
  // START - Cursor - p19-customer-tier - 22/12/2026
  const [customerWithTier] = await attachTiersToCustomers(supabase, [detail.customer]);
  return { ...detail, customer: customerWithTier };
  // END - Cursor - p19-customer-tier - 22/12/2026
}

export async function getWalkInCustomer(): Promise<CustomerRecord> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("pos_get_walk_in_customer");
  if (error) throw new Error(error.message);
  const payload = data as { customer: Parameters<typeof mapCustomer>[0] };
  return mapCustomer(payload.customer);
}
