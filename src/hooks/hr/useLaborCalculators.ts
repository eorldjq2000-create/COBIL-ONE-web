import { useState, useCallback } from 'react';

export interface Weekly52Result {
  totalHours: number;
  isCompliant: boolean;
  overtimeExceededHours: number;
  status: 'NORMAL' | 'WARNING' | 'VIOLATION';
  message: string;
}

export interface SeveranceCalcResult {
  serviceDays: number;
  serviceYears: number;
  averageDailyWage: number;
  severancePay: number;
}

export interface AnnualLeaveResult {
  unusedDays: number;
  dailyOrdinaryWage: number;
  allowanceAmount: number;
}

export function useLaborCalculators() {
  const [weeklyResult, setWeeklyResult] = useState<Weekly52Result | null>(null);
  const [weeklyLoading, setWeeklyLoading] = useState(false);
  const [weeklyError, setWeeklyError] = useState<string | null>(null);

  const [severanceResult, setSeveranceResult] = useState<SeveranceCalcResult | null>(null);
  const [severanceLoading, setSeveranceLoading] = useState(false);
  const [severanceError, setSeveranceError] = useState<string | null>(null);

  const [annualResult, setAnnualResult] = useState<AnnualLeaveResult | null>(null);
  const [annualLoading, setAnnualLoading] = useState(false);
  const [annualError, setAnnualError] = useState<string | null>(null);

  const calculateWeekly52 = useCallback(async (params: {
    regularHours: number;
    overtimeHours: number;
    nightHours: number;
    holidayHours: number;
  }) => {
    setWeeklyLoading(true);
    setWeeklyError(null);
    try {
      const res = await fetch('/api/hr/labor-compliance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'WEEKLY_52_HOURS', payload: params }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '주 52시간 계산 실패');
      setWeeklyResult(data.data);
    } catch (err: unknown) {
      setWeeklyError(err instanceof Error ? err.message : '오류 발생');
    } finally {
      setWeeklyLoading(false);
    }
  }, []);

  const calculateSeverance = useCallback(async (params: {
    joinDate: string;
    retireDate: string;
    recent3MonthsTotalWages: number;
  }) => {
    setSeveranceLoading(true);
    setSeveranceError(null);
    try {
      const res = await fetch('/api/hr/labor-compliance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'SEVERANCE', payload: params }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '퇴직금 계산 실패');
      setSeveranceResult(data.data);
    } catch (err: unknown) {
      setSeveranceError(err instanceof Error ? err.message : '오류 발생');
    } finally {
      setSeveranceLoading(false);
    }
  }, []);

  const calculateAnnualLeave = useCallback(async (params: {
    unusedDays: number;
    monthlyOrdinarySalary: number;
  }) => {
    setAnnualLoading(true);
    setAnnualError(null);
    try {
      const res = await fetch('/api/hr/labor-compliance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'ANNUAL_LEAVE', payload: params }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '연차수당 계산 실패');
      setAnnualResult(data.data);
    } catch (err: unknown) {
      setAnnualError(err instanceof Error ? err.message : '오류 발생');
    } finally {
      setAnnualLoading(false);
    }
  }, []);

  return {
    weeklyResult,
    weeklyLoading,
    weeklyError,
    calculateWeekly52,
    severanceResult,
    severanceLoading,
    severanceError,
    calculateSeverance,
    annualResult,
    annualLoading,
    annualError,
    calculateAnnualLeave,
  };
}
