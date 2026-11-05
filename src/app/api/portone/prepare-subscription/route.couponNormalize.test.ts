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
    uid: 'master_user_enum',
    userData: { company_code: 'TEST_COMP_ENUM', role: 'master', status: 'ACTIVE' },
  }),
}));

describe('prepare-subscription 쿠폰 열거 방지 및 레이트리밋', () => {
  beforeEach(() => {
    mockDbStore.clear();
    mockDbStore.set('Companies/TEST_COMP_ENUM', {
      company_code: 'TEST_COMP_ENUM',
      subscriptionStatus: 'ACTIVE',
      subscription_end_date: new Date(Date.now() + 30 * 86400000),
      activeModules: { core: { status: 'ACTIVE' } },
    });
    mockDbStore.set('SystemConfig/Pricing', { priceCore: 10000 });
  });

  it('존재하지 않는 쿠폰 코드로 요청 시 COUPON_NOT_FOUND 가 아니라 COUPON_INVALID 로 정규화된다', async () => {
    const req = new NextRequest('http://localhost/api/portone/prepare-subscription', {
      method: 'POST',
      body: JSON.stringify({
        selectedModules: { core: true },
        coupon_code: 'NON_EXISTENT_CODE',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('COUPON_INVALID');
    expect(body.message).toBe('유효하지 않거나 만료된 쿠폰입니다.');
  });

  it('만료된 쿠폰 코드로 요청 시 COUPON_EXPIRED 가 아니라 COUPON_INVALID 로 정규화된다', async () => {
    mockDbStore.set('Coupons/EXPIRED_CODE', {
      code: 'EXPIRED_CODE',
      type: 'PERCENT',
      value: 10,
      active: true,
      starts_at: '2020-01-01',
      ends_at: '2020-12-31', // 만료
    });

    const req = new NextRequest('http://localhost/api/portone/prepare-subscription', {
      method: 'POST',
      body: JSON.stringify({
        selectedModules: { core: true },
        coupon_code: 'EXPIRED_CODE',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('COUPON_INVALID');
    expect(body.message).toBe('유효하지 않거나 만료된 쿠폰입니다.');
  });
});
