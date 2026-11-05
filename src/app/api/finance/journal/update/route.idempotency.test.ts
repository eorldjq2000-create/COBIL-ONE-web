import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));

const store = new Map<string, any>();
function makeRef(path: string): any {
  return {
    id: path.split('/').pop(),
    path,
    collection: (col: string) => ({ doc: (id: string) => makeRef(`${path}/${col}/${id}`) }),
  };
}

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {
    collection: (col: string) => ({ doc: (id: string) => makeRef(`${col}/${id}`) }),
    runTransaction: async (cb: any) => {
      const tx = {
        get: vi.fn(async (ref: any) => ({
          exists: store.has(ref.path),
          data: () => store.get(ref.path),
        })),
        set: vi.fn((ref: any, data: any, opts?: any) => {
          const prev = opts?.merge ? store.get(ref.path) || {} : {};
          store.set(ref.path, { ...prev, ...data });
        }),
      };
      return cb(tx);
    },
  },
}));

import { POST } from './route';

const makeReq = (body: any) =>
  new NextRequest('http://localhost/api/finance/journal/update', {
    method: 'POST',
    body: JSON.stringify(body),
  });

describe('POST /api/finance/journal/update idempotency (sec12-12)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    store.clear();
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_1',
      userData: { company_code: 'COMP_A', role: 'admin' },
    });
  });

  const setupDoc = (id: string, data: any) => {
    store.set(`Companies/COMP_A/JournalEntries/${id}`, {
      status: 'DRAFT', date: '2026-10-15', description: '기본 전표', version: 1, ...data,
    });
  };

  it('1. 키 없음: 허용 및 [idem-missing] finance/journal/update 경고 로그', async () => {
    setupDoc('j1', { description: '초기 전표' });
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const res = await POST(makeReq({ id: 'j1', payload: { description: '키없는 수정', version: 1 } }));
    expect(res.status).toBe(200);
    expect(warnSpy).toHaveBeenCalledWith('[idem-missing] finance/journal/update');
    expect(store.get('Companies/COMP_A/JournalEntries/j1').description).toBe('키없는 수정');
    warnSpy.mockRestore();
  });

  it('2. 같은 키·같은 본문 두 번: version 1회만 증가 및 재생 응답 200', async () => {
    setupDoc('j1', { description: '원래 전표' });
    const reqBody = { id: 'j1', payload: { description: '수정1', version: 1 }, idempotencyKey: 'idem-key-1' };
    const res1 = await POST(makeReq(reqBody));
    expect(res1.status).toBe(200);
    expect((await res1.json()).message).toBe('Journal updated successfully');
    expect(store.get('Companies/COMP_A/JournalEntries/j1').version).toBe(2);

    const res2 = await POST(makeReq(reqBody));
    expect(res2.status).toBe(200);
    expect((await res2.json()).message).toBe('Already processed');
    expect(store.get('Companies/COMP_A/JournalEntries/j1').version).toBe(2);
  });

  it('3. 같은 키·다른 본문: 409 IDEMPOTENCY_KEY_REUSED', async () => {
    setupDoc('j1', {});
    await POST(makeReq({ id: 'j1', payload: { description: 'A', version: 1 }, idempotencyKey: 'idem-key-dup' }));
    const res2 = await POST(makeReq({ id: 'j1', payload: { description: 'B', version: 1 }, idempotencyKey: 'idem-key-dup' }));
    expect(res2.status).toBe(409);
    expect((await res2.json()).code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('4. 동시 두 요청: Promise.all 실행 시 쓰기 1회 및 정상 처리', async () => {
    setupDoc('j1', {});
    const reqBody = { id: 'j1', payload: { description: '동시 수정', version: 1 }, idempotencyKey: 'idem-conc-1' };
    const [res1, res2] = await Promise.all([POST(makeReq(reqBody)), POST(makeReq(reqBody))]);
    expect([res1.status, res2.status]).toEqual([200, 200]);
    expect(store.get('Companies/COMP_A/JournalEntries/j1').version).toBe(2);
  });

  it('5. 월마감 409 후 같은 키 재시도: 키가 남지 않아 정상 재시도 성공', async () => {
    setupDoc('j1', { date: '2026-08-10' });
    store.set('Companies/COMP_A/AccountingLocks/2026-08', { locked: true });
    const reqBody = { id: 'j1', payload: { description: '마감월 수정', version: 1 }, idempotencyKey: 'idem-retry-1' };
    const res1 = await POST(makeReq(reqBody));
    expect(res1.status).toBe(409);

    store.delete('Companies/COMP_A/AccountingLocks/2026-08');
    const res2 = await POST(makeReq(reqBody));
    expect(res2.status).toBe(200);
    expect(store.get('Companies/COMP_A/JournalEntries/j1').version).toBe(2);
  });

  it('6. 다른 회사·uid 같은 raw 키 분리', async () => {
    setupDoc('j1', {});
    store.set('Companies/COMP_B/JournalEntries/j1', { status: 'DRAFT', version: 1 });
    await POST(makeReq({ id: 'j1', payload: { description: 'A사 수정', version: 1 }, idempotencyKey: 'shared-raw-key' }));

    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user_2', userData: { company_code: 'COMP_B', role: 'admin' },
    });
    const resB = await POST(makeReq({ id: 'j1', payload: { description: 'B사 수정', version: 1 }, idempotencyKey: 'shared-raw-key' }));
    expect(resB.status).toBe(200);
    expect(store.get('Companies/COMP_B/JournalEntries/j1').description).toBe('B사 수정');
  });

  it('7. 키 형식 위반 400 IDEMPOTENCY_KEY_INVALID', async () => {
    setupDoc('j1', {});
    const res = await POST(makeReq({ id: 'j1', payload: { description: 'x' }, idempotencyKey: 'key with spaces' }));
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('IDEMPOTENCY_KEY_INVALID');
  });

  it('8. APPROVED 전표 409 유지 및 낡은 version 409', async () => {
    setupDoc('j_appr', { status: 'APPROVED', version: 1 });
    const res1 = await POST(makeReq({ id: 'j_appr', payload: { description: '승인 수정' }, idempotencyKey: 'k-appr' }));
    expect(res1.status).toBe(409);

    setupDoc('j_ver', { version: 5 });
    const res2 = await POST(makeReq({ id: 'j_ver', payload: { version: 2 }, idempotencyKey: 'k-ver' }));
    expect(res2.status).toBe(409);
  });
});
