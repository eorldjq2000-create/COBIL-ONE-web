export interface Weekly52Result {
  totalHours: number; isCompliant: boolean; overtimeExceededHours: number;
  status: 'NORMAL' | 'WARNING' | 'VIOLATION'; message: string;
}
export interface SeveranceCalcResult { serviceDays: number; serviceYears: number; averageDailyWage: number; severancePay: number }
export interface AnnualLeaveResult { unusedDays: number; dailyOrdinaryWage: number; allowanceAmount: number }
export function useLaborCalculators() {
  const unavailable = async (..._args: unknown[]) => { throw new Error('노무 계산 준비 중 · 정책 확정이 필요합니다.'); };
  return { weeklyResult: null as Weekly52Result | null, weeklyLoading: false, weeklyError: '준비 중',
    severanceResult: null as SeveranceCalcResult | null, severanceLoading: false, severanceError: '준비 중',
    annualResult: null as AnnualLeaveResult | null, annualLoading: false, annualError: '준비 중',
    calculateWeekly52: unavailable, calculateSeverance: unavailable, calculateAnnualLeave: unavailable };
}
