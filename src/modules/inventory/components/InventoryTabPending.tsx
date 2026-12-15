"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useTransition,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";

type InventoryTabPendingContextValue = {
  pending: boolean;
  navigate: (href: string) => void;
};

const InventoryTabPendingContext = createContext<InventoryTabPendingContextValue | null>(
  null,
);

export function InventoryTabPendingProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const navigate = useCallback(
    (href: string) => {
      startTransition(() => {
        router.push(href);
      });
    },
    [router],
  );

  const value = useMemo(() => ({ pending, navigate }), [pending, navigate]);

  return (
    <InventoryTabPendingContext.Provider value={value}>
      {children}
    </InventoryTabPendingContext.Provider>
  );
}

export function useInventoryTabPending(): InventoryTabPendingContextValue {
  const ctx = useContext(InventoryTabPendingContext);
  if (!ctx) {
    throw new Error("useInventoryTabPending must be used within InventoryTabPendingProvider");
  }
  return ctx;
}

/** Dim page body while soft-navigating between inventory sub-tabs. */
export function InventoryTabPendingGate({ children }: { children: ReactNode }) {
  const { pending } = useInventoryTabPending();
  return (
    <div
      className={
        pending
          ? "pointer-events-none relative opacity-60 transition-opacity"
          : "transition-opacity"
      }
      aria-busy={pending}
    >
      {pending ? (
        <div className="absolute inset-x-0 top-0 z-10 flex justify-center pt-6">
          <span className="rounded-full bg-white px-3 py-1.5 text-[12px] font-medium text-[var(--tlkv-muted)] shadow-[var(--tlkv-shadow)]">
            Đang tải...
          </span>
        </div>
      ) : null}
      {children}
    </div>
  );
}
