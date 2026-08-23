import { describe, it, expect } from 'vitest';
import { calculateSeverancePay } from '@/lib/hr/laborComplianceEngine';

describe('HR Severance Pay & Provision Unit Logic', () => {
  it('1년 미만 근속자(300일): 퇴직금 대상 제외 (0원)', () => {
    const result = calculateSeverancePay({
      joinDate: '2025-10-01',
      retireDate: '2026-07-28', // 약 300일
      recent3MonthsTotalWages: 9000000, // 월 300만
      recent3MonthsDays: 92,
    });

    expect(result.serviceDays).toBeLessThan(365);
    expect(result.severancePay).toBe(0);
  });

  it('2년 근속자(730일): 1일 평균임금 10만 원 -> 퇴직금 약 6,000,000원', () => {
    const result = calculateSeverancePay({
      joinDate: '2024-08-01',
      retireDate: '2026-08-01', // 730일 (2년)
      recent3MonthsTotalWages: 9200000, // 1일 평균 100,000원
      recent3MonthsDays: 92,
    });

    expect(result.serviceDays).toBe(730);
    expect(result.averageDailyWage).toBe(100000);
    expect(result.severancePay).toBe(6000000); // 100,000 * 30 * (730 / 365)
  });

  it('전사 충당부채 합산 로직 검증', () => {
    const staff1 = calculateSeverancePay({ joinDate: '2023-01-01', retireDate: '2026-01-01', recent3MonthsTotalWages: 9000000 }); // 3년
    const staff2 = calculateSeverancePay({ joinDate: '2025-06-01', retireDate: '2026-01-01', recent3MonthsTotalWages: 9000000 }); // 1년미만 (0원)
    
    const totalProvision = staff1.severancePay + staff2.severancePay;
    expect(totalProvision).toBe(staff1.severancePay);
    expect(staff2.severancePay).toBe(0);
  });
});
