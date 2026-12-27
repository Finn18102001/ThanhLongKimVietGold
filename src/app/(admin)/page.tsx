import { DashboardPage } from "@/modules/dashboard/DashboardPage";

export default async function DashboardRoute({
  searchParams,
}: {
  searchParams: Promise<{ scope?: string }>;
}) {
  return <DashboardPage searchParams={await searchParams} />;
}
