"use client";

import { useMemo } from "react";
import { isHqBranch } from "@/lib/branch/isHqBranch";

// ─────────────────────────────────────────────
// 권한 판정 훅 (custom_permissions 기반)
// master/admin은 모든 권한 프리패스
// ─────────────────────────────────────────────
export function usePermissionGuard(appUser: any) {
  const hasPermission = (permissionType: string): boolean => {
    if (appUser?.role === "master" || appUser?.role === "admin") return true;
    const perms = appUser?.custom_permissions;
    if (!perms) return false;
    switch (permissionType) {
      case "warehouse":  return perms.canManageWarehouse !== false;
      case "finance":    return perms.canViewExpenses !== false;
      case "payroll":    return perms.canViewAllPayroll === true; // 극비: 명시적 true만 허용
      case "hr":         return perms.canViewHR !== false;
      case "sales":      return perms.canViewSales !== false;
      case "production": return perms.canViewProduction !== false;
      case "client":     return perms.canViewSales !== false || perms.canViewExpenses !== false;
      default:           return false;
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
