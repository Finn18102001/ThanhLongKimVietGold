import { GoldManagementWorkspace } from "./components/GoldManagementWorkspace";
import { listGoldObligations } from "./query";

export async function GoldManagementPage() {
  const { rows, summary, from, to } = await listGoldObligations();
  return (
    <GoldManagementWorkspace
      initialRows={rows}
      initialSummary={summary}
      initialFrom={from}
      initialTo={to}
    />
  );
}
