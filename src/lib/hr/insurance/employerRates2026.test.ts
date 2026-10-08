import { describe, it, expect } from 'vitest';
import { EMPLOYER_RATES_2026 } from './employerRates2026';

describe('employerRates2026 - 2026년도 사업주 요율 상수 검증', () => {
  it('버전 및 미검증 라벨(verified:false)을 갖는다', () => {
    expect(EMPLOYER_RATES_2026.version).toBe('2026.1-draft');
    expect(EMPLOYER_RATES_2026.verified).toBe(false);
    expect(EMPLOYER_RATES_2026.effectiveYear).toBe(2026);
    expect(typeof EMPLOYER_RATES_2026.sourceNote).toBe('string');
  });

  it('법정 요율 값들이 올바르게 정의되어 있다', () => {
    const { rates } = EMPLOYER_RATES_2026;
    expect(rates.pensionRatePercent).toBe(4.75);
    expect(rates.healthRatePercent).toBe(3.595);
    expect(rates.longTermCareRatePercent).toBe(13.14);
    expect(rates.employmentRatePercent).toBe(1.15);
    expect(rates.employmentUnemploymentRatePercent).toBe(0.9);
    expect(rates.employmentStabilizationRatePercent).toBe(0.25);
    expect(rates.industrialRatePercent).toBeNull();
  });
});
