"use client";

import { LeaveMode, LeaveBucket, LeaveGrant } from "@/lib/hr/leaveEntitlement";

export interface BucketBalance {
  allocated_hours: number;
  adjusted_hours: number;
  used_hours: number;
  pending_hours: number;
  balance_hours: number;
  available_hours: number;
  period_start: string | null;
  period_end: string | null;
}

export interface LeaveBalanceData {
  uid: string;
  company_code: string;
  asOf: string;
  mode: LeaveMode;
  join_date: string | null;
  join_date_missing: boolean;
  annual: BucketBalance;
  monthly: BucketBalance;
  grants: LeaveGrant[];
  hire_date_basis_total?: { annual_days: number; monthly_days: number };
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
    default:
      return basis;
  }
}

export function useLeaveBalance(_targetUid?: string, _asOf?: string) {
  return { balance: null as LeaveBalanceData | null, loading: false,
    error: '연차 잔여 계산 준비 중 · 정책 자원 보강이 필요합니다.',
    refetch: async () => { throw new Error('HR_LEAVE_BALANCE_NOT_AVAILABLE'); } };
}
