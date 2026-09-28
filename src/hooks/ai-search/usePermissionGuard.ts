"use client";

import { useMemo } from "react";
import { isHqBranch } from "@/lib/branch/isHqBranch";
import { hasPermission as checkClientPermission } from "@/utils/permissions/clientPermissions";

// ─────────────────────────────────────────────
// 권한 판정 훅 (viewPermissions 코어 기반)
// master/admin은 모든 권한 프리패스
// ─────────────────────────────────────────────
export function usePermissionGuard(appUser: any) {
  const hasPermission = (permissionType: string): boolean => {
    if (!appUser) return false;
    if (appUser.role === "master" || appUser.role === "admin") return true;

    const matrix = appUser.rankPermissionMatrix ?? null;

    switch (permissionType) {
      case "warehouse":
        return checkClientPermission(appUser, "canViewWarehouse", matrix);
      case "finance":
        return checkClientPermission(appUser, "canViewFinance", matrix);
      case "payroll":
        return appUser.custom_permissions?.canViewAllPayroll === true; // 극비: 명시적 true만 허용
      case "hr":
        return checkClientPermission(appUser, "canViewHR", matrix);
      case "sales":
        return checkClientPermission(appUser, "canViewSales", matrix);
      case "production":
        return checkClientPermission(appUser, "canViewProduction", matrix);
      case "client":
        return (
          checkClientPermission(appUser, "canViewSales", matrix) ||
          checkClientPermission(appUser, "canViewFinance", matrix)
        );
      default:
        return false;
    }
  };

  // 본사(HQ) 전지점 통합 조회 권한 — master, admin, HQ 소속 또는 canViewAllBranches 보유자
  const isHQAuth = useMemo(() => {
    if (!appUser) return false;
    return (
      appUser.role === "master" ||
      appUser.role === "admin" ||
      isHqBranch(appUser.branch) ||
      appUser.custom_permissions?.canViewAllBranches === true
    );
  }, [appUser]);

  return { hasPermission, isHQAuth };
}
