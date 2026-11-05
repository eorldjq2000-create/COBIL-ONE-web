import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createFakeDb } from '@/lib/billing/testing/fakeDb';
import { POST } from './route';

const mocks = vi.hoisted(() => ({ verifyUser: vi.fn(), getAdminDb: vi.fn() }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'SERVER_TIMESTAMP' } }));
const CC = 'COMP-ADDON-CREDIT';

describe('POST /api/portone/pay-with-credits - 부가 옵션 차단', () => {
  let db: ReturnType<typeof createFakeDb>;
  const futureDate = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);

  beforeEach(() => {
    vi.clearAllMocks();
    db = createFakeDb({
      [`Companies/${CC}`]: {
        serviceCredits: 0,
        subscription_end_date: futureDate,
        activeModules: { core: { status: 'ACTIVE' }, finance: { status: 'ACTIVE' } },
        subscriptionStatus: 'ACTIVE',
      },
      'Users/user-credit-1': { company_code: CC, role: 'master' },
      'SystemConfig/Pricing': {
        priceCore: 10000,
        addon_bank_monthly_per_account: 7000,
      },
    });
    mocks.verifyUser.mockResolvedValue({ uid: 'user-credit-1', userData: { company_code: CC, role: 'master' } });
    mocks.getAdminDb.mockReturnValue({
      collection: db.collection,
      runTransaction: async (cb: any) => db.runTransaction(cb),
    });
  });

  it('addon_bank:true + addonQuantities:{addon_bank:50}, 크레딧 0, 만료일 있는 회사 -> 400 ADDON_REQUIRES_CARD 및 데이터 불변', async () => {
    const req = new NextRequest('http://localhost/api/portone/pay-with-credits', {
      method: 'POST',
      body: JSON.stringify({
        selectedModules: { core: true, addon_bank: true },
        addonQuantities: { addon_bank: 50 },
        idempotencyKey: 'idem-addon-1',
      }),
    });
    const res = await POST(req);
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.error).toBe('ADDON_REQUIRES_CARD');

    const compDoc = await db.collection('Companies').doc(CC).get();
    expect(compDoc.data()?.serviceCredits).toBe(0);
    expect(compDoc.data()?.activeModules).toEqual({
      core: { status: 'ACTIVE' },
      finance: { status: 'ACTIVE' },
    });
  });

  it('addon_bank:{qty:abc}, 크레딧 0, 만료일 있는 회사 -> 400 ADDON_REQUIRES_CARD 및 데이터 불변', async () => {
    const req = new NextRequest('http://localhost/api/portone/pay-with-credits', {
      method: 'POST',
      body: JSON.stringify({
        selectedModules: { core: true, addon_bank: { qty: 'abc' } },
        idempotencyKey: 'idem-addon-2',
      }),
    });
    const res = await POST(req);
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.error).toBe('ADDON_REQUIRES_CARD');

    const compDoc = await db.collection('Companies').doc(CC).get();
    expect(compDoc.data()?.serviceCredits).toBe(0);
    expect(compDoc.data()?.activeModules).toEqual({
      core: { status: 'ACTIVE' },
      finance: { status: 'ACTIVE' },
    });
  });

  it('ACTIVE 옵션을 보유한 채 비일할 갱신 시 400 ADDON_REQUIRES_CARD', async () => {
    // 만료된 회사(비일할) + ACTIVE 옵션 보유
    const expiredDate = new Date(Date.now() - 1000);
    db = createFakeDb({
      [`Companies/${CC}`]: {
        serviceCredits: 50000,
        subscription_end_date: expiredDate,
        activeModules: {
          core: { status: 'ACTIVE' },
          addon_bank: { status: 'ACTIVE', qty: 2 },
        },
        subscriptionStatus: 'EXPIRED',
      },
      'Users/user-credit-1': { company_code: CC, role: 'master' },
      'SystemConfig/Pricing': {
        priceCore: 10000,
      },
    });
    mocks.getAdminDb.mockReturnValue({
      collection: db.collection,
      runTransaction: async (cb: any) => db.runTransaction(cb),
    });

    const req = new NextRequest('http://localhost/api/portone/pay-with-credits', {
      method: 'POST',
      body: JSON.stringify({
        selectedModules: { core: true },
        idempotencyKey: 'idem-addon-3',
      }),
    });
    const res = await POST(req);
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.error).toBe('ADDON_REQUIRES_CARD');

    const compDoc = await db.collection('Companies').doc(CC).get();
    expect(compDoc.data()?.serviceCredits).toBe(50000);
  });
});
