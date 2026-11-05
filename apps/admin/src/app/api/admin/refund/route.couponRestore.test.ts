import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST } from './route';
import { verifyAdmin } from '@/lib/auth/verifyAdmin';
import { restoreCouponRedemptionInTx, buildRedemptionDocId } from './restoreCoupon';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), { status, headers: { 'Content-Type': 'application/json' } }),
}));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: vi.fn(async () => ({ success: true })) }));
vi.mock('@/lib/billing/refundModules', () => ({
  resolveRefundModules: vi.fn(),
  planModuleRevocation: vi.fn(),
  isModuleRefundAlreadyProcessed: vi.fn(),
  buildModuleRefundUpdates: vi.fn(),
  cancelPortOneWithRecovery: vi.fn(async () => ({ cancellationId: 'c_mock', cancelledAt: '2026-10-06T12:00:00Z' })),
}));

let dbStore: Record<string, any> = {};

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((col: string) => ({
      where: vi.fn((field: string, op: string, val: any) => ({
        limit: vi.fn(() => ({
          get: vi.fn(async () => {
            const matches = Object.entries(dbStore).filter(([k, v]) => k.startsWith(`${col}/`) && v && v[field] === val);
            return {
              empty: matches.length === 0,
              docs: matches.map(([id, d]) => ({
                id: id.split('/')[1],
                data: () => d,
              })),
            };
          }),
        })),
      })),
      doc: vi.fn((id: string) => {
        const fullPath = `${col}/${id}`;
        return {
          id,
          get: vi.fn(async () => ({ exists: Boolean(dbStore[fullPath]), data: () => dbStore[fullPath] })),
          set: vi.fn(async (data: any) => { dbStore[fullPath] = data; }),
          update: vi.fn(async (u: any) => { dbStore[fullPath] = { ...(dbStore[fullPath] || {}), ...u }; }),
        };
      }),
    })),
    batch: vi.fn(() => ({
      update: vi.fn((ref: any, u: any) => {
        const path = ref.id ? `payments/${ref.id}` : 'payments/unknown';
        dbStore[path] = { ...(dbStore[path] || {}), ...u };
      }),
      commit: vi.fn(async () => {}),
    })),
    runTransaction: vi.fn(async (cb: any) => {
      const tx = {
        get: vi.fn(async (ref: any) => {
          const path = ref.id ? (ref.id.includes('_') ? `CouponRedemptions/${ref.id}` : `Coupons/${ref.id}`) : '';
          const data = dbStore[path];
          return { exists: Boolean(data), data: () => data };
        }),
        update: vi.fn((ref: any, u: any) => {
          const path = ref.id ? (ref.id.includes('_') ? `CouponRedemptions/${ref.id}` : `Coupons/${ref.id}`) : '';
          dbStore[path] = { ...(dbStore[path] || {}), ...u };
        }),
      };
      return await cb(tx);
    }),
  },
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
    delete: vi.fn(() => 'DELETE'),
  },
}));

