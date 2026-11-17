import { describe, expect, it, vi } from 'vitest';
import {
  toCalculatorCoupon,
  redeemCoupon,
  evaluateCoupon,
  restoreCoupon,
  type Db,
  type PlatformCouponRow,
} from './couponStore';

describe('couponStore 단위 시험', () => {
  const baseRow: PlatformCouponRow = {
    id: 'c-1',
    code: 'TEST',
    discount_type: 'FIXED_AMOUNT',
    discount_amount_krw: 5000,
    discount_rate: 0,
    applies: 'FIRST',
    modules: [],
    max_uses: 10,
    current_uses: 0,
    per_company_limit: 1,
    valid_from: '2026-01-01T00:00:00Z',
    valid_to: '2026-12-31T23:59:59Z',
    status: 'ACTIVE',
  };

  it('U1 toCalculatorCoupon: 정액은 AMOUNT 와 원 금액, 정률은 PERCENT 와 비율', () => {
    const fixed = toCalculatorCoupon({ ...baseRow, discount_type: 'FIXED_AMOUNT', discount_amount_krw: 5000 });
    expect(fixed.type).toBe('AMOUNT');
    expect(fixed.value).toBe(5000);

    const percent = toCalculatorCoupon({
      ...baseRow,
      discount_type: 'PERCENTAGE',
      discount_rate: 12.5,
      discount_amount_krw: 0,
    });
    expect(percent.type).toBe('PERCENT');
    expect(percent.value).toBe(12.5);
  });

  it('U2 toCalculatorCoupon: max_uses null 은 0(무제한), DISABLED 는 active=false', () => {
    const res = toCalculatorCoupon({ ...baseRow, max_uses: null, status: 'DISABLED' });
    expect(res.max_redemptions).toBe(0);
    expect(res.active).toBe(false);
  });

  it('U3 redeemCoupon: 금액을 문자열로 넘기고 snake 결과를 camel 로 바꾼다', async () => {
    const mockQuery = vi.fn().mockResolvedValue({
      rows: [{ r: { ok: true, already_redeemed: false, redemption_id: 'r1', status: 'ACTIVE' } }],
    });
    const fakeDb = { query: mockQuery } as unknown as Db;

    const res = await redeemCoupon(fakeDb, {
      couponId: 'cid',
      invoiceId: 'iid',
      paymentId: 'pid',
      discountKrw: 20000,
      originalKrw: 100000,
      finalKrw: 80000,
    });

    expect(mockQuery).toHaveBeenCalledWith(
      'SELECT app.coupon_redeem($1::uuid, $2::uuid, $3::uuid, $4::bigint, $5::bigint, $6::bigint) AS r',
      ['cid', 'iid', 'pid', '20000', '100000', '80000']
    );
    expect(res).toEqual({
      ok: true,
      alreadyRedeemed: false,
      redemptionId: 'r1',
      status: 'ACTIVE',
    });
  });

  it('U4 redeemCoupon: 안전 정수가 아닌 금액은 SQL 을 부르지 않는다', async () => {
    const mockQuery = vi.fn();
    const fakeDb = { query: mockQuery } as unknown as Db;

    const res = await redeemCoupon(fakeDb, {
      couponId: 'cid',
      invoiceId: 'iid',
      paymentId: 'pid',
      discountKrw: 1.5,
      originalKrw: 100000,
      finalKrw: 99998.5,
    });

    expect(mockQuery).not.toHaveBeenCalled();
    expect(res).toEqual({ ok: false, error: 'COUPON_AMOUNT_INVALID' });
  });

  it('U5 evaluateCoupon: 조회 실패는 할인 0, 최종 금액 = 기준 금액', async () => {
    const mockQuery = vi.fn().mockResolvedValue({
      rows: [{ r: { ok: false, error: 'COUPON_NOT_FOUND' } }],
    });
    const fakeDb = { query: mockQuery } as unknown as Db;

    const res = await evaluateCoupon(fakeDb, { code: 'NOPE999', baseAmount: 100000 });
    expect(res).toEqual({
      valid: false,
      errorCode: 'COUPON_NOT_FOUND',
      discountAmount: 0,
      finalAmount: 100000,
    });
  });

  it('U6 restoreCoupon: 실패 코드를 그대로 돌려준다', async () => {
    const mockQuery = vi.fn().mockResolvedValue({
      rows: [{ r: { ok: false, error: 'CONTEXT_REQUIRED' } }],
    });
    const fakeDb = { query: mockQuery } as unknown as Db;

    const res = await restoreCoupon(fakeDb, 'inv-1');
    expect(res).toEqual({ ok: false, error: 'CONTEXT_REQUIRED' });
  });
});
