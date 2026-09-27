import { describe, expect, it } from 'vitest';
import { freelancerWithholding, ALBA_INSURANCE_TAX_TYPES } from './withholding';

describe('withholding - freelancerWithholding (3.3% 사업소득 원천징수)', () => {
  it('1,100,000 → incomeTax 33,000, localTax 3,300', () => {
    const result = freelancerWithholding(1100000);
    expect(result.incomeTax).toBe(33000);
    expect(result.localTax).toBe(3300);
  });

  it('123,456 → incomeTax 3,700, localTax 370', () => {
    const result = freelancerWithholding(123456);
    expect(result.incomeTax).toBe(3700);
    expect(result.localTax).toBe(370);
  });

  it('0 → 0 / 0', () => {
    const result = freelancerWithholding(0);
    expect(result.incomeTax).toBe(0);
    expect(result.localTax).toBe(0);
  });

  it('음수 (-50,000) 및 NaN → 0 / 0', () => {
    expect(freelancerWithholding(-50000)).toEqual({ incomeTax: 0, localTax: 0 });
    expect(freelancerWithholding(NaN)).toEqual({ incomeTax: 0, localTax: 0 });
  });

  it('ALBA_INSURANCE_TAX_TYPES 집합 정의 확인', () => {
    expect(ALBA_INSURANCE_TAX_TYPES.has('FOUR_INSURANCES')).toBe(true);
    expect(ALBA_INSURANCE_TAX_TYPES.has('PART_TIME_EMPLOYMENT')).toBe(true);
    expect(ALBA_INSURANCE_TAX_TYPES.has('FREELANCER_3_3')).toBe(false);
    expect(ALBA_INSURANCE_TAX_TYPES.has('NONE')).toBe(false);
  });
});
