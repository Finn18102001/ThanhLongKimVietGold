"use client";

// START - ECO0692_ANHNT - P26 - 28/12/2026
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { forceSignOut } from "@/app/login/actions";

const CHECK_INTERVAL_MS = 10_000;
const MIN_GAP_MS = 5_000;

async function fetchGate(): Promise<{ needsGate: boolean; kickAuth: boolean }> {
  try {
    const res = await fetch("/api/fund-session/gate", { cache: "no-store", credentials: "same-origin" });
    if (res.redirected || !res.ok) return { needsGate: false, kickAuth: false };
    const body = (await res.json()) as { needsGate?: boolean; kickAuth?: boolean };
    return { needsGate: body.needsGate === true, kickAuth: body.kickAuth === true };
  } catch {
    return { needsGate: false, kickAuth: false };
  }
}
// END - ECO0692_ANHNT - P28 - 28/12/2026

export function FundSessionWatch() {
  const router = useRouter();
  const checking = useRef(false);
  const lastCheckAt = useRef(0); // ECO0692_ANHNT - P28 - 28/12/2026

  useEffect(() => {
    async function check() {
      if (checking.current || document.visibilityState !== "visible") return;
      // START - ECO0692_ANHNT - P28 - 28/12/2026
      if (Date.now() - lastCheckAt.current < MIN_GAP_MS) return;
      checking.current = true;
      lastCheckAt.current = Date.now();
      const gate = await fetchGate();
      checking.current = false;
      if (gate.kickAuth) {
        void forceSignOut("session");
        return;
      }
      if (gate.needsGate) router.refresh();
      // END - ECO0692_ANHNT - P28 - 28/12/2026
    }
    function onVisible() {
      if (document.visibilityState === "visible") void check();
    }
    const timer = window.setInterval(() => void check(), CHECK_INTERVAL_MS);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [router]);

  return null;
}
// END - ECO0692_ANHNT - P26 - 28/12/2026
