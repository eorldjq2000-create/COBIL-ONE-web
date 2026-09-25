import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  getEffectivePermissionBreakdownBatch: vi.fn(),
  logWORMEvent: vi.fn().mockResolvedValue({ logId: 'w1' }),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
  getEffectivePermissionBreakdownBatch: mocks.getEffectivePermissionBreakdownBatch,
}));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));

import { POST } from './route';

const postReq = (body: Record<string, unknown>) =>
  new NextRequest('http://localhost/api/finance/budget/entries', { method: 'POST', body: JSON.stringify(body) });

describe('Budget Entries Route - Branch Scope Validation', () => {
  let dbStore: Record<string, any>;
  let batchUpdates: Array<{ ref: any; data: any }>;
  let batchCommitCalled: boolean;

  const mockDb = {
    collection: (col: string) => ({
      doc: (docId: string) => ({
        collection: (subCol: string) => ({
          doc: (subId: string) => ({
            id: subId,
            ref: { id: subId, path: `${col}/${docId}/${subCol}/${subId}` },
            get: vi.fn(async () => ({
              exists: !!dbStore[`${col}/${docId}/${subCol}/${subId}`],
              data: () => dbStore[`${col}/${docId}/${subCol}/${subId}`],
              id: subId,
              ref: { id: subId, path: `${col}/${docId}/${subCol}/${subId}` },
            })),
          }),
          get: vi.fn(async () => {
            const docs = Object.entries(dbStore)
              .filter(([k]) => k.startsWith(`${col}/${docId}/${subCol}/`))
              .map(([k, d]) => ({ id: k.split('/').pop()!, data: () => d, ref: { id: k.split('/').pop()!, path: k } }));
            return { docs };
          }),
        }),
      }),
    }),
    batch: () => ({
      update: (ref: any, data: any) => { batchUpdates.push({ ref, data }); },
      commit: vi.fn(async () => {
        batchCommitCalled = true;
        for (const u of batchUpdates) {
          const k = u.ref.path || u.ref.id;
          dbStore[k] = { ...(dbStore[k] || {}), ...u.data };
        }
      }),
    }),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    batchUpdates = [];
    batchCommitCalled = false;
    dbStore = {
      'Companies/CC/Departments/d_seoul': { dept_name: '서울영업부', branch: '서울본사' },
      'Companies/CC/Departments/d_busan': { dept_name: '부산영업부', branch: '부산지점' },
      'Companies/CC/JournalEntries/j_seoul': {
        branch: '서울본사',
        department_id: 'd_seoul',
        status: 'POSTED',
        lines: [{ account_code: '812', debit: 50000, credit: 0 }],
      },
      'Companies/CC/JournalEntries/j_busan': {
        branch: '부산지점',
        department_id: 'd_busan',
        status: 'POSTED',
        lines: [{ account_code: '812', debit: 50000, credit: 0 }],
      },
    };
    mocks.getAdminDb.mockReturnValue(mockDb);
    mocks.verifyUser.mockResolvedValue({
      uid: 'fin_busan',
      userData: { company_code: 'CC', branch: '부산지점' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.getEffectivePermissionBreakdownBatch.mockResolvedValue([
      { moduleKey: 'canViewFinance', allowed: true },
      { moduleKey: 'canWriteFinance', allowed: true },
    ]);
  });

  it('부산 재무가 서울 전표 재배정 시 400 ENTRY_NOT_ASSIGNABLE 및 쓰기 0건', async () => {
    const res = await POST(postReq({
      action: 'ASSIGN',
      journal_ids: ['j_seoul'],
      department_id: 'd_busan',
    }));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe('ENTRY_NOT_ASSIGNABLE');
    expect(batchCommitCalled).toBe(false);
    expect(batchUpdates.length).toBe(0);
  });

  it('부산 재무가 서울 부서로 재배정 시 400 ENTRY_NOT_ASSIGNABLE 및 쓰기 0건', async () => {
    const res = await POST(postReq({
      action: 'ASSIGN',
      journal_ids: ['j_busan'],
      department_id: 'd_seoul',
    }));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe('ENTRY_NOT_ASSIGNABLE');
    expect(batchCommitCalled).toBe(false);
    expect(batchUpdates.length).toBe(0);
  });

  it('부산 재무가 자기 지점 전표를 자기 지점 부서로 재배정 시 200 성공', async () => {
    const res = await POST(postReq({
      action: 'ASSIGN',
      journal_ids: ['j_busan'],
      department_id: 'd_busan',
    }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.skipped_same).toBe(1);
  });
});
