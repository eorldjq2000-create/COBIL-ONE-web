"use client";

import { useCallback } from "react";
import { useHrScope } from "@/hooks/hr/useHrScope";
import { useV2Query } from "@/hooks/v2/useV2Query";
import { v2Fetch } from "@/lib/v2/client";
import { V2Error } from "@/lib/v2/errors";

export interface BucketBalance {
  policy_id: string;
  allocated_hours: number;
  adjusted_hours: number;
  used_hours: number;
  pending_hours: number;
  balance_hours: number;
  available_hours: number;
  period_start: string | null;
  period_end: string | null;
}

export interface GrantView {
  bucket: "MONTHLY" | "ANNUAL";
  grant_date: string;
  expire_date: string;
  hours: number;
  basis: string;
  status: "FINAL" | "PROVISIONAL" | "PROJECTED";
  reason: string | null;
  mismatch: boolean;
}

export interface LeavePolicyOption {
  id: string;
  code: string;
  name: string;
  accrual: string | null;
}

export interface LeaveBalanceView {
  employee_id: string;
  as_of: string;
  today: string;
  mode: "OFF" | "HIRE_DATE" | "FISCAL_JAN1";
  hired_on: string;
  last_day: string | null;
  last_day_source: "CONTRACT" | "TERMINATED_ON" | null;
  contract_expired: boolean;
  mismatch: boolean;
  holidays_unavailable: boolean;
  monthly: BucketBalance | null;
  annual: BucketBalance | null;
  grants: GrantView[];
  policies?: LeavePolicyOption[];
}

export function formatDaysAndHours(hours: number): string {
  const sign = hours < 0 ? "-" : "";
  const absHours = Math.abs(hours);
  const d = Math.floor(absHours / 8);
  const h = absHours % 8;
  if (d === 0 && h === 0) return "0일";
  if (h === 0) return `${sign}${d}일`;
  if (d === 0) return `${sign}${h}시간`;
  return `${sign}${d}일 ${h}시간`;
}

export function formatGrantBasis(basis: string): string {
  switch (basis) {
    case "MONTHLY_ACCRUAL":
      return "매월 개근 (근로기준법 제60조②)";
    case "ANNIVERSARY":
      return "입사 주년 (근로기준법 제60조①)";
    case "FISCAL_PRORATED":
      return "회계연도 재직일수 비례 부여";
    case "FISCAL_ANNUAL":
      return "회계연도 일괄 부여";
    case "LOW_ATTENDANCE_MONTHLY":
      return "출근율 80% 미만 월 개근분";
    default:
      return basis;
  }
}

export function hasProjected(view: LeaveBalanceView, bucket: "MONTHLY" | "ANNUAL"): boolean {
  return view.grants.some((g) => g.bucket === bucket && g.status === "PROJECTED");
}

export function useLeaveBalance(opts: { employeeId?: string; asOf?: string; enabled?: boolean } = {}) {
  const scope = useHrScope();
  const { companyId, branchId, enabled: scopeEnabled } = scope.context;
  const { employeeId, asOf, enabled = true } = opts;

  const load = useCallback(
    (signal: AbortSignal) => {
      const basePath = employeeId ? "/api/v2/hr/leave-balance" : "/api/v2/hr/me/leave-balance";
      const params = new URLSearchParams();
      if (employeeId) params.set("employee_id", employeeId);
      if (asOf) params.set("as_of", asOf);
      const qs = params.toString();
      const path = qs ? `${basePath}?${qs}` : basePath;
      return v2Fetch<LeaveBalanceView>(path, { companyId, branchId, signal });
    },
    [companyId, branchId, employeeId, asOf],
  );

  const query = useV2Query(load, scopeEnabled && enabled);

  let errorCode: string | null = null;
  if (query.error) {
    errorCode = query.error instanceof V2Error ? query.error.code : "NETWORK";
  } else if (scope.error) {
    errorCode = "NETWORK";
  }

  return {
    data: query.data,
    loading: scope.loading || query.loading,
    errorCode,
    refetch: query.refetch,
  };
}
