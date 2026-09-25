import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  logWORMEvent: vi.fn().mockResolvedValue({ logId: 'worm-1', wormHash: 'hash-1' }),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));

import { POST } from './route';

describe('POST /api/finance/journal/status', () => {
  let docStore: Map<string, any>;
  let writes: Array<{ ref: any; data: any }>;

  beforeEach(() => {
    vi.clearAllMocks();
    docStore = new Map();
    writes = [];

    const mockDb = {
      collection: (c: string) => ({
        doc: (d: string) => ({
          collection: (s: string) => ({
            doc: (id: string) => {
              const path = `${c}/${d}/${s}/${id}`;
              return { id, path, get: vi.fn(async () => ({ exists: docStore.has(path), data: () => docStore.get(path) })) };
            },
          }),
        }),
      }),
      runTransaction: vi.fn(async (cb: any) => cb({
        get: vi.fn(async (ref: any) => ref.get()),
        update: vi.fn((ref: any, data: any) => {
          writes.push({ ref, data });
          docStore.set(ref.path, { ...(docStore.get(ref.path) || {}), ...data });
        }),
      })),
    };

    mocks.getAdminDb.mockReturnValue(mockDb);
  });

  const setupAuth = (role = 'admin', canWriteFinance = true) => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-finance-1',
      userData: { company_code: 'COMP-A', role, name: '김회계' },
    });
    mocks.checkWritePermission.mockResolvedValue(canWriteFinance);
  };

  it('1. 사원 (권한 없음) → 403 거부 및 쓰기 0', async () => {
    setupAuth('staff', false);
    const req = new NextRequest('http://localhost:3000/api/finance/journal/status', {
      method: 'POST',
      body: JSON.stringify({ id: 'j-1', status: 'POSTED' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('canWriteFinance');
    expect(writes).toHaveLength(0);
  });

  it('2. DRAFT → POSTED 성공 및 confirmed_by / confirmed_at(KST ISO) 기록', async () => {
    setupAuth();
    docStore.set('Companies/COMP-A/JournalEntries/j-1', {
      status: 'DRAFT', total_amount: 50000,
      lines: [{ account_code: '830', debit: 50000, credit: 0 }, { account_code: '103', debit: 0, credit: 50000 }],
    });

    const req = new NextRequest('http://localhost:3000/api/finance/journal/status', {
      method: 'POST',
      body: JSON.stringify({ id: 'j-1', status: 'POSTED' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.updated).toEqual(['j-1']);
    expect(body.skipped).toEqual([]);
    expect(writes).toHaveLength(1);
    expect(writes[0].data.status).toBe('POSTED');
    expect(writes[0].data.confirmed_by).toBe('user-finance-1');
    expect(writes[0].data.confirmed_at).toContain('+09:00');
    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(1);
  });

  it('3. 이미 POSTED → skipped 및 쓰기 0 (멱등성)', async () => {
    setupAuth();
    docStore.set('Companies/COMP-A/JournalEntries/j-posted', {
      status: 'POSTED', total_amount: 50000,
      lines: [{ account_code: '830', debit: 50000, credit: 0 }, { account_code: '103', debit: 0, credit: 50000 }],
    });

    const req = new NextRequest('http://localhost:3000/api/finance/journal/status', {
      method: 'POST',
      body: JSON.stringify({ ids: ['j-posted'], status: 'POSTED' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.updated).toEqual([]);
    expect(body.skipped).toEqual(['j-posted']);
    expect(writes).toHaveLength(0);
  });

  it('4. POSTED → DRAFT 요청 → 400 (zod 검증 실패)', async () => {
    setupAuth();
    const req = new NextRequest('http://localhost:3000/api/finance/journal/status', {
      method: 'POST',
      body: JSON.stringify({ id: 'j-1', status: 'DRAFT' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(writes).toHaveLength(0);
  });

  it('5. 차대 불일치 DRAFT 확정 요청 시 409 및 쓰기 0', async () => {
    setupAuth();
    docStore.set('Companies/COMP-A/JournalEntries/j-unbalanced', {
      status: 'DRAFT', total_amount: 50000,
      lines: [{ account_code: '830', debit: 50000, credit: 0 }, { account_code: '103', debit: 0, credit: 40000 }],
    });

    const req = new NextRequest('http://localhost:3000/api/finance/journal/status', {
      method: 'POST',
      body: JSON.stringify({ ids: ['j-unbalanced'], status: 'POSTED' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.unbalanced_ids).toEqual(['j-unbalanced']);
    expect(writes).toHaveLength(0);
  });

  it('7. 다른 회사 문서 id → 404 (토큰 회사 경로로만 조회)', async () => {
    setupAuth();
    docStore.set('Companies/COMP-B/JournalEntries/j-other', {
      status: 'DRAFT', total_amount: 50000,
      lines: [{ account_code: '830', debit: 50000, credit: 0 }, { account_code: '103', debit: 0, credit: 50000 }],
    });

    const req = new NextRequest('http://localhost:3000/api/finance/journal/status', {
      method: 'POST',
      body: JSON.stringify({ id: 'j-other', status: 'POSTED' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(404);
    expect(writes).toHaveLength(0);
  });

  it('8. 101개 초과 ids 요청 → 400 에러', async () => {
    setupAuth();
    const ids = Array.from({ length: 101 }, (_, i) => `j-${i}`);
    const req = new NextRequest('http://localhost:3000/api/finance/journal/status', {
      method: 'POST',
      body: JSON.stringify({ ids, status: 'POSTED' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(writes).toHaveLength(0);
  });

  it('9. APPROVED 레거시 status 전송 시 POSTED로 자동 치환되어 성공', async () => {
    setupAuth();
    docStore.set('Companies/COMP-A/JournalEntries/j-legacy', {
      status: 'DRAFT', total_amount: 20000,
      lines: [{ account_code: '830', debit: 20000, credit: 0 }, { account_code: '103', debit: 0, credit: 20000 }],
    });

    const req = new NextRequest('http://localhost:3000/api/finance/journal/status', {
      method: 'POST',
      body: JSON.stringify({ id: 'j-legacy', status: 'APPROVED' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(writes[0].data.status).toBe('POSTED');
  });
});
