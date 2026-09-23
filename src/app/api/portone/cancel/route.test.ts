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

import { POST } from './route';

const makeReq = (body: object) =>
  new NextRequest('http://localhost:3000/api/portone/cancel', {
    method: 'POST',
    body: JSON.stringify(body),
  });

describe('POST /api/portone/cancel', () => {
  let paymentDoc: Record<string, any> | null;
  let paymentDocExists: boolean;
  let txUpdates: Record<string, any>[];
  let directUpdates: Record<string, any>[];

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.PORTONE_API_SECRET = 'test-secret';
    paymentDocExists = true;
    paymentDoc = {
      company_code: 'COMP_A',
      amount: 10000,
    };
    txUpdates = [];
    directUpdates = [];

    mocks.verifyUser.mockResolvedValue({
      uid: 'master-1',
      userData: { company_code: 'COMP_A', role: 'master' },
      status: 200,
    });

    mocks.fetchWithTimeout.mockResolvedValue({
      ok: true,
      json: async () => ({ status: 'CANCELLED' }),
    });

    const mockDocRef = {
      update: vi.fn(async (data: any) => {
        directUpdates.push(data);
        if (paymentDoc) Object.assign(paymentDoc, data);
      }),
    };

    const mockTx = {
      get: vi.fn(async () => ({
        exists: paymentDocExists,
        data: () => paymentDoc,
      })),
      update: vi.fn((_ref: any, data: any) => {
        txUpdates.push(data);
        if (paymentDoc) Object.assign(paymentDoc, data);
      }),
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((_id: string) => {
          if (colName === 'payments') return mockDocRef;
          return { update: vi.fn() };
        }),
      })),
      runTransaction: vi.fn(async (cb: any) => cb(mockTx)),
    });
  });

  it('거부(부수효과 0회): staff -> 403, fetch 0회, 결제 문서 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'staff-1',
      userData: { company_code: 'COMP_A', role: 'staff' },
      status: 200,
    });
    const res = await POST(makeReq({ paymentId: 'p-1', amount: 5000 }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'MASTER_ONLY' });
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
    expect(txUpdates).toHaveLength(0);
    expect(directUpdates).toHaveLength(0);
  });

  it('거부: 이미 refund_status: PROCESSING -> 409, PortOne 0회', async () => {
    paymentDoc!.refund_status = 'PROCESSING';
    const res = await POST(makeReq({ paymentId: 'p-1', amount: 5000 }));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'REFUND_IN_PROGRESS_OR_DONE' });
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
    expect(directUpdates).toHaveLength(0);
  });

  it('거부: 이미 refund_status: REFUNDED -> 409, PortOne 0회', async () => {
    paymentDoc!.refund_status = 'REFUNDED';
    const res = await POST(makeReq({ paymentId: 'p-1', amount: 5000 }));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'REFUND_IN_PROGRESS_OR_DONE' });
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
    expect(directUpdates).toHaveLength(0);
  });

  it('정상: master + 상태 없음 -> PortOne 1회, PROCESSING 후 REFUNDED 기록, 200', async () => {
    const res = await POST(makeReq({ paymentId: 'p-1', amount: 5000, modId: 'scm' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(1);
    expect(txUpdates).toContainEqual(
      expect.objectContaining({
        refund_status: 'PROCESSING',
        refund_requested_by: 'master-1',
      })
    );
    expect(directUpdates).toContainEqual(
      expect.objectContaining({
        refund_status: 'REFUNDED',
        refunded_amount: 5000,
      })
    );
  });

  it("변형: 'FAILED' 상태 재시도 -> 허용(PortOne 1회)", async () => {
    paymentDoc!.refund_status = 'FAILED';
    const res = await POST(makeReq({ paymentId: 'p-1', amount: 5000 }));
    expect(res.status).toBe(200);
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(1);
    expect(txUpdates).toContainEqual(
      expect.objectContaining({ refund_status: 'PROCESSING' })
    );
    expect(directUpdates).toContainEqual(
      expect.objectContaining({ refund_status: 'REFUNDED' })
    );
  });

  it('변형: PortOne 실패 응답 -> 502, PG 원문 필드 없음, 결제 문서 FAILED', async () => {
    mocks.fetchWithTimeout.mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ code: 'PG_ERR', message: 'Internal PG secret details' }),
    });
    const res = await POST(makeReq({ paymentId: 'p-1', amount: 5000 }));
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body).toEqual({ error: 'PAYMENT_CANCEL_FAILED' });
    expect(body.details).toBeUndefined();
    expect(body.code).toBeUndefined();
    expect(body.message).toBeUndefined();
    expect(directUpdates).toContainEqual(
      expect.objectContaining({ refund_status: 'FAILED' })
    );
  });

  it('변형: 정지 계정(verifyUser 403) -> 403, PortOne 0회', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 403, error: 'ACCOUNT_SUSPENDED' });
    const res = await POST(makeReq({ paymentId: 'p-1', amount: 5000 }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'ACCOUNT_SUSPENDED' });
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
  });

  it('기존 검사 회귀: 다른 회사 결제 -> 403 (PortOne 0회)', async () => {
    paymentDoc!.company_code = 'COMP_OTHER';
    const res = await POST(makeReq({ paymentId: 'p-1', amount: 5000 }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: '이 결제 건에 대한 권한이 없습니다.' });
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
  });

  it('기존 검사 회귀: 금액 초과 -> 400 (PortOne 0회)', async () => {
    const res = await POST(makeReq({ paymentId: 'p-1', amount: 20000 }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: '취소 요청 금액이 실제 결제 금액을 초과할 수 없습니다.',
    });
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
  });
});
