import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  fetchWithTimeout: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/fetchWithTimeout', () => ({ fetchWithTimeout: mocks.fetchWithTimeout }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    delete: () => 'FIELD_DELETE',
    serverTimestamp: () => 'SERVER_TIMESTAMP',
  },
}));

import { POST } from './route';

const makeReq = (body: object) =>
  new NextRequest('http://localhost:3000/api/portone/resume', {
    method: 'POST',
    body: JSON.stringify(body),
  });

describe('POST /api/portone/resume - no billing key flow', () => {
  let companyDoc: Record<string, unknown> | null;
  let companyDocExists: boolean;
  const companyUpdates: Record<string, unknown>[] = [];
  const userUpdates: Record<string, unknown>[] = [];
  const transactionUpdates: Record<string, unknown>[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.PORTONE_API_SECRET = 'test-secret';
    companyDocExists = true;
    companyUpdates.length = 0;
    userUpdates.length = 0;
    transactionUpdates.length = 0;

    mocks.verifyUser.mockResolvedValue({
      uid: 'master-1',
      userData: { company_code: 'COMP_A', role: 'master' },
      status: 200,
    });

    const mockCompanyDocRef = {
      get: vi.fn(async () => ({
        exists: companyDocExists,
        data: () => companyDoc,
      })),
      update: vi.fn(async (data: Record<string, unknown>) => {
        companyUpdates.push(data);
      }),
    };

    const mockUserDocRef = {
      update: vi.fn(async (data: Record<string, unknown>) => {
        userUpdates.push(data);
      }),
    };

    const mockPricingDocRef = {
      get: vi.fn(async () => ({
        exists: true,
        data: () => ({ monthlyBasic: 25000 }),
      })),
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((id: string) => {
          if (colName === 'Companies') return mockCompanyDocRef;
          if (colName === 'Users') return mockUserDocRef;
          if (colName === 'SystemConfig' && id === 'Pricing') return mockPricingDocRef;
          return { get: vi.fn(), update: vi.fn() };
        }),
      })),
      runTransaction: vi.fn(async (callback: (tx: { get: () => Promise<unknown>; update: (ref: unknown, data: Record<string, unknown>) => void }) => Promise<unknown>) => {
        const tx = {
          get: vi.fn(),
          update: vi.fn((_ref: unknown, data: Record<string, unknown>) => {
            transactionUpdates.push(data);
          }),
        };
        return callback(tx);
      }),
    });
  });

  it('빌링키 없음 + 만료 전 -> 200, update 인자 정확, fetch 0회', async () => {
    const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    companyDoc = {
      planType: 'BASIC',
      subscription_end_date: futureDate,
      auto_renew: false,
      subscriptionStatus: 'ACTIVE',
    };

    const res = await POST(makeReq({ company_code: 'COMP_A', uid: 'master-1' }));
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body).toEqual({
      success: true,
      message: '해지 예약이 철회되었습니다.',
    });

    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(0);

    expect(companyUpdates).toHaveLength(1);
    expect(companyUpdates[0]).toEqual({
      auto_renew: true,
      cancel_requested_at: 'FIELD_DELETE',
      cancel_reason: 'FIELD_DELETE',
    });

    expect(userUpdates).toHaveLength(1);
    expect(userUpdates[0]).toEqual({
      auto_renew: true,
      cancel_requested_at: 'FIELD_DELETE',
      cancel_reason: 'FIELD_DELETE',
    });
  });

  it('빌링키 없음 + 만료 후 -> 400, update 0회, fetch 0회', async () => {
    const pastDate = new Date(Date.now() - 1000);
    companyDoc = {
      planType: 'BASIC',
      subscription_end_date: pastDate,
      auto_renew: false,
      subscriptionStatus: 'ACTIVE',
    };

    const res = await POST(makeReq({ company_code: 'COMP_A', uid: 'master-1' }));
    expect(res.status).toBe(400);

    const body = await res.json();
    expect(body.error).toBe('구독이 이미 완전히 만료되었습니다. 요금제를 새로 결제해주세요.');

    expect(companyUpdates).toHaveLength(0);
    expect(userUpdates).toHaveLength(0);
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(0);
  });

  it('빌링키 있음 -> 기존 경로 진입', async () => {
    const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    companyDoc = {
      billingKey: 'bkey_123',
      planType: 'BASIC',
      subscription_end_date: futureDate,
      auto_renew: false,
      subscriptionStatus: 'ACTIVE',
    };

    mocks.fetchWithTimeout.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: 'SCHEDULED' }),
    });

    const res = await POST(makeReq({ company_code: 'COMP_A', uid: 'master-1' }));
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.message).toBe('구독 해지가 철회되고 정상적으로 재구독 처리되었습니다.');

    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(1);
    expect(transactionUpdates).toHaveLength(2);
  });
});
