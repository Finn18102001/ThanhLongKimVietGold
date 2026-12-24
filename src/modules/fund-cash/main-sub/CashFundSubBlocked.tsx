// START - Cursor - P23 - 25/12/2026
import Link from "next/link";
import { LockKey } from "@phosphor-icons/react/ssr";
import { signOut } from "@/app/login/actions";
import { ROUTES } from "@/shared/navigation/routes";

export function CashFundSubBlocked({ accountName }: { accountName: string }) {
  return (
    <section className="mx-auto mt-10 max-w-md rounded-[12px] bg-white px-7 py-8 shadow-[var(--tlkv-shadow)]">
      <LockKey size={30} className="text-[var(--tlkv-red)]" />
      <h1 className="mt-3 text-[19px] font-semibold tracking-tight">{accountName} đang tạm khóa</h1>
      <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--tlkv-muted)]">
        Quỹ tiền chính chưa đăng nhập.
      </p>
      <div className="mt-6 flex gap-2">
        <Link
          href={ROUTES.fundCash}
          className="flex h-10 items-center rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white hover:bg-[var(--tlkv-red-hover)]"
        >
          Thử lại
        </Link>
        <form action={signOut}>
          <button
            type="submit"
            className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium hover:bg-[var(--tlkv-bg)]"
          >
            Thoát
          </button>
        </form>
      </div>
    </section>
  );
}
// END - Cursor - P23 - 25/12/2026
