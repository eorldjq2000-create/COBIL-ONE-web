import { describe, expect, it } from 'vitest';
import { calculateCouponDiscount } from './couponCalculator';
import { Coupon } from './types';

const baseCoupon: Coupon = {
  code: 'TEST_COUPON',
  type: 'PERCENT',
  value: 20,
  applies: 'RECURRING',
  max_redemptions: 100,
  redemption_count: 0,
  per_company_limit: 10,
  starts_at: '2026-01-01',
  ends_at: '2026-12-31',
  active: true,
};

describe('일할 범위 쿠폰 (화면이 실제 보내는 입력: 선택 {core, finance}, finance 신규 일할 15,000)', () => {
  const financeCoupon: Coupon = { ...baseCoupon, code: 'FINANCE20', modules: ['finance'] };
  const coreCoupon: Coupon = { ...baseCoupon, code: 'CORE20', modules: ['core'] };

  const inputCommon = {
    baseAmount: 15000,
    selectedModules: { core: true, finance: true },
    modulePrices: { core: 10000, finance: 30000 },
    activeModules: { core: { status: 'ACTIVE' } },
  };

  it('finance 쿠폰 적용 시 3,000원 할인', () => {
    const res = calculateCouponDiscount({
      ...inputCommon,
      coupon: financeCoupon,
    });
    expect(res.valid).toBe(true);
    expect(res.discountAmount).toBe(3000);
    expect(res.finalAmount).toBe(12000);
  });

  it('core 쿠폰 적용 시 0원 할인 (이번 청구에 core 차액 없음)', () => {
    const res = calculateCouponDiscount({
      ...inputCommon,
      coupon: coreCoupon,
    });
    expect(res.discountAmount).toBe(0);
  });
});
