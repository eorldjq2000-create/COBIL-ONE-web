import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({ verifyUser: vi.fn(), getAdminDb: vi.fn() }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { POST } from './route';

describe('POST /api/portone/pay-with-credits', () => {
  let createdKeys: Set<string>, mockTx: { get: any; set: any }, runTransactionMock: any, mockLockCreate: any, mockLockDelete: any;

  const postReq = (body: any) =>
    POST(new NextRequest('http://localhost/api/portone/pay-with-credits', { method: 'POST', body: JSON.stringify(body) }));

  const setCreditsMock = (comp: number, user = 0, extra: Record<string, any> = {}) => {
    mockTx.get.mockImplementation(async (ref: any) => ({
      exists: ref.path?.includes('SystemConfig') ? Object.keys(extra).length > 0 : false,
      data: () => ref.path?.includes('Companies')
        ? { serviceCredits: comp, activeModules: { scm: { status: 'ACTIVE' } } }
        : ref.path?.includes('Users') ? { serviceCredits: user } : extra,
    }));
  };

  beforeEach(() => {
    vi.clearAllMocks();
    createdKeys = new Set<string>();
    mockTx = { get: vi.fn(), set: vi.fn() };
    runTransactionMock = vi.fn(async (cb: any) => cb(mockTx));
    mockLockCreate = vi.fn(async (id: string) => {
      if (createdKeys.has(id)) throw Object.assign(new Error('Already exists'), { code: 6 });
      createdKeys.add(id);
      return { writeTime: new Date() };
    });
    mockLockDelete = vi.fn(async (id: string) => { createdKeys.delete(id); return { writeTime: new Date() }; });
    mocks.verifyUser.mockResolvedValue({ uid: 'dummy-uid-1', userData: { company_code: 'dummy-comp-1', role: 'master' } });
    setCreditsMock(50000, 50000);
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((docId?: string) => {
          const actualId = docId || `auto-id-${Math.random()}`;
          const docRef = { id: actualId, path: `${colName}/${actualId}` };
          if (colName === 'IdempotencyKeys') {
            return { ...docRef, create: vi.fn(async () => mockLockCreate(actualId)), delete: vi.fn(async () => mockLockDelete(actualId)) };
          }
          return docRef;
        }),
      })),
      runTransaction: runTransactionMock,
    });
  });

  it('7. 미인증: rejects an unauthenticated credit-payment request before any database write', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await postReq({ totalAmount: 1000, selectedModules: { analytics: true } });
    expect(res.status).toBe(401);
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });

  it('1. 🔴 잔액 부족: 400 반환, tx.set 호출 0회', async () => {
    setCreditsMock(0, 5000);
    const res = await postReq({ selectedModules: { core: true }, idempotencyKey: 'k-insufficient' });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('부족합니다');
    expect(mockTx.set).toHaveBeenCalledTimes(0);
  });

  it('2. 🔴 트랜잭션 사용: runTransaction이 호출되고 잔액 읽기가 tx.get으로 일어난다', async () => {
    const res = await postReq({ selectedModules: { core: true }, idempotencyKey: 'k-tx-verify' });
    expect(res.status).toBe(200);
    expect(runTransactionMock).toHaveBeenCalledTimes(1);
    expect(mockTx.get).toHaveBeenCalled();
  });

  it('3. 🔴 같은 idempotencyKey로 두 번 요청 시 2번째는 200 Already processed, 차감 0회', async () => {
    const payload = { selectedModules: { core: true }, idempotencyKey: 'k-dup-1' };
    const res1 = await postReq(payload);
    expect(res1.status).toBe(200);
    expect(runTransactionMock).toHaveBeenCalledTimes(1);
    mockTx.set.mockClear();
    runTransactionMock.mockClear();
    const res2 = await postReq(payload);
    expect(res2.status).toBe(200);
    expect((await res2.json()).message).toBe('Already processed');
    expect(runTransactionMock).toHaveBeenCalledTimes(0);
    expect(mockTx.set).toHaveBeenCalledTimes(0);
    expect(mockLockDelete).toHaveBeenCalledTimes(0);
  });

  it('4. 🔴 idempotencyKey 없음 시 400 반환, 차감 0회', async () => {
    const res = await postReq({ selectedModules: { core: true } });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('idempotencyKey is required');
    expect(runTransactionMock).toHaveBeenCalledTimes(0);
    expect(mockTx.set).toHaveBeenCalledTimes(0);
  });

  it('5. 🔴 회사 크레딧 우선, 회사 문서에 없으면 사용자 크레딧', async () => {
    setCreditsMock(100000, 0);
    const res = await postReq({ selectedModules: { core: true }, idempotencyKey: 'k-comp-first' });
    expect(res.status).toBe(200);
    expect((await res.json()).remainingCredits).toBe(90000);
    expect(mockTx.set).toHaveBeenCalledTimes(4);
  });

  it('6. 정상 결제: remainingCredits가 맞고 응답 필드 3개(success, message, remainingCredits) 그대로', async () => {
    const res = await postReq({ selectedModules: { core: true, scm: true }, idempotencyKey: 'k-success' });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toHaveProperty('success', true);
    expect(json).toHaveProperty('message');
    expect(json).toHaveProperty('remainingCredits', 20000);
    expect(mockTx.set).toHaveBeenCalledTimes(4);
  });

  it('8. priceCore: "abc" -> 400, tx.set 0회, lockRef.create 는 1회', async () => {
    setCreditsMock(50000, 50000, { priceCore: 'abc' });
    const res = await postReq({ selectedModules: { core: true }, idempotencyKey: 'k-nan-price' });
    expect(res.status).toBe(400);
    expect(mockTx.set).toHaveBeenCalledTimes(0);
    expect(mockLockCreate).toHaveBeenCalledTimes(1);
    expect(mockLockDelete).toHaveBeenCalledTimes(1);
  });

  it('9. role: "staff" -> 403, lockRef.create 0회, tx.set 0회', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'staff-uid', userData: { company_code: 'dummy-comp-1', role: 'staff' } });
    const res = await postReq({ selectedModules: { core: true }, idempotencyKey: 'k-staff-reject' });
    expect(res.status).toBe(403);
    expect(mockLockCreate).toHaveBeenCalledTimes(0);
    expect(mockTx.set).toHaveBeenCalledTimes(0);
  });

  it('10. 정상 결제: 차감액이 discountedPrice와 같고 remainingCredits = credits - discountedPrice (모듈 3개 10% 할인)', async () => {
    setCreditsMock(100000, 100000);
    const res = await postReq({ selectedModules: { core: true, scm: true, production: true, sales: true }, idempotencyKey: 'k-discount-10' });
    expect(res.status).toBe(200);
    expect((await res.json()).remainingCredits).toBe(32500);
    expect(mockTx.set).toHaveBeenCalledTimes(4);
  });

  it('11. selectedModules: { constructor: true } -> 400 Unknown module, tx.set 0회', async () => {
    const res = await postReq({ selectedModules: { constructor: true }, idempotencyKey: 'k-unknown-mod' });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('Unknown module');
    expect(mockTx.set).toHaveBeenCalledTimes(0);
  });

  it('12. 잔액 부족 400 후 같은 idempotencyKey 재요청 시 다시 400, lockRef.delete 1회', async () => {
    setCreditsMock(0, 5000);
    const payload = { selectedModules: { core: true }, idempotencyKey: 'k-retry-insufficient' };
    const res1 = await postReq(payload);
    expect(res1.status).toBe(400);
    expect(mockLockDelete).toHaveBeenCalledTimes(1);
    const res2 = await postReq(payload);
    expect(res2.status).toBe(400);
    expect((await res2.json()).error).toContain('부족합니다');
    expect(mockLockDelete).toHaveBeenCalledTimes(2);
    expect(mockTx.set).toHaveBeenCalledTimes(0);
  });

  it('13. runTransaction DEADLINE_EXCEEDED: 5xx, lockRef.delete 0회, 재요청 시 200 Already processed, 차감 0회', async () => {
    runTransactionMock.mockRejectedValueOnce(new Error('DEADLINE_EXCEEDED'));
    const payload = { selectedModules: { core: true }, idempotencyKey: 'k-deadline' };
    const res1 = await postReq(payload);
    expect(res1.status).toBeGreaterThanOrEqual(500);
    expect(mockLockDelete).toHaveBeenCalledTimes(0);
    const res2 = await postReq(payload);
    expect(res2.status).toBe(200);
    expect((await res2.json()).message).toBe('Already processed');
    expect(mockTx.set).toHaveBeenCalledTimes(0);
  });

  it('14. SEC-4: Users 문서에만 serviceCredits 9,999,999 가 있고 회사 문서엔 없을 때 -> 크레딧 0 처리 (잔액 부족 400, 차감 쓰기 0회)', async () => {
    mockTx.get.mockImplementation(async (ref: any) => ({
      exists: false,
      data: () => ref.path?.includes('Companies') ? {} : ref.path?.includes('Users') ? { serviceCredits: 9999999 } : {},
    }));
    const res = await postReq({ selectedModules: { core: true }, idempotencyKey: 'k-user-credit-bypass-attempt' });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('부족합니다');
    expect(mockTx.set).toHaveBeenCalledTimes(0);
  });

  it('15. payments 문서에 purchased_modules(정렬), provider("credits"), 동일한 payment_id/paymentId 가 기록된다', async () => {
    setCreditsMock(100000, 100000);
    const res = await postReq({ selectedModules: { sales: true, core: true, scm: false }, idempotencyKey: 'k-purchased-modules' });
    expect(res.status).toBe(200);
    const paymentSetCall = mockTx.set.mock.calls.find((call: any[]) => call[1]?.provider === 'credits');
    expect(paymentSetCall).toBeDefined();
    const payload = paymentSetCall![1];
    expect(payload.purchased_modules).toEqual(['core', 'sales']);
    expect(payload.provider).toBe('credits');
    expect(payload.payment_id).toBe(payload.paymentId);
    expect(payload.payment_id.startsWith('CREDIT_')).toBe(true);
  });
});