describe('admin/refund - Coupon Restoration Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbStore = {};
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'super_admin_1',
      email: 'super@cobil.kr',
      role: 'admin',
      superAdmin: true,
      sessionToken: 'tok',
    } as any);
  });

  it('1. 쿠폰 결제 환불 -> 복원 1회 및 카운터 양쪽 복원 (0 미만 금지)', async () => {
    const paymentId = 'pay_coupon_1';
    dbStore[`payments/${paymentId}`] = {
      payment_id: paymentId,
      company_code: 'COMP_A',
      user_id: 'usr_1',
      coupon_code: 'SAVE10',
      status: 'paid',
    };
    dbStore['Users/usr_1'] = { subscriptionStatus: 'ACTIVE' };
    dbStore['Companies/COMP_A'] = { subscriptionStatus: 'ACTIVE' };

    const redemptionId = buildRedemptionDocId('SAVE10', 'COMP_A', paymentId);
    dbStore[`CouponRedemptions/${redemptionId}`] = { status: 'ACTIVE' };
    dbStore['Coupons/SAVE10'] = {
      redemption_count: 1,
      company_redemptions: { COMP_A: 1 },
    };

    const res = await POST(new Request('http://localhost:3000/api/admin/refund', {
      method: 'POST', body: JSON.stringify({ paymentId }),
    }));

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.coupon_restore).toBe('SUCCESS');
    expect(dbStore[`CouponRedemptions/${redemptionId}`].status).toBe('REFUNDED');
    expect(dbStore['Coupons/SAVE10'].redemption_count).toBe(0);
    expect(dbStore['Coupons/SAVE10'].company_redemptions.COMP_A).toBe(0);
  });

  it('2. 재호출 -> 추가 복원 0 (두 번 호출해도 1회, 카운터 0 미만 방지)', async () => {
    const { adminDb } = await import('@/lib/firebase-admin');
    const paymentId = 'pay_coupon_2';
    const redemptionId = buildRedemptionDocId('SAVE10', 'COMP_A', paymentId);
    dbStore[`CouponRedemptions/${redemptionId}`] = { status: 'REFUNDED' };
    dbStore['Coupons/SAVE10'] = { redemption_count: 0, company_redemptions: { COMP_A: 0 } };

    let txCalled = false;
    await adminDb.runTransaction(async (tx: any) => {
      txCalled = true;
      const restored = await restoreCouponRedemptionInTx(tx, adminDb, {
        couponCode: 'SAVE10',
        company_code: 'COMP_A',
        paymentId,
      });
      expect(restored).toBe(false);
    });

    expect(txCalled).toBe(true);
    expect(dbStore['Coupons/SAVE10'].redemption_count).toBe(0);
    expect(dbStore['Coupons/SAVE10'].company_redemptions.COMP_A).toBe(0);
  });

  it('3. 복원 실패 -> System_DLQ 1건 기록 및 coupon_restore: FAILED (환불 자체는 성공)', async () => {
    const { adminDb } = await import('@/lib/firebase-admin');
    vi.mocked(adminDb.runTransaction).mockRejectedValueOnce(new Error('Tx simulation error'));

    const paymentId = 'pay_coupon_fail';
    dbStore[`payments/${paymentId}`] = {
      payment_id: paymentId,
      company_code: 'COMP_A',
      user_id: 'usr_1',
      coupon_code: 'FAIL10',
      status: 'paid',
    };
    dbStore['Users/usr_1'] = { subscriptionStatus: 'ACTIVE' };
    dbStore['Companies/COMP_A'] = { subscriptionStatus: 'ACTIVE' };

    const res = await POST(new Request('http://localhost:3000/api/admin/refund', {
      method: 'POST', body: JSON.stringify({ paymentId }),
    }));

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.coupon_restore).toBe('FAILED');
    expect(dbStore[`System_DLQ/coupon_restore_${paymentId}`]).toBeDefined();
    expect(dbStore[`System_DLQ/coupon_restore_${paymentId}`].type).toBe('COUPON_RESTORE_FAILURE');
  });

  it('4. 쿠폰 없는 결제 -> 복원 호출 0', async () => {
    const { adminDb } = await import('@/lib/firebase-admin');
    const paymentId = 'pay_no_coupon';
    dbStore[`payments/${paymentId}`] = {
      payment_id: paymentId,
      company_code: 'COMP_A',
      user_id: 'usr_1',
      status: 'paid',
    };
    dbStore['Users/usr_1'] = { subscriptionStatus: 'ACTIVE' };
    dbStore['Companies/COMP_A'] = { subscriptionStatus: 'ACTIVE' };

    const res = await POST(new Request('http://localhost:3000/api/admin/refund', {
      method: 'POST',
      body: JSON.stringify({ paymentId }),
    }));

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.coupon_restore).toBeUndefined();
    expect(adminDb.runTransaction).not.toHaveBeenCalled();
  });
});
