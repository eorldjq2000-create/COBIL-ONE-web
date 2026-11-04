import { describe, it, expect } from 'vitest';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { readCouponInTx, writeCouponRedemptionInTx, restoreCouponRedemptionInTx, buildRedemptionDocId } from './couponRedemptionTx';

describe('couponRedemption with strictTx', () => {
  function makeMockDb(initialData: Record<string, any> = {}) {
    const store = new Map<string, any>(Object.entries(initialData));
    const db: any = {
      collection: (colName: string) => ({
        doc: (docId: string) => {
          const path = `${colName}/${docId}`;
          return {
            id: docId,
            path,
            get: async () => ({
              exists: store.has(path),
              id: docId,
              data: () => store.get(path),
            }),
          };
        },
      }),
    };
    const rawTx: any = {
      get: async (ref: any) => ref.get(),
      create: (ref: any, data: any) => store.set(ref.path, data),
      set: (ref: any, data: any, opts?: any) => {
        if (opts?.merge && store.has(ref.path)) {
          store.set(ref.path, { ...store.get(ref.path), ...data });
        } else {
          store.set(ref.path, data);
        }
      },
      update: (ref: any, data: any) => {
        const cur = store.get(ref.path) || {};
        store.set(ref.path, { ...cur, ...data });
      },
    };
    return { db, store, rawTx };
  }

  it('1. strictTx 준수: 읽기가 모든 쓰기 전에 실행되며 결정적 ID로 Redemption 생성', async () => {
    const couponPath = 'Coupons/WELCOME10';
    const initial = {
      [couponPath]: { code: 'WELCOME10', active: true, max_redemptions: 10, redemption_count: 0 },
    };
    const { db, store, rawTx } = makeMockDb(initial);
    const strictTx = createStrictTx(rawTx);

    const pendingData = { coupon_code: 'WELCOME10', discount_amount: 5000, amount: 45000, original_amount: 50000 };
    const couponRead = await readCouponInTx(strictTx, db, pendingData, 'comp_1', 'pay_1');

    expect(couponRead.valid).toBe(true);
    expect(couponRead.alreadyRedeemed).toBe(false);

    const now = new Date('2026-11-04T12:00:00Z');
    writeCouponRedemptionInTx(strictTx, couponRead, {
      company_code: 'comp_1',
      paymentId: 'pay_1',
      uid: 'user_1',
      pendingData,
      now,
    });

    const expectedDocId = buildRedemptionDocId('WELCOME10', 'comp_1', 'pay_1');
    const redemptionData = store.get(`CouponRedemptions/${expectedDocId}`);
    expect(redemptionData).toBeDefined();
    expect(redemptionData.status).toBe('ACTIVE');
    expect(redemptionData.discount_amount).toBe(5000);
    expect(redemptionData.final_amount).toBe(45000);

    const writes = strictTx.getWrites();
    expect(writes.length).toBe(2); // create redemption + update coupon
    expect(strictTx.getHasWritten()).toBe(true);
  });

  it('2. 멱등성: 동일 결제 건 재실행 시 중복 카운트 없이 재사용', async () => {
    const docId = buildRedemptionDocId('WELCOME10', 'comp_1', 'pay_1');
    const initial = {
      'Coupons/WELCOME10': { code: 'WELCOME10', active: true, max_redemptions: 10, redemption_count: 1 },
      [`CouponRedemptions/${docId}`]: { status: 'ACTIVE', coupon_code: 'WELCOME10', payment_id: 'pay_1' },
    };
    const { db, rawTx } = makeMockDb(initial);
    const strictTx = createStrictTx(rawTx);

    const pendingData = { coupon_code: 'WELCOME10', discount_amount: 5000, amount: 45000 };
    const couponRead = await readCouponInTx(strictTx, db, pendingData, 'comp_1', 'pay_1');

    expect(couponRead.valid).toBe(true);
    expect(couponRead.alreadyRedeemed).toBe(true);

    // writeCouponRedemptionInTx should skip
    writeCouponRedemptionInTx(strictTx, couponRead, {
      company_code: 'comp_1',
      paymentId: 'pay_1',
      uid: 'user_1',
      pendingData,
      now: new Date(),
    });
    expect(strictTx.getWrites().length).toBe(0);
  });

  it('3. 동시성 안전: 한도(1건) 소진 시 추가 결제는 한도 초과 거부', async () => {
    const initial = {
      'Coupons/LIMIT1': { code: 'LIMIT1', active: true, max_redemptions: 1, redemption_count: 1 },
    };
    const { db, rawTx } = makeMockDb(initial);
    const strictTx = createStrictTx(rawTx);

    const pendingData = { coupon_code: 'LIMIT1', discount_amount: 5000, amount: 45000 };
    const couponRead = await readCouponInTx(strictTx, db, pendingData, 'comp_2', 'pay_2');

    expect(couponRead.valid).toBe(false);
    expect(couponRead.code).toBe('COUPON_LIMIT_EXCEEDED');
  });

  it('4. 환불 복원: 구독 환불 시 Redemption 상태 REFUNDED 전환 및 쿠폰 카운트 복원', async () => {
    const docId = buildRedemptionDocId('WELCOME10', 'comp_1', 'pay_1');
    const initial = {
      'Coupons/WELCOME10': { code: 'WELCOME10', active: true, max_redemptions: 10, redemption_count: 1 },
      [`CouponRedemptions/${docId}`]: { status: 'ACTIVE', coupon_code: 'WELCOME10', payment_id: 'pay_1' },
    };
    const { db, store, rawTx } = makeMockDb(initial);
    const strictTx = createStrictTx(rawTx);

    const restored = await restoreCouponRedemptionInTx(strictTx, db, {
      couponCode: 'WELCOME10',
      company_code: 'comp_1',
      paymentId: 'pay_1',
    });

    expect(restored).toBe(true);
    const redRecord = store.get(`CouponRedemptions/${docId}`);
    expect(redRecord.status).toBe('REFUNDED');
    expect(strictTx.getWrites().length).toBe(2);
  });

  it('5. 기업당 사용 한도(per_company_limit): 동일 회사가 다른 paymentId로 한도 초과 사용 시 거부', async () => {
    const initial = {
      'Coupons/ONCE_PER_CO': {
        code: 'ONCE_PER_CO',
        active: true,
        max_redemptions: 100,
        redemption_count: 1,
        per_company_limit: 1,
        company_redemptions: { comp_1: 1 },
      },
    };
    const { db, rawTx } = makeMockDb(initial);
    const strictTx = createStrictTx(rawTx);

    const pendingData = { coupon_code: 'ONCE_PER_CO', discount_amount: 5000, amount: 45000 };
    const couponRead = await readCouponInTx(strictTx, db, pendingData, 'comp_1', 'pay_2');

    expect(couponRead.valid).toBe(false);
    expect(couponRead.code).toBe('COUPON_COMPANY_LIMIT_EXCEEDED');
  });
});
