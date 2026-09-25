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

import { GET as getEntries, POST as postEntries } from './entries/route';
import { GET as getBudget } from './route';

describe('Budget API Integration Test (budgetApi.test)', () => {
  let dbStore: Record<string, any>;
  let batchUpdates: Array<{ ref: any; data: any }>;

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
          where: (f: string, op: string, val: any) => {
            const getDocs = async () => {
              const docs = Object.entries(dbStore)
                .filter(([k]) => k.startsWith(`${col}/${docId}/${subCol}/`))
                .map(([k, d]) => ({ id: k.split('/').pop()!, data: () => d, ref: { id: k.split('/').pop()!, path: k } }));
              return { docs };
            };
            return {
              where: () => ({
                select: () => ({ get: vi.fn(getDocs) }),
                get: vi.fn(getDocs),
              }),
              select: () => ({ get: vi.fn(getDocs) }),
              get: vi.fn(getDocs),
            };
          },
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
    dbStore = {
      'Companies/CC/Departments/d1': { dept_name: '영업부', branch: '본사' },
      'Companies/CC/Departments/d2': { dept_name: '개발부', branch: '본사' },
      'Companies/CC/Budgets/2026_d1': { year: '2026', dept_id: 'd1', total_allocated: 20000000 },
      'Companies/CC/Budgets/2026_d2': { year: '2026', dept_id: 'd2', total_allocated: 10000000 },
    };
    mocks.getAdminDb.mockReturnValue(mockDb);
    mocks.verifyUser.mockResolvedValue({ uid: 'fin_mgr', userData: { company_code: 'CC', branch: '본사' } });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.getEffectivePermissionBreakdownBatch.mockResolvedValue([
      { moduleKey: 'canViewFinance', allowed: true }, { moduleKey: 'canWriteFinance', allowed: true },
    ]);
  });

  it('ASSIGN 이동 후 전사 예산 실적 합계 불변 검증', async () => {
    // 1. 미배정 전표 2건 등록
    dbStore['Companies/CC/JournalEntries/j1'] = {
      date: '2026-05-01', department_id: null, status: 'POSTED', branch: '본사',
      lines: [{ account_code: '813', debit: 300000, credit: 0 }],
    };
    dbStore['Companies/CC/JournalEntries/j2'] = {
      date: '2026-05-02', department_id: 'd1', status: 'POSTED', branch: '본사',
      lines: [{ account_code: '813', debit: 500000, credit: 0 }],
    };

    // 2. 초기 예산 요약 확인: d1 실적 500,000 / 미배정 300,000 / 전사 총합 500,000
    const bRes1 = await getBudget(new NextRequest('http://localhost/api/finance/budget?year=2026'));
    const bJson1 = await bRes1.json();
    expect(bJson1.lines.find((l: any) => l.dept_id === 'd1').actual).toBe(500000);
    expect(bJson1.unassigned.amount).toBe(300000);

    // 3. j1 전표를 영업부(d1)로 재배정
    const assignReq = new NextRequest('http://localhost/api/finance/budget/entries', {
      method: 'POST',
      body: JSON.stringify({ action: 'ASSIGN', journal_ids: ['j1'], department_id: 'd1' }),
    });
    const assignRes = await postEntries(assignReq);
    expect(assignRes.status).toBe(200);

    // 4. 재조회 시: d1 실적은 800,000으로 증가, 미배정은 0으로 감소
    const bRes2 = await getBudget(new NextRequest('http://localhost/api/finance/budget?year=2026'));
    const bJson2 = await bRes2.json();
    expect(bJson2.lines.find((l: any) => l.dept_id === 'd1').actual).toBe(800000);
    expect(bJson2.unassigned.amount).toBe(0);
    // 전체 비용 발생 합(500,000 + 300,000 = 800,000)은 그대로 보존됨
  });

  it('entries 권한 및 기본 제약 검증', async () => {
    // 1. 재무 권한 없으면 ASSIGN 거부
    mocks.checkWritePermission.mockResolvedValue(false);
    const deniedReq = new NextRequest('http://localhost/api/finance/budget/entries', {
      method: 'POST',
      body: JSON.stringify({ action: 'ASSIGN', journal_ids: ['j1'], department_id: 'd1' }),
    });
    const deniedRes = await postEntries(deniedReq);
    expect(deniedRes.status).toBe(403);
  });
});
