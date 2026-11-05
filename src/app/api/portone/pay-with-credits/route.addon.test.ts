import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createFakeDb } from '@/lib/billing/testing/fakeDb';
import { POST } from './route';

const mocks = vi.hoisted(() => ({ verifyUser: vi.fn(), getAdminDb: vi.fn() }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'SERVER_TIMESTAMP' } }));
const CC = 'COMP-ADDON-CREDIT';

describe('POST /api/portone/pay-with-credits - 부가 옵션 구매', () => {
  let db: ReturnType<typeof createFakeDb>;

  beforeEach(() => {
    vi.clearAllMocks();
    db = createFakeDb({
      [`Companies/${CC}`]: {
        serviceCredits: 100000,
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

  it('부가 옵션(addon_bank) 포함 시 400 Unknown module 에러 없이 성공 결제된다', async () => {
    const req = new NextRequest('http://localhost/api/portone/pay-with-credits', {
      method: 'POST',
      body: JSON.stringify({
        selectedModules: { core: true, addon_bank: true },
        addonQuantities: { addon_bank: 2 },
        idempotencyKey: 'idem-addon-1',
      }),
    });
    const res = await POST(req);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
  });
});
