import { describe, expect, it } from 'vitest';
import { calculateDeductions } from './insuranceCalculator';

describe('insuranceCalculator', () => {
  it('calculates accurate 4 major insurances and taxes for standard salary', () => {
    const salary = 3000000;
    const result = calculateDeductions(salary);

    expect(result.grossSalary).toBe(3000000);
    // National Pension: 3,000,000 * 4.5% = 135,000
    expect(result.nationalPension).toBe(135000);
    // Health Insurance: floor(3,000,000 * 0.03545 / 10) * 10 = 106,350
    expect(result.healthInsurance).toBe(106350);
    // Long term care: floor(106,350 * 0.1295 / 10) * 10 = 13,770
    expect(result.longTermCare).toBe(13770);
    // Employment insurance: 3,000,000 * 0.9% = 27,000
    expect(result.employmentInsuranceWorker).toBe(26990);
    // Income tax: 3,000,000 * 2.5% = 75,000
    expect(result.incomeTax).toBe(75000);
    // Local tax: floor(75000 * 0.1) = 7500
    expect(result.localIncomeTax).toBe(7500);

    expect(result.totalWorkerDeductions).toBe(
      135000 + 106350 + 13770 + 26990 + 75000 + 7500
    );
    expect(result.takeHomePay).toBe(3000000 - result.totalWorkerDeductions);
  });

  it('respects National Pension upper and lower limits (390k and 6.17M KRW)', () => {
    // Upper limit test (10,000,000 > 6,170,000)
    const highSalaryResult = calculateDeductions(10000000);
    // 6,170,000 * 4.5% = 277,650
    expect(highSalaryResult.nationalPension).toBe(277650);

    // Lower limit test (100,000 < 390,000)
    const lowSalaryResult = calculateDeductions(100000);
    // 390,000 * 4.5% = 17,550
    expect(lowSalaryResult.nationalPension).toBe(17550);
  });
});
