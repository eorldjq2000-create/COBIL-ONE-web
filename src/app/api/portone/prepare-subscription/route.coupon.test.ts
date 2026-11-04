import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';

const mockDbStore = new Map<string, any>();

function makeQueryMock() {
  const q: any = {
    where: () => q,
    limit: () => q,
    orderBy: () => q,
    get: async () => ({ docs: [], empty: true }),
  };
  return q;
}

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
    collection: (col: string) => ({
      doc: (id: string) => {
        const path = `${col}/${id}`;
        return {
          id,
          path,
          get: async () => ({
            exists: mockDbStore.has(path),
            id,
            data: () => mockDbStore.get(path),
          }),
          collection: () => makeQueryMock(),
        };
      },
      where: () => makeQueryMock(),
    }),
    runTransaction: async (cb: any) => {
      const tx = {
        get: async (ref: any) => ref.get(),
        create: (ref: any, data: any) => mockDbStore.set(ref.path, data),
        update: (ref: any, data: any) => mockDbStore.set(ref.path, { ...(mockDbStore.get(ref.path) || {}), ...data }),
        set: (ref: any, data: any) => mockDbStore.set(ref.path, data),
      };
      return cb(tx);
    },
  }),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: async () => ({
    uid: 'master_user',
    userData: { company_code: 'TEST_COMP', role: 'master', status: 'ACTIVE' },
  }),
}));

describe('POST /api/portone/prepare-subscription coupon integration', () => {
  beforeEach(() => {
    mockDbStore.clear();
    mockDbStore.set('SystemConfig/Pricing', {
      priceCore: 30000,
      discountCore: 0,
      priceSeatCore: 5000,
    });
    mockDbStore.set('Companies/TEST_COMP', {
      company_code: 'TEST_COMP',
      subscriptionStatus: 'TRIAL',
      subscription_revision: 0,
      serviceCredits: 0,
    });
  });

  it('유효한 쿠폰 제공 시: 서버 재계산된 할인 금액이 반영되고 PendingPayments에 저장된다', async () => {
    mockDbStore.set('Coupons/DISCOUNT10', {
      code: 'DISCOUNT10',
      type: 'PERCENT',
      value: 10,
      active: true,
      max_redemptions: 100,
      redemption_count: 0,
      per_company_limit: 1,
      starts_at: '2026-01-01T00:00:00Z',
      ends_at: '2026-12-31T23:59:59Z',
    });

    const req = new NextRequest('http://localhost:3000/api/portone/prepare-subscription', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        selectedModules: { core: true },
        coupon_code: 'DISCOUNT10',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    // 30,000 * 10% = 3,000 discount -> final amount = 27,000
    expect(json.amount).toBe(27000);
    expect(json.coupon_code).toBe('DISCOUNT10');
    expect(json.discount_amount).toBe(3000);

    const pendingDoc = mockDbStore.get(`PendingPayments/${json.paymentId}`);
    expect(pendingDoc).toBeDefined();
    expect(pendingDoc.coupon_code).toBe('DISCOUNT10');
    expect(pendingDoc.discount_amount).toBe(3000);
    expect(pendingDoc.amount).toBe(27000);
    expect(pendingDoc.expected_amount).toBe(27000);
  });

  it('존재하지 않거나 비활성화된 쿠폰: 400 반환', async () => {
    const req = new NextRequest('http://localhost:3000/api/portone/prepare-subscription', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        selectedModules: { core: true },
        coupon_code: 'NON_EXISTENT',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('COUPON_NOT_FOUND');
  });
});
