import { ReportingPage } from "@/modules/reporting/ReportingPage";

export default async function ReportsRoute({
  searchParams,
}: {
  searchParams: Promise<{ scope?: string }>;
}) {
  return <ReportingPage searchParams={await searchParams} />;
}
