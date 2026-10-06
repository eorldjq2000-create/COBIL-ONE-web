import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createFakeDb } from '@/lib/billing/testing/fakeDb';
import { POST } from './route';

const mocks = vi.hoisted(() => ({ verifyUser: vi.fn(), getAdminDb: vi.fn() }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'SERVER_TIMESTAMP' } }));
const CC = 'DUMMY-COMP-1';

describe('POST /api/portone/pay-with-credits', () => {
  let db: ReturnType<typeof createFakeDb>, runTransactionMock: any, mockTxGet: any;
  const postReq = (b: any) => POST(new NextRequest('http://localhost/api/portone/pay-with-credits', { method: 'POST', body: JSON.stringify(b) }));
  const idemKeys = () => [...db.store.keys()].filter((k) => k.startsWith('IdempotencyKeys/'));
  const setCreditsMock = (comp: number, user = 0, extra: Record<string, any> = {}) => {
    db = createFakeDb({
      [`Companies/${CC}`]: { serviceCredits: comp, activeModules: { core: { status: 'ACTIVE' }, scm: { status: 'ACTIVE' } } },
      'Users/dummy-uid-1': { company_code: CC, serviceCredits: user, role: 'master' },
      ...(Object.keys(extra).length > 0 ? { 'SystemConfig/Pricing': extra } : {}),
    });
    runTransactionMock = vi.fn(async (cb: any) => db.runTransaction(async (tx: any) => {
      const orig = tx.get.bind(tx);
      tx.get = (...a: any[]) => { mockTxGet(...a); return orig(...a); };
      return cb(tx);
    }));
    mocks.getAdminDb.mockReturnValue({ collection: db.collection, runTransaction: runTransactionMock });
  };
  beforeEach(() => {
    vi.clearAllMocks(); mockTxGet = vi.fn();
    mocks.verifyUser.mockResolvedValue({ uid: 'dummy-uid-1', userData: { company_code: CC, role: 'master' } });
    setCreditsMock(50000, 50000);
  });
  it('7. 미인증: rejects an unauthenticated credit-payment request before any database write', async () => {
    mocks.getAdminDb.mockClear(); mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await postReq({ totalAmount: 1000, selectedModules: { analytics: true } });
    expect(res.status).toBe(401);
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
    expect(db.writes.length).toBe(0);
  });
  it('1. 🔴 잔액 부족: 400 반환, db 쓰기 0건 + 회사 serviceCredits 불변 (3차 7번)', async () => {
    setCreditsMock(0, 5000);
    const res = await postReq({ selectedModules: { core: true }, idempotencyKey: 'k-insufficient' });
    expect(res.status).toBe(400); expect((await res.json()).error).toContain('부족합니다');
    expect(db.writes.length).toBe(0);
    expect(db.store.get(`Companies/${CC}`)?.serviceCredits).toBe(0);
  });
  it('2. 🔴 트랜잭션 사용: runTransaction이 호출되고 잔액 읽기가 tx.get으로 일어난다', async () => {
    const res = await postReq({ selectedModules: { core: true }, idempotencyKey: 'k-tx-verify' });
    expect(res.status).toBe(200);
    expect(runTransactionMock).toHaveBeenCalledTimes(1);
    expect(mockTxGet).toHaveBeenCalled();
    expect(db.writes.length).toBeGreaterThan(0);
  });
  it('3. 🔴 같은 idempotencyKey로 두 번 요청 시 2번째는 200 + 저장된 원결과, 차감 1회 (3차 7번)', async () => {
    const payload = { selectedModules: { core: true }, idempotencyKey: 'k-dup-1' };
    const res1 = await postReq(payload);
    expect(res1.status).toBe(200);
    const first = await res1.json();
    expect(first.success).toBe(true);
    expect(runTransactionMock).toHaveBeenCalledTimes(1);
    const writesBefore = db.writes.length;
    expect(writesBefore).toBeGreaterThan(0);
    const creditsAfterFirst = db.store.get(`Companies/${CC}`)!.serviceCredits;
    expect(creditsAfterFirst).toBe(first.remainingCredits);
    const res2 = await postReq(payload);
    expect(res2.status).toBe(200);
    expect(await res2.json()).toEqual(first);
    expect(runTransactionMock).toHaveBeenCalledTimes(2);
    expect(db.writes.length).toBe(writesBefore);
    expect(db.store.get(`Companies/${CC}`)!.serviceCredits).toBe(creditsAfterFirst);
  });
  it('4. 🔴 idempotencyKey 없음 시 400 반환, db 쓰기 0건 + 회사 serviceCredits 불변', async () => {
    const res = await postReq({ selectedModules: { core: true } });
    expect(res.status).toBe(400); expect((await res.json()).error).toBe('idempotencyKey is required');
    expect(runTransactionMock).toHaveBeenCalledTimes(0);
    expect(db.writes.length).toBe(0);
    expect(db.store.get(`Companies/${CC}`)?.serviceCredits).toBe(50000);
  });
  it('5. 🔴 회사 크레딧 우선, 회사 문서에 없으면 사용자 크레딧', async () => {
    setCreditsMock(100000, 0);
    const res = await postReq({ selectedModules: { core: true }, idempotencyKey: 'k-comp-first' });
    expect(res.status).toBe(200);
    expect((await res.json()).remainingCredits).toBe(90000);
    expect(db.writes).toHaveLength(6);
    expect(db.store.get(`Companies/${CC}`)!.serviceCredits).toBe(90000);
  });
  it('6. 정상 결제: remainingCredits가 맞고 응답 필드 3개(success, message, remainingCredits) 그대로', async () => {
    const res = await postReq({ selectedModules: { core: true, scm: true }, idempotencyKey: 'k-success' });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toHaveProperty('success', true); expect(json).toHaveProperty('message');
    expect(json).toHaveProperty('remainingCredits', 20000);
    expect(db.writes).toHaveLength(6);
    expect(db.store.get(`Companies/${CC}`)!.serviceCredits).toBe(20000);
  });
  it('8. priceCore: "abc" -> 400, db 쓰기 0건 + serviceCredits 불변, 멱등 키 문서 부존재', async () => {
    setCreditsMock(50000, 50000, { priceCore: 'abc' });
    const res = await postReq({ selectedModules: { core: true }, idempotencyKey: 'k-nan-price' });
    expect(res.status).toBe(400);
    expect(db.writes.length).toBe(0); expect(idemKeys()).toHaveLength(0);
    expect(db.store.get(`Companies/${CC}`)?.serviceCredits).toBe(50000);
  });
  it('9. role: "staff" -> 403, 트랜잭션 0회, db 쓰기 0건 + serviceCredits 불변', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'staff-uid', userData: { company_code: CC, role: 'staff' } });
    const res = await postReq({ selectedModules: { core: true }, idempotencyKey: 'k-staff-reject' });
    expect(res.status).toBe(403);
    expect(runTransactionMock).toHaveBeenCalledTimes(0);
    expect(db.writes.length).toBe(0);
    expect(db.store.get(`Companies/${CC}`)?.serviceCredits).toBe(50000);
  });
  it('10. 정상 결제: 차감액이 discountedPrice와 같고 remainingCredits = credits - discountedPrice (모듈 3개 10% 할인)', async () => {
    setCreditsMock(100000, 100000);
    const res = await postReq({ selectedModules: { core: true, scm: true, production: true, sales: true }, idempotencyKey: 'k-discount-10' });
    expect(res.status).toBe(200);
    expect((await res.json()).remainingCredits).toBe(32500);
    expect(db.writes).toHaveLength(6);
    expect(db.store.get(`Companies/${CC}`)!.serviceCredits).toBe(32500);
  });
  it('11. selectedModules: { constructor: true } -> 400 Unknown module, db 쓰기 0건 + 불변', async () => {
    const res = await postReq({ selectedModules: { constructor: true }, idempotencyKey: 'k-unknown-mod' });
    expect(res.status).toBe(400); expect((await res.json()).error).toContain('Unknown module');
    expect(db.writes.length).toBe(0);
    expect(db.store.get(`Companies/${CC}`)?.serviceCredits).toBe(50000);
  });
  it('12. 잔액 부족 400 후 같은 idempotencyKey 재요청 시 다시 400, 멱등 키가 남지 않는다', async () => {
    setCreditsMock(0, 5000);
    const payload = { selectedModules: { core: true }, idempotencyKey: 'k-retry-insufficient' };
    const res1 = await postReq(payload);
    expect(res1.status).toBe(400);
    expect(db.writes.length).toBe(0); expect(idemKeys()).toHaveLength(0);
    expect(db.store.get(`Companies/${CC}`)?.serviceCredits).toBe(0);
    const res2 = await postReq(payload);
    expect(res2.status).toBe(400); expect((await res2.json()).error).toContain('부족합니다');
    expect(db.writes.length).toBe(0); expect(idemKeys()).toHaveLength(0);
    expect(db.store.get(`Companies/${CC}`)?.serviceCredits).toBe(0);
  });
  it('13. runTransaction DEADLINE_EXCEEDED: 5xx, 아무것도 커밋되지 않고 재요청은 새로 한 번만 차감', async () => {
    runTransactionMock.mockRejectedValueOnce(new Error('DEADLINE_EXCEEDED'));
    const payload = { selectedModules: { core: true }, idempotencyKey: 'k-deadline' };
    const res1 = await postReq(payload);
    expect(res1.status).toBeGreaterThanOrEqual(500);
    expect(db.writes.length).toBe(0); expect(idemKeys()).toHaveLength(0);
    expect(db.store.get(`Companies/${CC}`)?.serviceCredits).toBe(50000);
    const res2 = await postReq(payload);
    expect(res2.status).toBe(200);
    expect((await res2.json()).remainingCredits).toBe(40000);
    expect(db.writes.length).toBeGreaterThan(0);
    expect(db.store.get(`Companies/${CC}`)!.serviceCredits).toBe(40000);
  });
  it('14. SEC-4: Users 문서에만 serviceCredits 9,999,999 가 있고 회사 문서엔 없을 때 -> 크레딧 0 처리', async () => {
    db = createFakeDb({ [`Companies/${CC}`]: {}, 'Users/dummy-uid-1': { company_code: CC, serviceCredits: 9999999 } });
    mocks.getAdminDb.mockReturnValue({ collection: db.collection, runTransaction: db.runTransaction });
    const res = await postReq({ selectedModules: { core: true }, idempotencyKey: 'k-user-credit-bypass-attempt' });
    expect(res.status).toBe(400); expect((await res.json()).error).toContain('부족합니다');
    expect(db.writes.length).toBe(0);
    expect(db.store.get(`Companies/${CC}`)?.serviceCredits).toBeUndefined();
  });
  it('15. payments 문서에 purchased_modules(정렬), provider("credits"), 동일한 payment_id/paymentId 가 기록된다', async () => {
    setCreditsMock(100000, 100000);
    const res = await postReq({ selectedModules: { sales: true, core: true, scm: false }, idempotencyKey: 'k-purchased-modules' });
    expect(res.status).toBe(200);
    const paymentSetCall = db.writes.find((w) => w.data?.provider === 'credits');
    expect(paymentSetCall).toBeDefined();
    const payload = paymentSetCall!.data;
    expect(payload.purchased_modules).toEqual(['core', 'sales']);
    expect(payload.provider).toBe('credits');
    expect(payload.payment_id).toBe(payload.paymentId);
    expect(payload.payment_id.startsWith('CREDIT_')).toBe(true);
  });
  it('16. 커밋 후 오류 시나리오: 재요청 시 원결과 반환·차감 1회 (3차 7번)', async () => {
    const payload = { selectedModules: { core: true }, idempotencyKey: 'k-post-commit-err' };
    let shouldThrow = true;
    runTransactionMock = vi.fn(async (cb: any) => {
      const res = await db.runTransaction(cb);
      if (shouldThrow) { shouldThrow = false; throw new Error('POST_COMMIT_NETWORK_TIMEOUT'); }
      return res;
    });
    mocks.getAdminDb.mockReturnValue({ collection: db.collection, runTransaction: runTransactionMock });
    const res1 = await postReq(payload);
    expect(res1.status).toBeGreaterThanOrEqual(500);
    const writesAfterFirst = db.writes.length;
    expect(writesAfterFirst).toBeGreaterThan(0);
    expect(db.store.get(`Companies/${CC}`)!.serviceCredits).toBe(40000);
    const res2 = await postReq(payload);
    expect(res2.status).toBe(200);
    const secondJson = await res2.json();
    expect(secondJson.success).toBe(true);
    expect(secondJson.remainingCredits).toBe(40000);
    expect(runTransactionMock).toHaveBeenCalledTimes(2);
    expect(db.writes.length).toBe(writesAfterFirst);
    expect(db.store.get(`Companies/${CC}`)!.serviceCredits).toBe(40000);
  });
});
