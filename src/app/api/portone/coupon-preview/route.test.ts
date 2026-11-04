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
        };
      },
      where: () => makeQueryMock(),
    }),
  }),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: async () => ({
    uid: 'user_1',
    userData: { company_code: 'COMP_1', role: 'master' },
  }),
}));

describe('POST /api/portone/coupon-preview', () => {
  beforeEach(() => {
    mockDbStore.clear();
    mockDbStore.set('SystemConfig/Pricing', {
      priceCore: 30000,
      discountCore: 0,
      priceSeatCore: 5000,
    });
    mockDbStore.set('Coupons/WELCOME20', {
      code: 'WELCOME20',
      type: 'PERCENT',
      value: 20,
      active: true,
      max_redemptions: 50,
      redemption_count: 0,
      per_company_limit: 1,
      starts_at: '2026-01-01T00:00:00Z',
      ends_at: '2026-12-31T23:59:59Z',
    });
  });

  it('유효한 쿠폰: 20% 할인 금액 미리보기 성공', async () => {
    const req = new NextRequest('http://localhost:3000/api/portone/coupon-preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        coupon_code: 'WELCOME20',
        selectedModules: { core: true },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.coupon_code).toBe('WELCOME20');
    // 30,000 * 20% = 6,000 discount
    expect(json.discount_amount).toBe(6000);
    expect(json.final_amount).toBe(24000);
  });

  it('쿠폰 코드 미입력 시 400 반환', async () => {
    const req = new NextRequest('http://localhost:3000/api/portone/coupon-preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('COUPON_CODE_REQUIRED');
  });
});
