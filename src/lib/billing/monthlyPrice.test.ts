import { describe, it, expect } from 'vitest';
import { calculateExpectedRenewalAmount } from './monthlyPrice';

describe('calculateExpectedRenewalAmount', () => {
  it('returns 0 if no active modules', () => {
    expect(calculateExpectedRenewalAmount({}, {})).toBe(0);
  });

  it('calculates price correctly with active modules', () => {
    const companyData = {
      activeModules: {
        core: { status: 'ACTIVE' },
      },
      moduleSeats: {
        core: { extra: 2, extraUnitPrice: 100 },
      },
    };
    const pricingCfg = {
      priceCore: 1000,
      discountCore: 0,
      priceSeatCore: 100,
    };
    const price = calculateExpectedRenewalAmount(companyData, pricingCfg);
    expect(price).toBe(1200); // 1000 + 2 * 100
  });
});
