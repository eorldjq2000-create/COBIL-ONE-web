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
    serverTimestamp: () => 'SERVER_TIMESTAMP',
    delete: () => 'FIELD_DELETE',
  },
}));

import { POST } from './route';

const makeReq = (body: object) =>
  new NextRequest('http://localhost:3000/api/portone/cancel', {
    method: 'POST',
    body: JSON.stringify(body),
  });

describe('POST /api/portone/cancel', () => {
  let companyDoc: Record<string, any> | null;
  let companyDocExists: boolean;
  let companyUpdates: Record<string, any>[];
  let userUpdates: Record<string, any>[];

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.PORTONE_API_SECRET = 'test-secret';
    companyDocExists = true;
    companyDoc = {
      auto_renew: true,
      billingKey: 'bkey_123',
      subscriptionStatus: 'ACTIVE',
      activeModules: {
        core: { status: 'ACTIVE', activated_at: '2026-10-01T00:00:00.000Z' },
      },
      billing: {
        auto_pay: true,
        status: 'ACTIVE',
        next_charge_on: '2026-11-01',
      },
    };
    companyUpdates = [];
    userUpdates = [];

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
      update: vi.fn(async (data: any) => {
        companyUpdates.push(data);
        if (companyDoc) Object.assign(companyDoc, data);
      }),
    };

    const mockUserDocRef = {
      update: vi.fn(async (data: any) => {
        userUpdates.push(data);
      }),
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((_id: string) => {
          if (colName === 'Companies') return mockCompanyDocRef;
          if (colName === 'Users') return mockUserDocRef;
          return { update: vi.fn() };
        }),
      })),
    });
  });

  it('① 권한 없음 -> 403 반환 및 쓰기 0회, PG 호출 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'staff-1',
      userData: { company_code: 'COMP_A', role: 'staff' },
      status: 200,
    });

    const res = await POST(makeReq({ reason: '해지 요청' }));
    expect(res.status).toBe(403);
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
    expect(companyUpdates).toHaveLength(0);
    expect(userUpdates).toHaveLength(0);
  });

  it('② 정상 해지 -> PG 호출 0회 + next_charge_on 삭제 및 auto_pay false', async () => {
    const res = await POST(makeReq({ reason: '서비스 만족하나 비용 절감' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);

    // C4a: 포트원 예약 결제 삭제 호출 제거(PG 0회)
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(0);

    expect(companyUpdates).toHaveLength(1);
    expect(companyUpdates[0]).toEqual(
      expect.objectContaining({
        auto_renew: false,
        cancel_requested_at: 'SERVER_TIMESTAMP',
        cancel_reason: '서비스 만족하나 비용 절감',
        next_payment_id: 'FIELD_DELETE',
        'billing.auto_pay': false,
        'billing.status': 'ENDED',
        'billing.end_reason': 'CANCELLED',
        'billing.next_charge_on': 'FIELD_DELETE',
      })
    );

    expect(userUpdates).toHaveLength(1);
    expect(userUpdates[0]).toEqual(
      expect.objectContaining({
        auto_renew: false,
        cancel_requested_at: 'SERVER_TIMESTAMP',
        cancel_reason: '서비스 만족하나 비용 절감',
        next_payment_id: 'FIELD_DELETE',
      })
    );
  });

  it('③ 이미 해지됨 -> 200 alreadyCancelled 및 외부 호출 0회, 쓰기 0회', async () => {
    companyDoc!.auto_renew = false;
    companyDoc!.billing = { auto_pay: false };

    const res = await POST(makeReq({ reason: '이미 해지됨' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, alreadyCancelled: true });
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
    expect(companyUpdates).toHaveLength(0);
    expect(userUpdates).toHaveLength(0);
  });

  it('④ 본문에 임의 필드 주입해도 무시됨', async () => {
    const res = await POST(
      makeReq({
        amount: 99999,
        modId: 'core',
        reason: '단순 변심',
      })
    );
    expect(res.status).toBe(200);
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
    expect(companyUpdates).toHaveLength(1);
    expect(companyUpdates[0]).not.toHaveProperty('amount');
    expect(companyUpdates[0].cancel_reason).toBe('단순 변심');
  });
});
