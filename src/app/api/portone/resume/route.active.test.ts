import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { BILLING_CONSENT_VERSION } from '@/lib/legal/policyVersions';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { delete: () => 'FIELD_DELETE', serverTimestamp: () => 'SERVER_TIMESTAMP' },
}));

import { POST } from './route';

const makeReq = (body: object) =>
  new NextRequest('http://localhost:3000/api/portone/resume', {
    method: 'POST',
    body: JSON.stringify(body),
  });

describe('POST /api/portone/resume — active billing key tests', () => {
  let companyDoc: Record<string, unknown> | null;
  let privateBillingDoc: Record<string, unknown> | null;
  const companyUpdates: Record<string, unknown>[] = [];
  const userUpdates: Record<string, unknown>[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    companyUpdates.length = 0;
    userUpdates.length = 0;
    privateBillingDoc = { billing_key: 'bkey_active_123', status: 'ACTIVE' };

    mocks.verifyUser.mockResolvedValue({
      uid: 'master-1',
      userData: { company_code: 'COMP_A', role: 'master' },
      status: 200,
    });

    const mockPrivateBillingDocRef = {
      get: vi.fn(async () => ({ exists: Boolean(privateBillingDoc), data: () => privateBillingDoc })),
    };

    const mockCompanyDocRef = {
      get: vi.fn(async () => ({ exists: Boolean(companyDoc), data: () => companyDoc })),
      update: vi.fn(async (data: Record<string, unknown>) => { companyUpdates.push(data); }),
      collection: vi.fn((subCol: string) => ({
        doc: vi.fn((docId: string) => docId === 'billing' ? mockPrivateBillingDocRef : { get: vi.fn() }),
      })),
    };

    const mockUserDocRef = {
      update: vi.fn(async (data: Record<string, unknown>) => { userUpdates.push(data); }),
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((id: string) => {
          if (colName === 'Companies') return mockCompanyDocRef;
          if (colName === 'Users') return mockUserDocRef;
          if (colName === 'SystemConfig' && id === 'Pricing') {
            return { get: vi.fn(async () => ({ exists: true, data: () => ({ priceCore: 25000, discountCore: 0 }) })) };
          }
          return { get: vi.fn(), update: vi.fn() };
        }),
      })),
    });
  });

  it("키 ACTIVE + 구독 'EXPIRED' -> 400 SUBSCRIPTION_NOT_ACTIVE, update 0", async () => {
    companyDoc = {
      subscription_end_date: new Date(Date.now() + 7 * 86400000),
      auto_renew: false,
      subscriptionStatus: 'EXPIRED',
    };

    const res = await POST(makeReq({
      company_code: 'COMP_A',
      uid: 'master-1',
      consent: { version: BILLING_CONSENT_VERSION },
    }));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'SUBSCRIPTION_NOT_ACTIVE' });
    expect(companyUpdates).toHaveLength(0);
    expect(userUpdates).toHaveLength(0);
  });

  it('키 ACTIVE + 구독 ACTIVE + 동의 -> 200, billing.auto_pay true', async () => {
    companyDoc = {
      subscription_end_date: new Date(Date.now() + 7 * 86400000),
      auto_renew: false,
      subscriptionStatus: 'ACTIVE',
      activeModules: { core: { status: 'ACTIVE' } },
    };

    const res = await POST(makeReq({
      company_code: 'COMP_A',
      uid: 'master-1',
      consent: { version: BILLING_CONSENT_VERSION },
    }));

    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
    expect(companyUpdates).toHaveLength(1);
    expect(companyUpdates[0]['billing.auto_pay']).toBe(true);
    expect(companyUpdates[0]).toEqual(
      expect.objectContaining({
        auto_renew: true,
        'billing.auto_pay': true,
        'billing.status': 'ACTIVE',
      })
    );
  });
});
