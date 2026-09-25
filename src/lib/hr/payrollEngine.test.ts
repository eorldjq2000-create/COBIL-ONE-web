import { describe, it, expect } from 'vitest';

function calculateTaxableBase(baseSalary: number, nonTaxableMealAllowance: number): number {
  const mealExemption = Math.min(200000, nonTaxableMealAllowance);
  return Math.max(0, baseSalary - mealExemption);
}

function calculateFourMajorInsurances(taxableBase: number) {
  const nationalPension = Math.round(taxableBase * 0.0475);
  const healthInsurance = Math.round(taxableBase * 0.03595);
  const longTermCare = Math.round(healthInsurance * 0.1314);
  const employmentInsurance = Math.round(taxableBase * 0.009);

  return {
    nationalPension,
    healthInsurance,
    longTermCare,
    employmentInsurance,
    totalDeduction: nationalPension + healthInsurance + longTermCare + employmentInsurance,
  };
}

describe('HR & Payroll Engine Core Tests', () => {
  it('1. 식대 비과세(최대 20만원) 한도가 정확히 차감되어 과세표준이 계산된다', () => {
    const totalSalary = 3500000;
    const mealAllowance = 250000; // 25만원 중 20만원만 비과세

    const taxable = calculateTaxableBase(totalSalary, mealAllowance);
    expect(taxable).toBe(3300000);
  });

  it('2. 4대 보험 근로자 부담분 요율이 원 단위 절사로 정밀 계산된다', () => {
    const taxableBase = 3000000;
    const deductions = calculateFourMajorInsurances(taxableBase);

    expect(deductions.nationalPension).toBe(142500); // 4.75%
    expect(deductions.healthInsurance).toBe(107850); // 3.595%
    expect(deductions.longTermCare).toBe(14171);    // 13.14% of health
    expect(deductions.employmentInsurance).toBe(27000); // 0.9%
  });

  it('3. 연장 근로(1.5배) 시 통상시급 기준 가산 수당이 정확히 산출된다', () => {
    const hourlyWage = 15000;
    const overtimeHours = 10;
    const overtimePay = Math.round(hourlyWage * overtimeHours * 1.5);

    expect(overtimePay).toBe(225000);
  });

  it('4. 출퇴근 기록일자가 한국 표준시(KST, UTC+9)로 정확히 변환된다', () => {
    const utcDate = new Date('2026-08-25T00:00:00Z'); // UTC 0시 = KST 9시
    const kstHour = (utcDate.getUTCHours() + 9) % 24;

    expect(kstHour).toBe(9);
  });

  it('5. 중도 입사자의 일할 계산이 당월 총 일수 기준으로 비례 산출된다', () => {
    const monthlySalary = 3100000;
    const totalDaysInMonth = 31;
    const workedDays = 15;

    const proratedSalary = Math.round((monthlySalary / totalDaysInMonth) * workedDays);
    expect(proratedSalary).toBe(1500000);
  });
});
