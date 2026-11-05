import { describe, it, expect, vi, beforeEach } from 'vitest';
import { restoreCouponRedemptionByPaymentId } from './couponRedemptionService';
import { buildRedemptionDocId } from '@/lib/billing/coupons/couponRedemptionTx';

describe('restoreCouponRedemptionByPaymentId', () => {
  let store: Map<string, any>;
  let writes: Array<{ type: string; path: string; data?: any }>;
  let db: any;

  beforeEach(() => {
    store = new Map<string, any>();
    writes = [];

    const makeDocRef = (path: string) => ({
      path,
      id: path.split('/').pop()!,
      get: async () => ({
        exists: store.has(path),
        id: path.split('/').pop()!,
        data: () => store.get(path),
      }),
    });

    const rawTx = {
      get: async (ref: any) => ref.get(),
      update: (ref: any, data: any) => {
        writes.push({ type: 'update', path: ref.path, data });
        const cur = store.get(ref.path) || {};
        store.set(ref.path, { ...cur, ...data });
      },
    };

    db = {
      collection: (col: string) => ({
        doc: (id: string) => makeDocRef(`${col}/${id}`),
        where: () => ({
          limit: () => ({
            get: async () => ({
              empty: true,
              docs: [],
            }),
          }),
        }),
      }),
      runTransaction: async (cb: (tx: any) => Promise<any>) => cb(rawTx),
    };
  });

  it('1. 트랜잭션으로 redemption을 REFUNDED 처리하고 양쪽 카운터를 복원', async () => {
    const paymentId = 'pay_test_1';
    const couponCode = 'DISCOUNT20';
    const companyCode = 'COMP_A';
    const redemptionId = buildRedemptionDocId(couponCode, companyCode, paymentId);

    store.set(`payments/${paymentId}`, {
      coupon_code: couponCode,
      company_code: companyCode,
      amount: 40000,
    });
    store.set(`Coupons/${couponCode}`, {
      code: couponCode,
      redemption_count: 5,
      company_redemptions: { [companyCode]: 2 },
    });
    store.set(`CouponRedemptions/${redemptionId}`, {
      status: 'ACTIVE',
      coupon_code: couponCode,
      company_code: companyCode,
      payment_id: paymentId,
    });

    const res = await restoreCouponRedemptionByPaymentId(db, paymentId);
    expect(res).toBe(true);

    const redDoc = store.get(`CouponRedemptions/${redemptionId}`);
    expect(redDoc.status).toBe('REFUNDED');

    const couponDoc = store.get(`Coupons/${couponCode}`);
    expect(couponDoc.redemption_count).toBe(4);
    expect(couponDoc[`company_redemptions.${companyCode}`]).toBe(1);
  });

  it('2. 0 미만 금지: 카운터가 0이거나 미설정이어도 음수가 되지 않음 (0 유지)', async () => {
    const paymentId = 'pay_zero';
    const couponCode = 'ZERO_TEST';
    const companyCode = 'COMP_ZERO';
    const redemptionId = buildRedemptionDocId(couponCode, companyCode, paymentId);

    store.set(`payments/${paymentId}`, {
      coupon_code: couponCode,
      company_code: companyCode,
    });
    store.set(`Coupons/${couponCode}`, {
      code: couponCode,
      redemption_count: 0,
      company_redemptions: {}, // COMP_ZERO count is undefined/0
    });
    store.set(`CouponRedemptions/${redemptionId}`, {
      status: 'ACTIVE',
      coupon_code: couponCode,
      company_code: companyCode,
      payment_id: paymentId,
    });

    const res = await restoreCouponRedemptionByPaymentId(db, paymentId);
    expect(res).toBe(true);

    const couponDoc = store.get(`Coupons/${couponCode}`);
    expect(couponDoc.redemption_count).toBe(0);
    expect(couponDoc[`company_redemptions.${companyCode}`]).toBe(0);
  });

  it('3. 두 번 호출해도 1회만 복원 (멱등성: 두 번째 호출은 false 및 0 write)', async () => {
    const paymentId = 'pay_idemp';
    const couponCode = 'IDEMP_TEST';
    const companyCode = 'COMP_IDEMP';
    const redemptionId = buildRedemptionDocId(couponCode, companyCode, paymentId);

    store.set(`payments/${paymentId}`, {
      coupon_code: couponCode,
      company_code: companyCode,
    });
    store.set(`Coupons/${couponCode}`, {
      code: couponCode,
      redemption_count: 3,
      company_redemptions: { [companyCode]: 1 },
    });
    store.set(`CouponRedemptions/${redemptionId}`, {
      status: 'ACTIVE',
      coupon_code: couponCode,
      company_code: companyCode,
      payment_id: paymentId,
    });

    const first = await restoreCouponRedemptionByPaymentId(db, paymentId);
    expect(first).toBe(true);
    const writesAfterFirst = writes.length;
    expect(writesAfterFirst).toBeGreaterThan(0);

    const second = await restoreCouponRedemptionByPaymentId(db, paymentId);
    expect(second).toBe(false);
    expect(writes.length).toBe(writesAfterFirst); // No new writes
  });

  it('4. 결제 문서 부존재 또는 쿠폰 없는 결제는 false 반환', async () => {
    const res1 = await restoreCouponRedemptionByPaymentId(db, 'non_existent_pay');
    expect(res1).toBe(false);

    store.set('payments/no_coupon', { company_code: 'COMP_1' });
    const res2 = await restoreCouponRedemptionByPaymentId(db, 'no_coupon');
    expect(res2).toBe(false);
  });
});
