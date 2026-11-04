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

  it('ADDON-1: 연동 옵션(홈택스, 은행 계좌 수량) 갱신 금액 합산 검증', () => {
    const companyData = {
      activeModules: {
        core: { status: 'ACTIVE' },
        finance: { status: 'ACTIVE' },
        addon_hometax: { status: 'ACTIVE', qty: 1 },
        addon_bank: { status: 'ACTIVE', qty: 3 },
      },
      moduleSeats: {},
    };
    const pricingCfg = {
      priceCore: 10000,
      discountCore: 0,
      priceFinance: 30000,
      discountFinance: 0,
      addon_hometax_monthly: 40000,
      addon_bank_monthly_per_account: 7000,
    };

    // 모듈 2개: 10,000 + 30,000 = 40,000 (할인 0%)
    // 홈택스: 40,000 * 1 = 40,000
    // 은행: 7,000 * 3 = 21,000
    // 합계: 40,000 + 40,000 + 21,000 = 101,000
    const price = calculateExpectedRenewalAmount(companyData, pricingCfg);
    expect(price).toBe(101000);
  });

  it('ADDON-1: 요금표에 옵션 설정이 없으면 카탈로그 기본값으로 폴백', () => {
    const companyData = {
      activeModules: {
        core: { status: 'ACTIVE' },
        addon_hometax: { status: 'ACTIVE' },
        addon_bank: { status: 'ACTIVE', qty: 2 },
      },
      moduleSeats: {},
    };
    const pricingCfg = {
      priceCore: 10000,
      discountCore: 0,
    };
    // 코어 10,000 + 홈택스 기본 40,000 + 은행 기본 7,000 * 2 = 64,000
    const price = calculateExpectedRenewalAmount(companyData, pricingCfg);
    expect(price).toBe(64000);
  });
});
