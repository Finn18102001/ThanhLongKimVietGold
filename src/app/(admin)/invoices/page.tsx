import type { Metadata } from "next";
import { InvoicePage } from "@/modules/invoice/InvoicePage";

export const metadata: Metadata = {
  title: "Hóa đơn",
};

export default async function InvoicesRoute({
  searchParams,
}: {
  searchParams: Promise<{ scope?: string }>;
}) {
  return <InvoicePage searchParams={await searchParams} />;
}
