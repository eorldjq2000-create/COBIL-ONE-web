import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  fetchWithTimeout: vi.fn(),
  verifyUser: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/fetchWithTimeout', () => ({ fetchWithTimeout: mocks.fetchWithTimeout }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

const makeReq = (body: object) =>
  new NextRequest('http://localhost:3000/api/portone/verify', {
    method: 'POST',
    body: JSON.stringify(body),
  });

const mockDbSnap = (data: any, exists = true) => {
  const runTransaction = vi.fn();
  const getSnap = { exists, data: () => data };
  mocks.getAdminDb.mockReturnValue({
    collection: vi.fn(() => ({ doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue(getSnap) })) })),
    runTransaction,
  });
  return { runTransaction, getSnap };
};

describe('POST /api/portone/verify', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.PORTONE_API_SECRET = 'test-portone-secret';
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
      status: 200,
    });
  });

  it('rejects missing paymentId with 400', async () => {
    const res = await POST(makeReq({}));
    expect(res.status).toBe(400);
  });

  it('rejects when payment is not PAID status', async () => {
    mocks.fetchWithTimeout.mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ status: 'FAILED' }),
    });

    const res = await POST(makeReq({ paymentId: 'pay-123' }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('완료되지 않았습니다');
  });

  it('detects amount tampering and aborts with 400', async () => {
    mocks.fetchWithTimeout.mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ status: 'PAID', amount: { total: 50000 } }),
    });
    mockDbSnap({ status: 'PENDING', amount: 100000 });

    const res = await POST(makeReq({ paymentId: 'pay-tampered' }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('금액이 일치하지 않습니다');
  });

  it('processes verified payment and upgrades subscription successfully', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-12T05:00:00Z'));
    try {
      mocks.fetchWithTimeout.mockResolvedValue({
        ok: true,
        json: vi.fn().mockResolvedValue({ status: 'PAID', amount: { total: 100000 } }),
      });

      const getSnap = {
        exists: true,
        data: () => ({ status: 'PENDING', amount: 100000, company_code: 'COMP-A', uid: 'user-1', planId: 'BUSINESS', billingCycle: 'MONTHLY' }),
      };

      const updateMock = vi.fn();
      const setMock = vi.fn();
      const runTransaction = vi.fn(async (cb) => {
        return await cb({ get: vi.fn().mockResolvedValue(getSnap), update: updateMock, set: setMock });
      });

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({ doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue(getSnap) })) })),
        runTransaction,
      });

      const res = await POST(makeReq({ paymentId: 'pay-valid' }));
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.message).toContain('결제 검증 및 요금제 적용 완료');
      expect(updateMock).toHaveBeenCalled();
      const expiryCall = updateMock.mock.calls.find((call) => call[1]?.subscription_end_date);
      expect(expiryCall).toBeDefined();
      expect(expiryCall![1].subscription_end_date.toISOString().endsWith('14:59:59.999Z')).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects unauthorized caller with 401 when verifyUser fails', async () => {
    const runTransaction = vi.fn();
    mocks.getAdminDb.mockReturnValue({ collection: vi.fn(), runTransaction });
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized: 유효한 인증 정보가 없습니다', status: 401 });

    const res = await POST(makeReq({ paymentId: 'pay-unauth' }));
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toContain('Unauthorized');
    expect(runTransaction).not.toHaveBeenCalled();
  });

  it('rejects with 403 when caller does not own the pending payment', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'user-attacker', userData: { company_code: 'COMP-ATTACKER' }, status: 200 });
    mocks.fetchWithTimeout.mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ status: 'PAID', amount: { total: 100000 } }),
    });
    const { runTransaction } = mockDbSnap({ status: 'PENDING', amount: 100000, company_code: 'COMP-A', uid: 'user-victim' });

    const res = await POST(makeReq({ paymentId: 'pay-other-owner' }));
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('이 결제 건에 대한 권한이 없습니다.');
    expect(runTransaction).not.toHaveBeenCalled();
  });

  it('rejects with 403 when a third party calls verify for an already SUCCESS payment', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'user-attacker', userData: { company_code: 'COMP-ATTACKER' }, status: 200 });
    mocks.fetchWithTimeout.mockResolvedValue({ ok: true, json: vi.fn().mockResolvedValue({ status: 'PAID', amount: { total: 100000 } }) });
    const { runTransaction } = mockDbSnap({ status: 'SUCCESS', amount: 100000, company_code: 'COMP-A', uid: 'user-victim' });

    const res = await POST(makeReq({ paymentId: 'pay-already-success' }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('이 결제 건에 대한 권한이 없습니다.');
    expect(runTransaction).not.toHaveBeenCalled();
  });

  it('returns 400 when pending payment document lacks uid', async () => {
    mocks.fetchWithTimeout.mockResolvedValue({ ok: true, json: vi.fn().mockResolvedValue({ status: 'PAID', amount: { total: 100000 } }) });
    const { runTransaction } = mockDbSnap({ status: 'PENDING', amount: 100000, company_code: 'COMP-A' });

    const res = await POST(makeReq({ paymentId: 'pay-missing-uid' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('결제 정보가 올바르지 않습니다');
    expect(runTransaction).not.toHaveBeenCalled();
  });

  it('rejects ai_token_purchase with 400 and leaves pending payments and transaction untouched', async () => {
    mocks.fetchWithTimeout.mockResolvedValue({ ok: true, json: vi.fn().mockResolvedValue({ status: 'PAID', amount: { total: 50000 } }) });
    const { runTransaction } = mockDbSnap({
      status: 'PENDING',
      amount: 50000,
      company_code: 'COMP-A',
      uid: 'user-1',
      type: 'ai_token_purchase',
    });

    const res = await POST(makeReq({ paymentId: 'pay-token-owner' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('토큰 구매 결제는 이 경로로 확정할 수 없습니다.');
    expect(runTransaction).not.toHaveBeenCalled();
  });

  it('rejects ai_token_purchase with 403 when caller is not owner before type check', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'user-attacker', userData: { company_code: 'COMP-ATTACKER' }, status: 200 });
    mocks.fetchWithTimeout.mockResolvedValue({ ok: true, json: vi.fn().mockResolvedValue({ status: 'PAID', amount: { total: 50000 } }) });
    const { runTransaction } = mockDbSnap({
      status: 'PENDING',
      amount: 50000,
      company_code: 'COMP-A',
      uid: 'user-victim',
      type: 'ai_token_purchase',
    });

    const res = await POST(makeReq({ paymentId: 'pay-token-attacker' }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('이 결제 건에 대한 권한이 없습니다.');
    expect(runTransaction).not.toHaveBeenCalled();
  });
});
