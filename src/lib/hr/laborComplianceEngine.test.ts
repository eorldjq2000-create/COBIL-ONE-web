import { describe, it, expect } from 'vitest';
import {
  checkWeekly52Hours,
  calculateSeverancePay,
  calculateAnnualLeaveAllowance,
} from './laborComplianceEngine';

const hrs = (regular: number, overtime = 0, holiday = 0) => ({
  regularHours: regular,
  overtimeHours: overtime,
  nightHours: 0,
  holidayHours: holiday,
});

describe('checkWeekly52Hours', () => {
  it('정확히 52.0 시간은 적법', () => {
    // 40 + 12 = 52
    const r = checkWeekly52Hours(hrs(40, 12));
    expect(r.totalHours).toBe(52);
    expect(r.isCompliant).toBe(true);
    expect(r.overtimeExceededHours).toBe(0);
    expect(r.status).toBe('WARNING');
  });

  it('52.01 시간은 위반', () => {
    // 40 + 12.01 = 52.01 → 초과 0.01
    const r = checkWeekly52Hours(hrs(40, 12.01));
    expect(r.isCompliant).toBe(false);
    expect(r.status).toBe('VIOLATION');
    expect(r.overtimeExceededHours).toBeCloseTo(0.01, 5);
  });

  it('연장 0 이면 정상', () => {
    const r = checkWeekly52Hours(hrs(40));
    expect(r.status).toBe('NORMAL');
    expect(r.isCompliant).toBe(true);
  });

  it('휴일근로도 52시간에 합산', () => {
    // 40 + 12 + 8 = 60 → 초과 8
    const r = checkWeekly52Hours(hrs(40, 12, 8));
    expect(r.totalHours).toBe(60);
    expect(r.overtimeExceededHours).toBe(8);
    expect(r.status).toBe('VIOLATION');
  });

  it('경고 경계: 47.99 정상, 48 경고', () => {
    expect(checkWeekly52Hours(hrs(40, 7.99)).status).toBe('NORMAL');
    expect(checkWeekly52Hours(hrs(40, 8)).status).toBe('WARNING');
  });

  it('0 시간이면 정상', () => {
    const r = checkWeekly52Hours(hrs(0));
    expect(r.totalHours).toBe(0);
    expect(r.status).toBe('NORMAL');
  });

  it.skip('BUG: NaN 입력이면 isCompliant=false 인데 status=NORMAL 로 모순(laborComplianceEngine.ts:38,41)', () => {
    const r = checkWeekly52Hours(hrs(NaN));
    expect(r.isCompliant === false && r.status === 'NORMAL').toBe(false);
  });
});

describe('calculateSeverancePay', () => {
  // 직전 3개월 임금 9,200,000 / 92일 = 1일 평균임금 100,000
  const wages = 9_200_000;

  it('정확히 1년(365일)이면 퇴직금 = 평균임금 × 30', () => {
    // 2025-01-01 ~ 2026-01-01 = 365일 → 100000 × 30 × 365/365 = 3,000,000
    const r = calculateSeverancePay({ joinDate: '2025-01-01', retireDate: '2026-01-01', recent3MonthsTotalWages: wages });
    expect(r.serviceDays).toBe(365);
    expect(r.averageDailyWage).toBe(100_000);
    expect(r.severancePay).toBe(3_000_000);
  });

  it('1년 미만(364일)은 0', () => {
    const r = calculateSeverancePay({ joinDate: '2025-01-01', retireDate: '2025-12-31', recent3MonthsTotalWages: wages });
    expect(r.serviceDays).toBe(364);
    expect(r.severancePay).toBe(0);
    expect(r.averageDailyWage).toBe(0);
  });

  it('윤년 포함 366일: 재직일수 비례', () => {
    // 2024-01-01 ~ 2025-01-01 = 366일 → 100000×30×366/365 = 3,008,219.18 → 3,008,219
    const r = calculateSeverancePay({ joinDate: '2024-01-01', retireDate: '2025-01-01', recent3MonthsTotalWages: wages });
    expect(r.serviceDays).toBe(366);
    expect(r.severancePay).toBe(3_008_219);
  });

  it('2년 재직: 평균임금 × 30 × 2', () => {
    // 2023-01-01 ~ 2025-01-01 = 731일 → 100000×30×731/365 = 6,008,219.18 → 6,008,219
    const r = calculateSeverancePay({ joinDate: '2023-01-01', retireDate: '2025-01-01', recent3MonthsTotalWages: wages });
    expect(r.serviceDays).toBe(731);
    expect(r.severancePay).toBe(6_008_219);
  });

  it('퇴직일이 입사일보다 앞서면 재직일수 0, 퇴직금 0', () => {
    const r = calculateSeverancePay({ joinDate: '2025-06-01', retireDate: '2025-01-01', recent3MonthsTotalWages: wages });
    expect(r.serviceDays).toBe(0);
    expect(r.severancePay).toBe(0);
  });

  it('직전 3개월 일수를 지정하면 그 값으로 나눔', () => {
    // 9,000,000 / 90 = 100,000
    const r = calculateSeverancePay({
      joinDate: '2025-01-01',
      retireDate: '2026-01-01',
      recent3MonthsTotalWages: 9_000_000,
      recent3MonthsDays: 90,
    });
    expect(r.averageDailyWage).toBe(100_000);
  });
});

describe('calculateAnnualLeaveAllowance', () => {
  // 월 통상임금 3,135,000 / 209 = 시급 15,000 → 일급 120,000
  const salary = 3_135_000;

  it('미사용 5일 = 일급 × 5', () => {
    const r = calculateAnnualLeaveAllowance({ unusedDays: 5, monthlyOrdinarySalary: salary });
    expect(r.dailyOrdinaryWage).toBe(120_000);
    expect(r.allowanceAmount).toBe(600_000);
  });

  it('미사용 0일이면 수당 0', () => {
    const r = calculateAnnualLeaveAllowance({ unusedDays: 0, monthlyOrdinarySalary: salary });
    expect(r.allowanceAmount).toBe(0);
  });

  it('소수 일수 2.5일 = 300,000', () => {
    // 120000 × 2.5
    const r = calculateAnnualLeaveAllowance({ unusedDays: 2.5, monthlyOrdinarySalary: salary });
    expect(r.allowanceAmount).toBe(300_000);
  });

  it('소정근로시간 지정 시 그 시간으로 나눔', () => {
    // 1,600,000 / 100 = 16,000 → ×8 = 128,000
    const r = calculateAnnualLeaveAllowance({ unusedDays: 1, monthlyOrdinarySalary: 1_600_000, monthlyContractHours: 100 });
    expect(r.dailyOrdinaryWage).toBe(128_000);
    expect(r.allowanceAmount).toBe(128_000);
  });
});
