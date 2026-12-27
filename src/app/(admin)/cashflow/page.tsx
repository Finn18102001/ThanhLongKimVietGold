import { CashflowPage } from "@/modules/cashflow/CashflowPage";

export default async function CashflowRoute({
  searchParams,
}: {
  searchParams: Promise<{ scope?: string }>;
}) {
  return <CashflowPage searchParams={await searchParams} />;
}
