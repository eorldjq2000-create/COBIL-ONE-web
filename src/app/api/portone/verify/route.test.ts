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
  new NextRequest('http://localhost:3000/api/portone/verify', { method: 'POST', body: JSON.stringify(body) });

const mockDbSnap = (data: any, exists = true) => {
  const runTransaction = vi.fn(), getSnap = { exists, data: () => data };
  mocks.getAdminDb.mockReturnValue({ collection: vi.fn(() => ({ doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue(getSnap) })) })), runTransaction });
  return { runTransaction, getSnap };
};

const mockPaid = (amount = 100000, currency = 'KRW', extra: any = {}) =>
  mocks.fetchWithTimeout.mockResolvedValue({
    ok: true, json: vi.fn().mockResolvedValue({ status: 'PAID', amount: { total: amount }, currency, ...extra }),
  });

const assertReject = async (data: any, status: number, errMsg: string, req = makeReq({ paymentId: 'pay-test' })) => {
  const { runTransaction } = mockDbSnap(data);
  const res = await POST(req);
  expect(res.status).toBe(status);
  expect((await res.json()).error).toContain(errMsg);
  expect(runTransaction).not.toHaveBeenCalled();
};

describe('POST /api/portone/verify', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.PORTONE_API_SECRET = 'test-portone-secret';
    mocks.verifyUser.mockResolvedValue({ uid: 'user-1', userData: { company_code: 'COMP-A' }, status: 200 });
  });

  it('rejects missing paymentId with 400', async () => {
    expect((await POST(makeReq({}))).status).toBe(400);
  });

  it('rejects when payment is not PAID status', async () => {
    mocks.fetchWithTimeout.mockResolvedValue({ ok: true, json: vi.fn().mockResolvedValue({ status: 'FAILED' }) });
    const res = await POST(makeReq({ paymentId: 'pay-123' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('완료되지 않았습니다');
  });

  it('detects amount tampering and aborts with 400', async () => {
    mockPaid(50000);
    mockDbSnap({ status: 'PENDING', amount: 100000, company_code: 'COMP-A', uid: 'user-1', amount_source: 'server' });
    const res = await POST(makeReq({ paymentId: 'pay-tampered' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('금액이 일치하지 않습니다');
  });

  it('processes verified payment and upgrades subscription successfully', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-12T05:00:00Z'));
    try {
      mockPaid(100000);
      const getSnap = { exists: true, data: () => ({ status: 'PENDING', amount: 100000, company_code: 'COMP-A', uid: 'user-1', planId: 'BUSINESS', billingCycle: 'MONTHLY', amount_source: 'server' }) };
      const updateMock = vi.fn();
      mocks.getAdminDb.mockReturnValue({ collection: vi.fn(() => ({ doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue(getSnap) })) })), runTransaction: vi.fn(async (cb) => cb({ get: vi.fn().mockResolvedValue(getSnap), update: updateMock, set: vi.fn() })) });
      const res = await POST(makeReq({ paymentId: 'pay-valid' }));
      expect(res.status).toBe(200);
      expect((await res.json()).message).toContain('결제 검증 및 요금제 적용 완료');
      expect(updateMock).toHaveBeenCalled();
      const expiryCall = updateMock.mock.calls.find((call) => call[1]?.subscription_end_date);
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
    expect((await res.json()).error).toContain('Unauthorized');
    expect(runTransaction).not.toHaveBeenCalled();
  });

  it('rejects with 403 when caller does not own the pending payment', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'user-attacker', userData: { company_code: 'COMP-ATTACKER' }, status: 200 });
    mockPaid();
    await assertReject({ status: 'PENDING', amount: 100000, company_code: 'COMP-A', uid: 'user-victim', amount_source: 'server' }, 403, '이 결제 건에 대한 권한이 없습니다.');
  });

  it('rejects with 403 when a third party calls verify for an already SUCCESS payment', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'user-attacker', userData: { company_code: 'COMP-ATTACKER' }, status: 200 });
    mockPaid();
    await assertReject({ status: 'SUCCESS', amount: 100000, company_code: 'COMP-A', uid: 'user-victim', amount_source: 'server' }, 403, '이 결제 건에 대한 권한이 없습니다.');
  });

  it('returns 400 when pending payment document lacks uid', async () => {
    mockPaid();
    await assertReject({ status: 'PENDING', amount: 100000, company_code: 'COMP-A', amount_source: 'server' }, 400, '결제 정보가 올바르지 않습니다');
  });

  it('rejects ai_token_purchase with 400 and leaves pending payments and transaction untouched', async () => {
    mockPaid(50000);
    await assertReject({ status: 'PENDING', amount: 50000, company_code: 'COMP-A', uid: 'user-1', type: 'ai_token_purchase', amount_source: 'server' }, 400, '토큰 구매 결제는 이 경로로 확정할 수 없습니다.');
  });

  it('rejects ai_token_purchase with 403 when caller is not owner before type check', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'user-attacker', userData: { company_code: 'COMP-ATTACKER' }, status: 200 });
    mockPaid(50000);
    await assertReject({ status: 'PENDING', amount: 50000, company_code: 'COMP-A', uid: 'user-victim', type: 'ai_token_purchase', amount_source: 'server' }, 403, '이 결제 건에 대한 권한이 없습니다.');
  });

  it('rejects with 403 when company_code does not match', async () => {
    mockPaid();
    await assertReject({ status: 'PENDING', amount: 100000, company_code: 'COMP-OTHER', uid: 'user-1', amount_source: 'server' }, 403, '이 결제 건에 대한 권한이 없습니다.');
  });

  it('rejects with 400 when amount_source is missing', async () => {
    mockPaid();
    await assertReject({ status: 'PENDING', amount: 100000, company_code: 'COMP-A', uid: 'user-1' }, 400, '결제 정보가 올바르지 않습니다.');
  });

  it('rejects with 400 when amount_source is client', async () => {
    mockPaid();
    await assertReject({ status: 'PENDING', amount: 100000, company_code: 'COMP-A', uid: 'user-1', amount_source: 'client' }, 400, '결제 정보가 올바르지 않습니다.');
  });

  it('rejects with 403 when company_code differs even if amount_source is missing', async () => {
    mockPaid();
    await assertReject({ status: 'PENDING', amount: 100000, company_code: 'COMP-OTHER', uid: 'user-1' }, 403, '이 결제 건에 대한 권한이 없습니다.');
  });

  it('rejects with 400 when payment currency is USD', async () => {
    mockPaid(100000, 'USD');
    await assertReject({ status: 'PENDING', amount: 100000, company_code: 'COMP-A', uid: 'user-1', amount_source: 'server' }, 400, '결제 통화가 올바르지 않습니다.');
  });

  it('rejects with 400 when NEXT_PUBLIC_PORTONE_STORE_ID is configured and storeId mismatches', async () => {
    process.env.NEXT_PUBLIC_PORTONE_STORE_ID = 'store-expected-123';
    mockPaid(100000, 'KRW', { storeId: 'store-attacker-999' });
    await assertReject({ status: 'PENDING', amount: 100000, company_code: 'COMP-A', uid: 'user-1', amount_source: 'server' }, 400, '결제 정보가 올바르지 않습니다.');
  });

  it('rejects with 403 when another company payment is already status SUCCESS', async () => {
    mockPaid();
    await assertReject({ status: 'SUCCESS', amount: 100000, company_code: 'COMP-OTHER', uid: 'user-victim', amount_source: 'server' }, 403, '이 결제 건에 대한 권한이 없습니다.');
  });

  it('succeeds with 200 and runs transaction once when company matches, amount_source is server, currency is KRW and amount matches', async () => {
    mockPaid();
    const getSnap = { exists: true, data: () => ({ status: 'PENDING', amount: 100000, company_code: 'COMP-A', uid: 'user-1', amount_source: 'server', planId: 'BUSINESS', billingCycle: 'MONTHLY' }) };
    const runTransaction = vi.fn(async (cb) => cb({ get: vi.fn().mockResolvedValue(getSnap), update: vi.fn(), set: vi.fn() }));
    mocks.getAdminDb.mockReturnValue({ collection: vi.fn(() => ({ doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue(getSnap) })) })), runTransaction });
    const res = await POST(makeReq({ paymentId: 'pay-all-valid' }));
    expect(res.status).toBe(200);
    expect((await res.json()).message).toContain('결제 검증 및 요금제 적용 완료');
    expect(runTransaction).toHaveBeenCalledTimes(1);
  });

  it('succeeds with 200 when NEXT_PUBLIC_PORTONE_STORE_ID is not configured and storeId is any value', async () => {
    delete process.env.NEXT_PUBLIC_PORTONE_STORE_ID;
    mockPaid(100000, 'KRW', { storeId: 'any-store-id-xyz' });
    const getSnap = { exists: true, data: () => ({ status: 'PENDING', amount: 100000, company_code: 'COMP-A', uid: 'user-1', amount_source: 'server', planId: 'BUSINESS', billingCycle: 'MONTHLY' }) };
    const runTransaction = vi.fn(async (cb) => cb({ get: vi.fn().mockResolvedValue(getSnap), update: vi.fn(), set: vi.fn() }));
    mocks.getAdminDb.mockReturnValue({ collection: vi.fn(() => ({ doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue(getSnap) })) })), runTransaction });
    const res = await POST(makeReq({ paymentId: 'pay-no-store-env' }));
    expect(res.status).toBe(200);
    expect((await res.json()).message).toContain('결제 검증 및 요금제 적용 완료');
    expect(runTransaction).toHaveBeenCalledTimes(1);
  });

  it('records purchased_modules in payments set argument with sorted allowed modules', async () => {
    mockPaid(50000);
    const getSnap = { exists: true, data: () => ({ status: 'PENDING', amount: 50000, company_code: 'COMP-A', uid: 'user-1', amount_source: 'server', planId: 'CUSTOM_MODULES', billingCycle: 'MONTHLY', selectedModules: { sales: true, core: true, unknown_module: true, hr: false } }) };
    const setMock = vi.fn();
    mocks.getAdminDb.mockReturnValue({ collection: vi.fn(() => ({ doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue(getSnap) })) })), runTransaction: vi.fn(async (cb) => cb({ get: vi.fn().mockResolvedValue(getSnap), update: vi.fn(), set: setMock })) });
    const res = await POST(makeReq({ paymentId: 'pay-modules' }));
    expect(res.status).toBe(200);
    expect(setMock).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ payment_id: 'pay-modules', purchased_modules: ['core', 'sales'] }));
  });
});
