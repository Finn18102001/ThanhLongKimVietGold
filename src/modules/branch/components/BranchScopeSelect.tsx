"use client";

export function BranchScopeSelect({
  allBranches,
  onChange,
}: {
  allBranches: boolean;
  onChange: (allBranches: boolean) => void;
}) {
  return (
    <select
      aria-label="Phạm vi cơ sở"
      value={allBranches ? "all" : "current"}
      onChange={(event) => onChange(event.target.value === "all")}
      className="h-10 rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
    >
      <option value="current">Cơ sở đang làm việc</option>
      <option value="all">Tất cả cơ sở</option>
    </select>
  );
}
