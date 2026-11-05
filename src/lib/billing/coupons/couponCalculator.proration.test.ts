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

describe('couponCalculator proration and scope tests (변형: 범위·비범위 × 일할·전액 × 정률·정액)', () => {
  it('1. 범위 × 일할 × 정률: finance 3만인데 일할 1만 청구 시 20%는 6천이 아니라 2천 할인', () => {
    const coupon: Coupon = { ...baseCoupon, type: 'PERCENT', value: 20, modules: ['finance'] };
    const res = calculateCouponDiscount({
      coupon,
      baseAmount: 10000,
      selectedModules: { finance: true },
      modulePrices: { finance: 30000 },
    });
    expect(res.valid).toBe(true);
    expect(res.discountAmount).toBe(2000);
    expect(res.finalAmount).toBe(8000);
  });

  it('2. 범위 × 일할 × 정률 (다중 모듈 8만 중 일할 1.6만): 6천 과대할인으로 인한 거부 방지', () => {
    const coupon: Coupon = { ...baseCoupon, type: 'PERCENT', value: 20, modules: ['finance'] };
    const res = calculateCouponDiscount({
      coupon,
      baseAmount: 16000,
      selectedModules: { core: true, finance: true, scm: true },
      modulePrices: { core: 10000, finance: 30000, scm: 40000 }, // 총 80,000, 비율 0.2
    });
    // finance 30,000 * 0.2 = 6,000 축소. 20% = 1,200원
    expect(res.valid).toBe(true);
    expect(res.discountAmount).toBe(1200);
    expect(res.finalAmount).toBe(14800);
  });

  it('3. 범위 × 전액 × 정률: finance 3만 전액 청구 시 20%는 6천 할인', () => {
    const coupon: Coupon = { ...baseCoupon, type: 'PERCENT', value: 20, modules: ['finance'] };
    const res = calculateCouponDiscount({
      coupon,
      baseAmount: 30000,
      selectedModules: { finance: true },
      modulePrices: { finance: 30000 },
    });
    expect(res.valid).toBe(true);
    expect(res.discountAmount).toBe(6000);
    expect(res.finalAmount).toBe(24000);
  });

  it('4. 비범위 × 일할 × 정률: 청구 1만 시 20% = 2천 할인', () => {
    const coupon: Coupon = { ...baseCoupon, type: 'PERCENT', value: 20 };
    const res = calculateCouponDiscount({
      coupon,
      baseAmount: 10000,
      selectedModules: { finance: true },
      modulePrices: { finance: 30000 },
    });
    expect(res.valid).toBe(true);
    expect(res.discountAmount).toBe(2000);
    expect(res.finalAmount).toBe(8000);
  });

  it('5. 비범위 × 전액 × 정률: 청구 3만 시 20% = 6천 할인', () => {
    const coupon: Coupon = { ...baseCoupon, type: 'PERCENT', value: 20 };
    const res = calculateCouponDiscount({
      coupon,
      baseAmount: 30000,
      selectedModules: { finance: true },
      modulePrices: { finance: 30000 },
    });
    expect(res.valid).toBe(true);
    expect(res.discountAmount).toBe(6000);
    expect(res.finalAmount).toBe(24000);
  });

  it('6. 범위 × 일할 × 정액: finance 3만 중 일할 4000원 청구 시 3천원 정액 쿠폰 적용', () => {
    const coupon: Coupon = { ...baseCoupon, type: 'AMOUNT', value: 3000, modules: ['finance'] };
    const res = calculateCouponDiscount({
      coupon,
      baseAmount: 4000,
      selectedModules: { finance: true },
      modulePrices: { finance: 30000 },
    });
    expect(res.valid).toBe(true);
    expect(res.discountAmount).toBe(3000);
    expect(res.finalAmount).toBe(1000);
  });

  it('7. 범위 × 전액 × 정액: finance 3만 전액 청구 시 5천원 정액 할인', () => {
    const coupon: Coupon = { ...baseCoupon, type: 'AMOUNT', value: 5000, modules: ['finance'] };
    const res = calculateCouponDiscount({
      coupon,
      baseAmount: 30000,
      selectedModules: { finance: true },
      modulePrices: { finance: 30000 },
    });
    expect(res.valid).toBe(true);
    expect(res.discountAmount).toBe(5000);
    expect(res.finalAmount).toBe(25000);
  });

  it('8. 비범위 × 일할 × 정액: 청구 1만 시 5천원 정액 할인', () => {
    const coupon: Coupon = { ...baseCoupon, type: 'AMOUNT', value: 5000 };
    const res = calculateCouponDiscount({
      coupon,
      baseAmount: 10000,
      selectedModules: { finance: true },
      modulePrices: { finance: 30000 },
    });
    expect(res.valid).toBe(true);
    expect(res.discountAmount).toBe(5000);
    expect(res.finalAmount).toBe(5000);
  });

  it('9. 비범위 × 전액 × 정액: 청구 3만 시 5천원 정액 할인', () => {
    const coupon: Coupon = { ...baseCoupon, type: 'AMOUNT', value: 5000 };
    const res = calculateCouponDiscount({
      coupon,
      baseAmount: 30000,
      selectedModules: { finance: true },
      modulePrices: { finance: 30000 },
    });
    expect(res.valid).toBe(true);
    expect(res.discountAmount).toBe(5000);
    expect(res.finalAmount).toBe(25000);
  });
});
