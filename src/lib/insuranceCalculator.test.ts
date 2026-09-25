import { describe, expect, it } from 'vitest';
import { calculateDeductions } from './insuranceCalculator';

describe('insuranceCalculator', () => {
  it('calculates accurate 4 major insurances and taxes for standard salary in 2026', () => {
    const salary = 3000000;
    const result = calculateDeductions(salary, '2026-03-10');

    expect(result.grossSalary).toBe(3000000);
    // National Pension: 3,000,000 * 4.75% = 142,500
    expect(result.nationalPension).toBe(142500);
    // Health Insurance: floor(3,000,000 * 0.03595 / 10) * 10 = 107,850
    expect(result.healthInsurance).toBe(107850);
    // Long term care: floor(107,850 * 0.1314 / 10) * 10 = 14,170
    expect(result.longTermCare).toBe(14170);
    // Employment insurance: 3,000,000 * 0.9% = 27,000
    expect(result.employmentInsuranceWorker).toBe(27000);
    // Income tax: 3,000,000 (1 person, 간이세액표) = 74,350
    expect(result.incomeTax).toBe(74350);
    // Local tax: floor(74350 * 0.1 / 10) * 10 = 7430
    expect(result.localIncomeTax).toBe(7430);

    expect(result.totalWorkerDeductions).toBe(
      142500 + 107850 + 14170 + 27000 + 74350 + 7430
    );
    expect(result.takeHomePay).toBe(3000000 - result.totalWorkerDeductions);
  });

  it('respects National Pension upper and lower limits (2026 H1: 400k and 6.37M KRW)', () => {
    // Upper limit test (10,000,000 > 6,370,000 in 2026-03-10)
    // 6,370,000 * 4.75% = 302,575 -> 10원 절사 -> 302,570
    const highSalaryResult = calculateDeductions(10000000, '2026-03-10');
    expect(highSalaryResult.nationalPension).toBe(302570);

    // Lower limit test (100,000 < 400,000 in 2026-03-10)
    // 400,000 * 4.75% = 19,000
    const lowSalaryResult = calculateDeductions(100000, '2026-03-10');
    expect(lowSalaryResult.nationalPension).toBe(19000);
  });

  it('respects 2025 rates for historical calculation (2025-12-31)', () => {
    const pastResult = calculateDeductions(3000000, '2025-12-31');
    // 4.5% = 135,000
    expect(pastResult.nationalPension).toBe(135000);
    // 3.545% = 106,350
    expect(pastResult.healthInsurance).toBe(106350);
    // 12.95% = 13,770
    expect(pastResult.longTermCare).toBe(13770);
    // 0.9% = 27,000
    expect(pastResult.employmentInsuranceWorker).toBe(27000);
  });

  it('respects 2026 H2 upper and lower limits (2026-07-01~)', () => {
    // Upper limit: 6,590,000 * 4.75% = 313,025 -> 10원 절사 -> 313,020
    const highSalaryResult = calculateDeductions(10000000, '2026-07-15');
    expect(highSalaryResult.nationalPension).toBe(313020);

    // Lower limit: 410,000 * 4.75% = 19,475 -> 10원 절사 -> 19,470
    const lowSalaryResult = calculateDeductions(100000, '2026-07-15');
    expect(lowSalaryResult.nationalPension).toBe(19470);
  });
});
