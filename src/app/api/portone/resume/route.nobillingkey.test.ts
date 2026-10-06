import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { BILLING_CONSENT_VERSION } from '@/lib/legal/policyVersions';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  fetchWithTimeout: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/fetchWithTimeout', () => ({ fetchWithTimeout: mocks.fetchWithTimeout }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { delete: () => 'FIELD_DELETE', serverTimestamp: () => 'SERVER_TIMESTAMP' },
}));

import { POST } from './route';

const makeReq = (body: object) =>
  new NextRequest('http://localhost:3000/api/portone/resume', {
    method: 'POST',
    body: JSON.stringify(body),
  });

describe('POST /api/portone/resume', () => {
  let companyDoc: Record<string, unknown> | null;
  let privateBillingDoc: Record<string, unknown> | null;
  const companyUpdates: Record<string, unknown>[] = [];
  const userUpdates: Record<string, unknown>[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    companyUpdates.length = 0;
    userUpdates.length = 0;
    privateBillingDoc = null;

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

  it('빌링키 없음 + 만료 전 -> 200, update 인자 정확, fetch 0회', async () => {
    companyDoc = {
      planType: 'BASIC',
      subscription_end_date: new Date(Date.now() + 7 * 86400000),
      auto_renew: false,
      subscriptionStatus: 'ACTIVE',
    };

    const res = await POST(makeReq({ company_code: 'COMP_A', uid: 'master-1' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, message: '해지 예약이 철회되었습니다.' });
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(0);
    expect(companyUpdates).toHaveLength(1);
    expect(companyUpdates[0]).toEqual({
      auto_renew: true,
      cancel_requested_at: 'FIELD_DELETE',
      cancel_reason: 'FIELD_DELETE',
    });
    expect(userUpdates).toHaveLength(1);
  });

  it('빌링키 없음 + 만료 후 -> 400, update 0회, fetch 0회', async () => {
    companyDoc = {
      planType: 'BASIC',
      subscription_end_date: new Date(Date.now() - 1000),
      auto_renew: false,
      subscriptionStatus: 'ACTIVE',
    };

    const res = await POST(makeReq({ company_code: 'COMP_A', uid: 'master-1' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('구독이 이미 완전히 만료되었습니다. 요금제를 새로 결제해주세요.');
    expect(companyUpdates).toHaveLength(0);
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(0);
  });

  it('빌링키 있음 + 재개 동의 없음 -> 400 CONSENT_REQUIRED, fetch 0회', async () => {
    companyDoc = {
      subscription_end_date: new Date(Date.now() + 7 * 86400000),
      auto_renew: false,
      subscriptionStatus: 'ACTIVE',
    };
    privateBillingDoc = { billing_key: 'bkey_active_123', status: 'ACTIVE' };

    const res = await POST(makeReq({ company_code: 'COMP_A', uid: 'master-1' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('CONSENT_REQUIRED');
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(0);
    expect(companyUpdates).toHaveLength(0);
  });

  it('빌링키 있음 + 올바른 동의 -> 200, locked_amount 세팅 및 auto_pay true, fetch 0회', async () => {
    companyDoc = {
      subscription_end_date: new Date(Date.now() + 7 * 86400000),
      auto_renew: false,
      subscriptionStatus: 'ACTIVE',
      activeModules: { core: { status: 'ACTIVE' } },
    };
    privateBillingDoc = { billing_key: 'bkey_active_123', status: 'ACTIVE' };

    const res = await POST(makeReq({
      company_code: 'COMP_A',
      uid: 'master-1',
      consent: { version: BILLING_CONSENT_VERSION },
    }));
    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(0);
    expect(companyUpdates).toHaveLength(1);
    expect(companyUpdates[0]).toEqual(
      expect.objectContaining({
        auto_renew: true,
        'billing.auto_pay': true,
        'billing.status': 'ACTIVE',
        'billing.consent_version': BILLING_CONSENT_VERSION,
      })
    );
  });
});
