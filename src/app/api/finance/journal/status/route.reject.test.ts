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

describe('POST /api/finance/journal/status - REJECTED cases', () => {
  let docStore: Map<string, any>;
  let writes: Array<{ ref: any; data: any }>;

  beforeEach(() => {
    vi.clearAllMocks();
    docStore = new Map();
    writes = [];

    const mockDb = {
      collection: (colName: string) => ({
        doc: (docId: string) => ({
          collection: (subColName: string) => ({
            doc: (subDocId: string) => {
              const fullPath = `${colName}/${docId}/${subColName}/${subDocId}`;
              return {
                id: subDocId,
                path: fullPath,
                get: vi.fn(async () => {
                  const state = docStore.get(fullPath);
                  if (!state) return { exists: false, data: () => undefined };
                  return { exists: true, data: () => state };
                }),
              };
            },
          }),
        }),
      }),
      runTransaction: vi.fn(async (cb: any) => {
        const transaction = {
          get: vi.fn(async (ref: any) => ref.get()),
          update: vi.fn((ref: any, data: any) => {
            writes.push({ ref, data });
            const prev = docStore.get(ref.path) || {};
            docStore.set(ref.path, { ...prev, ...data });
          }),
        };
        return await cb(transaction);
      }),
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

  it('6. REJECTED 사유 없음(누락 또는 빈칸) → 400 에러 및 쓰기 0', async () => {
    setupAuth();
    docStore.set('Companies/COMP-A/JournalEntries/j-1', {
      status: 'DRAFT',
      total_amount: 50000,
      lines: [
        { account_code: '830', debit: 50000, credit: 0 },
        { account_code: '103', debit: 0, credit: 50000 },
      ],
    });

    const req = new NextRequest('http://localhost:3000/api/finance/journal/status', {
      method: 'POST',
      body: JSON.stringify({ id: 'j-1', status: 'REJECTED' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(writes).toHaveLength(0);
  });

  it('10. REJECTED 정상 사유 전송 시 rejected_by / rejected_reason 정상 기록', async () => {
    setupAuth();
    docStore.set('Companies/COMP-A/JournalEntries/j-rej', {
      status: 'DRAFT',
      total_amount: 20000,
      lines: [
        { account_code: '830', debit: 20000, credit: 0 },
        { account_code: '103', debit: 0, credit: 20000 },
      ],
    });

    const req = new NextRequest('http://localhost:3000/api/finance/journal/status', {
      method: 'POST',
      body: JSON.stringify({ id: 'j-rej', status: 'REJECTED', reason: '영수증 증빙 누락' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(writes[0].data.status).toBe('REJECTED');
    expect(writes[0].data.rejected_by).toBe('user-finance-1');
    expect(writes[0].data.rejected_reason).toBe('영수증 증빙 누락');
    expect(writes[0].data.rejected_at).toContain('+09:00');
  });

  it('11. status 필드 없는 전표 반려 요청 → 확정(POSTED)으로 간주되어 skipped 및 쓰기 0', async () => {
    setupAuth();
    docStore.set('Companies/COMP-A/JournalEntries/j-no-status', {
      total_amount: 30000,
      lines: [
        { account_code: '830', debit: 30000, credit: 0 },
        { account_code: '103', debit: 0, credit: 30000 },
      ],
    });

    const req = new NextRequest('http://localhost:3000/api/finance/journal/status', {
      method: 'POST',
      body: JSON.stringify({ id: 'j-no-status', status: 'REJECTED', reason: '반려 시도' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.updated).toEqual([]);
    expect(body.skipped).toEqual(['j-no-status']);
    expect(writes).toHaveLength(0);
  });
});
