"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { AccessDenied } from "@/shared/auth/AccessDenied";
import { canAccessPath, roleHomePath, type StaffRole } from "@/shared/auth/permissions";
export function PermissionGate({
  role,
  children,
  branchManagerMain = false,
  homePath,
}: {
  role: StaffRole;
  children: ReactNode;
  branchManagerMain?: boolean;
  /** Khi set: `/` redirect tới đây thay vì roleHomePath mặc định. */
  homePath?: string;
}) {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const landing = homePath ?? roleHomePath(role);

  useEffect(() => {
    if ((pathname === "/" || pathname === "") && landing !== "/") {
      router.replace(landing);
    }
  }, [pathname, landing, router]);

  if ((pathname === "/" || pathname === "") && landing !== "/") {
    return (
      <div className="py-16 text-center text-[13px] text-[var(--tlkv-muted)]">
        Đang chuyển...
      </div>
    );
  }

  if (!canAccessPath(role, pathname, { branchManagerMain })) {
    return <AccessDenied role={role} />;
  }

  return children;
}
