import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { POST } from './route';

describe('POST /api/portone/pay-with-credits', () => {
  let createdKeys: Set<string>;
  let mockTx: { get: any; set: any };
  let runTransactionMock: any;

  const postReq = (body: any) =>
    POST(new NextRequest('http://localhost/api/portone/pay-with-credits', {
      method: 'POST',
      body: JSON.stringify(body),
    }));

  beforeEach(() => {
    vi.clearAllMocks();
    createdKeys = new Set<string>();
    mockTx = { get: vi.fn(), set: vi.fn() };
    runTransactionMock = vi.fn(async (cb: any) => cb(mockTx));

    mocks.verifyUser.mockResolvedValue({
      uid: 'dummy-uid-1',
      userData: { company_code: 'dummy-comp-1', role: 'master' },
    });

    mockTx.get.mockImplementation(async (ref: any) => {
      if (ref.path?.includes('Companies')) return { data: () => ({ serviceCredits: 50000 }) };
      if (ref.path?.includes('Users')) return { data: () => ({ serviceCredits: 50000 }) };
      return { exists: false, data: () => ({}) };
    });

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((docId?: string) => {
          const actualId = docId || `auto-id-${Math.random()}`;
          const docRef = { id: actualId, path: `${colName}/${actualId}` };
          if (colName === 'IdempotencyKeys') {
            return {
              ...docRef,
              create: vi.fn(async () => {
                if (createdKeys.has(actualId)) {
                  const err: any = new Error('Already exists');
                  err.code = 6;
                  throw err;
                }
                createdKeys.add(actualId);
                return { writeTime: new Date() };
              }),
            };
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
    mockTx.get.mockImplementation(async (ref: any) => {
      if (ref.path.includes('Users')) return { data: () => ({ serviceCredits: 5000 }) };
      return { data: () => ({ serviceCredits: 0 }), exists: false };
    });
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
  });

  it('4. 🔴 idempotencyKey 없음 시 400 반환, 차감 0회', async () => {
    const res = await postReq({ selectedModules: { core: true } });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('idempotencyKey is required');
    expect(runTransactionMock).toHaveBeenCalledTimes(0);
    expect(mockTx.set).toHaveBeenCalledTimes(0);
  });

  it('5. 🔴 회사 크레딧 우선, 회사 문서에 없으면 사용자 크레딧', async () => {
    mockTx.get.mockImplementation(async (ref: any) => {
      if (ref.path.includes('Companies')) return { data: () => ({ serviceCredits: 100000 }) };
      if (ref.path.includes('Users')) return { data: () => ({ serviceCredits: 0 }) };
      return { exists: false, data: () => ({}) };
    });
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
    mockTx.get.mockImplementation(async (ref: any) => {
      if (ref.path?.includes('Companies')) return { data: () => ({ serviceCredits: 50000 }) };
      if (ref.path?.includes('Users')) return { data: () => ({ serviceCredits: 50000 }) };
      if (ref.path?.includes('SystemConfig')) return { exists: true, data: () => ({ priceCore: 'abc' }) };
      return { exists: false, data: () => ({}) };
    });
    const res = await postReq({ selectedModules: { core: true }, idempotencyKey: 'k-nan-price' });
    expect(res.status).toBe(400);
    expect(mockTx.set).toHaveBeenCalledTimes(0);
    expect(createdKeys.has('k-nan-price')).toBe(true);
  });

  it('9. role: "staff" -> 403, lockRef.create 0회, tx.set 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'staff-uid',
      userData: { company_code: 'dummy-comp-1', role: 'staff' },
    });
    const res = await postReq({ selectedModules: { core: true }, idempotencyKey: 'k-staff-reject' });
    expect(res.status).toBe(403);
    expect(createdKeys.has('k-staff-reject')).toBe(false);
    expect(mockTx.set).toHaveBeenCalledTimes(0);
  });

  it('10. 정상 결제: 차감액이 discountedPrice와 같고 remainingCredits = credits - discountedPrice (모듈 3개 10% 할인)', async () => {
    mockTx.get.mockImplementation(async (ref: any) => {
      if (ref.path?.includes('Companies')) return { data: () => ({ serviceCredits: 100000 }) };
      if (ref.path?.includes('Users')) return { data: () => ({ serviceCredits: 100000 }) };
      return { exists: false, data: () => ({}) };
    });
    const res = await postReq({
      selectedModules: { core: true, scm: true, production: true, sales: true },
      idempotencyKey: 'k-discount-10',
    });
    expect(res.status).toBe(200);
    expect((await res.json()).remainingCredits).toBe(32500);
    expect(mockTx.set).toHaveBeenCalledTimes(4);
  });

  it('11. selectedModules: { constructor: true } -> 400 Unknown module, tx.set 0회', async () => {
    const res = await postReq({
      selectedModules: { constructor: true },
      idempotencyKey: 'k-unknown-mod',
    });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('Unknown module');
    expect(mockTx.set).toHaveBeenCalledTimes(0);
  });
});
