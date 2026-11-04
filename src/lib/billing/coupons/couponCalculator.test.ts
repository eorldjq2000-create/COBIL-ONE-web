import { describe, it, expect } from 'vitest';
import { calculateCouponDiscount, validateCoupon } from './couponCalculator';
import { Coupon } from './types';

describe('couponCalculator unit tests', () => {
  const baseCoupon: Coupon = {
    code: 'TEST10',
    type: 'PERCENT',
    value: 10,
    applies: 'RECURRING',
    max_redemptions: 100,
    redemption_count: 5,
    per_company_limit: 1,
    starts_at: '2026-01-01T00:00:00Z',
    ends_at: '2026-12-31T23:59:59Z',
    active: true,
  };

  it('정률 할인: 원 단위 절사(floor) 및 최종 금액 계산', () => {
    // 33,333 * 15% = 4999.95 -> 4999원 할인
    const res = calculateCouponDiscount({
      coupon: { ...baseCoupon, value: 15 },
      baseAmount: 33333,
      now: new Date('2026-06-01T00:00:00Z'),
    });
    expect(res.valid).toBe(true);
    expect(res.discountAmount).toBe(4999);
    expect(res.finalAmount).toBe(28334);
  });

  it('정액 할인: 정확한 금액 차감', () => {
    const res = calculateCouponDiscount({
      coupon: { ...baseCoupon, type: 'AMOUNT', value: 5000 },
      baseAmount: 50000,
      now: new Date('2026-06-01T00:00:00Z'),
    });
    expect(res.valid).toBe(true);
    expect(res.discountAmount).toBe(5000);
    expect(res.finalAmount).toBe(45000);
  });

  it('0원 이하 결제 금지: 할인이 기본금액 이상이면 에러 반환', () => {
    const res = calculateCouponDiscount({
      coupon: { ...baseCoupon, type: 'AMOUNT', value: 50000 },
      baseAmount: 50000,
      now: new Date('2026-06-01T00:00:00Z'),
    });
    expect(res.valid).toBe(false);
    expect(res.errorCode).toBe('FINAL_AMOUNT_ZERO_OR_LESS');
  });

  it('기간 만료된 쿠폰은 거부된다', () => {
    const res = validateCoupon(
      { ...baseCoupon, ends_at: '2026-05-01T00:00:00Z' },
      { baseAmount: 50000, now: new Date('2026-06-01T00:00:00Z') }
    );
    expect(res.valid).toBe(false);
    expect(res.errorCode).toBe('COUPON_EXPIRED');
  });

  it('아직 시작하지 않은 쿠폰은 거부된다', () => {
    const res = validateCoupon(
      { ...baseCoupon, starts_at: '2026-07-01T00:00:00Z' },
      { baseAmount: 50000, now: new Date('2026-06-01T00:00:00Z') }
    );
    expect(res.valid).toBe(false);
    expect(res.errorCode).toBe('COUPON_NOT_STARTED');
  });

  it('비활성화된 쿠폰은 거부된다', () => {
    const res = validateCoupon(
      { ...baseCoupon, active: false },
      { baseAmount: 50000, now: new Date('2026-06-01T00:00:00Z') }
    );
    expect(res.valid).toBe(false);
    expect(res.errorCode).toBe('COUPON_INACTIVE');
  });

  it('총 발급 수량 초과 시 거부된다', () => {
    const res = validateCoupon(
      { ...baseCoupon, max_redemptions: 10, redemption_count: 10 },
      { baseAmount: 50000, now: new Date('2026-06-01T00:00:00Z') }
    );
    expect(res.valid).toBe(false);
    expect(res.errorCode).toBe('COUPON_MAX_REDEMPTIONS_REACHED');
  });

  it('회사당 사용 한도 초과 시 거부된다', () => {
    const res = validateCoupon(
      { ...baseCoupon, per_company_limit: 1 },
      { baseAmount: 50000, companyRedemptionCount: 1, now: new Date('2026-06-01T00:00:00Z') }
    );
    expect(res.valid).toBe(false);
    expect(res.errorCode).toBe('COUPON_COMPANY_LIMIT_REACHED');
  });

  it('첫 결제 전용 쿠폰: 첫 결제가 아니면 거부된다', () => {
    const res = validateCoupon(
      { ...baseCoupon, applies: 'FIRST' },
      { baseAmount: 50000, isFirstPayment: false, now: new Date('2026-06-01T00:00:00Z') }
    );
    expect(res.valid).toBe(false);
    expect(res.errorCode).toBe('COUPON_FIRST_PAYMENT_ONLY');
  });

  it('대상 모듈 한정 쿠폰: 선택된 모듈 중 대상이 없으면 거부된다', () => {
    const res = validateCoupon(
      { ...baseCoupon, modules: ['finance', 'trade'] },
      {
        baseAmount: 50000,
        selectedModules: { core: true, inventory: true },
        now: new Date('2026-06-01T00:00:00Z'),
      }
    );
    expect(res.valid).toBe(false);
    expect(res.errorCode).toBe('COUPON_MODULE_NOT_ELIGIBLE');
  });

  it('대상 모듈 한정 쿠폰: 대상 모듈이 포함되면 해당 모듈 금액 기준 할인 계산', () => {
    const res = calculateCouponDiscount({
      coupon: { ...baseCoupon, modules: ['finance'], value: 20 },
      baseAmount: 100000,
      selectedModules: { core: true, finance: true },
      modulePrices: { core: 50000, finance: 50000 },
      now: new Date('2026-06-01T00:00:00Z'),
    });
    expect(res.valid).toBe(true);
    // 50,000 * 20% = 10,000
    expect(res.discountAmount).toBe(10000);
    expect(res.finalAmount).toBe(90000);
  });
});
