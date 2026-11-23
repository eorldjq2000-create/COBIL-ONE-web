"use client";

import React from "react";
import { usePathname } from "next/navigation";
import RoleGuard from "@/components/common/RoleGuard";

export default function HrLayoutGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "";
  const isSelfService =
    /^\/[^/]+\/hr\/(?:contracts|mbo|wbs-timesheet|my-leave)(?:\/.*)?$/.test(pathname) ||
    /^\/hr\/(?:contracts|mbo|wbs-timesheet|my-leave)(?:\/.*)?$/.test(pathname);

  if (isSelfService) {
    return <>{children}</>;
  }

  return (
    <RoleGuard requiredPermission="canViewHR">
      {children}
    </RoleGuard>
  );
}
