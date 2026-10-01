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
    };
    companyUpdates = [];
    userUpdates = [];

    mocks.verifyUser.mockResolvedValue({
      uid: 'master-1',
      userData: { company_code: 'COMP_A', role: 'master' },
      status: 200,
    });

    mocks.fetchWithTimeout.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: 'SCHEDULE_DELETED' }),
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

  it('① master 아님 -> 403 반환 및 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'staff-1',
      userData: { company_code: 'COMP_A', role: 'staff' },
      status: 200,
    });

    const res = await POST(makeReq({ reason: '해지 요청' }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'MASTER_ONLY' });
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
    expect(companyUpdates).toHaveLength(0);
    expect(userUpdates).toHaveLength(0);
  });

  it('② 정상 -> PortOne DELETE 1회 + auto_renew false, activeModules 변경 없음', async () => {
    const res = await POST(makeReq({ reason: '서비스 만족하나 비용 절감' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);

    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(1);
    expect(mocks.fetchWithTimeout).toHaveBeenCalledWith(
      'https://api.portone.io/payment-schedules',
      expect.objectContaining({
        method: 'DELETE',
        headers: expect.objectContaining({
          Authorization: 'PortOne test-secret',
        }),
        body: JSON.stringify({ billingKey: 'bkey_123' }),
      }),
      10000
    );

    expect(companyUpdates).toHaveLength(1);
    expect(companyUpdates[0]).toEqual(
      expect.objectContaining({
        auto_renew: false,
        cancel_requested_at: 'SERVER_TIMESTAMP',
        cancel_reason: '서비스 만족하나 비용 절감',
        next_payment_id: 'FIELD_DELETE',
      })
    );
    expect(companyUpdates[0].activeModules).toBeUndefined();

    expect(userUpdates).toHaveLength(1);
    expect(userUpdates[0]).toEqual(
      expect.objectContaining({
        auto_renew: false,
        cancel_requested_at: 'SERVER_TIMESTAMP',
        cancel_reason: '서비스 만족하나 비용 절감',
        next_payment_id: 'FIELD_DELETE',
      })
    );
    expect(userUpdates[0].activeModules).toBeUndefined();
  });

  it('③ PortOne 실패 -> 502 반환 및 DB 변경 0회', async () => {
    mocks.fetchWithTimeout.mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ error: 'PortOne internal error' }),
    });

    const res = await POST(makeReq({ reason: '해지 요청' }));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: 'PAYMENT_CANCEL_FAILED' });
    expect(companyUpdates).toHaveLength(0);
    expect(userUpdates).toHaveLength(0);
  });

  it('④ 이미 해지(auto_renew !== true) -> 200 alreadyCancelled 및 외부 호출 0회', async () => {
    companyDoc!.auto_renew = false;

    const res = await POST(makeReq({ reason: '이미 해지됨' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, alreadyCancelled: true });
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
    expect(companyUpdates).toHaveLength(0);
    expect(userUpdates).toHaveLength(0);
  });

  it('⑤ 본문에 amount·modId를 넣어도 무시(쓰기에 반영 0)', async () => {
    const res = await POST(
      makeReq({
        amount: 99999,
        modId: 'core',
        paymentId: 'pay_old',
        reason: '단순 변심',
      })
    );
    expect(res.status).toBe(200);
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(1);

    expect(companyUpdates).toHaveLength(1);
    expect(companyUpdates[0]).not.toHaveProperty('amount');
    expect(companyUpdates[0]).not.toHaveProperty('refundAmount');
    expect(companyUpdates[0]).not.toHaveProperty('refunded_amount');
    expect(companyUpdates[0]).not.toHaveProperty('activeModules.core.status');
    expect(companyUpdates[0]).not.toHaveProperty('activeModules');
    expect(companyUpdates[0].cancel_reason).toBe('단순 변심');

    expect(userUpdates).toHaveLength(1);
    expect(userUpdates[0]).not.toHaveProperty('amount');
    expect(userUpdates[0]).not.toHaveProperty('refundAmount');
    expect(userUpdates[0]).not.toHaveProperty('refunded_amount');
  });
});
