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

import { GET, POST } from './route';

const getReq = (query: string) => new NextRequest(`http://localhost/api/finance/budget/entries?${query}`, { method: 'GET' });
const postReq = (body: Record<string, unknown>) =>
  new NextRequest('http://localhost/api/finance/budget/entries', { method: 'POST', body: JSON.stringify(body) });

describe('Budget Entries Route GET / POST', () => {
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
          where: (f: string, op: string, val: any) => ({
            where: () => ({ get: vi.fn(async () => ({ docs: [] })) }),
            get: vi.fn(async () => {
              const docs = Object.entries(dbStore)
                .filter(([k]) => k.startsWith(`${col}/${docId}/${subCol}/`))
                .map(([k, d]) => ({ id: k.split('/').pop()!, data: () => d, ref: { id: k.split('/').pop()!, path: k } }))
                .filter(d => (d.data() as any)[f] === val);
              return { docs };
            }),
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
      'Companies/CC/Departments/d1': { dept_name: '영업부', branch: '본사', head_uid: 'head_1' },
      'Companies/CC/Departments/d2': { dept_name: '개발부', branch: '본사' },
    };
    mocks.getAdminDb.mockReturnValue(mockDb);
  });

  describe('GET /api/finance/budget/entries', () => {
    it('필터 개수가 1개가 아니면 400 거부 (0개 또는 2개 이상)', async () => {
      mocks.verifyUser.mockResolvedValue({ uid: 'fin', userData: { company_code: 'CC' } });
      mocks.getEffectivePermissionBreakdownBatch.mockResolvedValue([{ moduleKey: 'canViewFinance', allowed: true }]);

      const res0 = await GET(getReq('year=2026'));
      expect(res0.status).toBe(400);

      const res2 = await GET(getReq('year=2026&unassigned=1&pending=1'));
      expect(res2.status).toBe(400);
    });

    it('일반 직원이 unassigned 조회 시 403 거부', async () => {
      mocks.verifyUser.mockResolvedValue({ uid: 'staff', userData: { company_code: 'CC' } });
      mocks.getEffectivePermissionBreakdownBatch.mockResolvedValue([
        { moduleKey: 'canViewFinance', allowed: false }, { moduleKey: 'canWriteFinance', allowed: false },
      ]);
      const res = await GET(getReq('year=2026&unassigned=1'));
      expect(res.status).toBe(403);
    });

    it('200행 초과 시 truncated: true 반환', async () => {
      mocks.verifyUser.mockResolvedValue({ uid: 'fin', userData: { company_code: 'CC' } });
      mocks.getEffectivePermissionBreakdownBatch.mockResolvedValue([{ moduleKey: 'canViewFinance', allowed: true }]);

      for (let i = 0; i < 205; i++) {
        dbStore[`Companies/CC/JournalEntries/j_${i}`] = {
          date: '2026-04-01', department_id: 'd1', status: 'POSTED',
          lines: [{ account_code: '813', debit: 1000, credit: 0 }],
        };
      }
      const res = await GET(getReq('year=2026&department_id=d1'));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.entries.length).toBe(200);
      expect(json.truncated).toBe(true);
    });
  });

  describe('POST /api/finance/budget/entries (ASSIGN & MARK_REVIEWED)', () => {
    beforeEach(() => {
      mocks.verifyUser.mockResolvedValue({ uid: 'fin_mgr', userData: { company_code: 'CC' } });
      mocks.checkWritePermission.mockResolvedValue(true);
    });

    it('권한 없을 시 403 및 쓰기 0회', async () => {
      mocks.checkWritePermission.mockResolvedValue(false);
      const res = await POST(postReq({ action: 'ASSIGN', journal_ids: ['j1'], department_id: 'd1' }));
      expect(res.status).toBe(403);
      expect(batchUpdates.length).toBe(0);
    });

    it('101건 요청 시 400 거부', async () => {
      const ids = Array.from({ length: 101 }, (_, i) => `j_${i}`);
      const res = await POST(postReq({ action: 'ASSIGN', journal_ids: ids, department_id: 'd1' }));
      expect(res.status).toBe(400);
    });

    it('하나라도 VOID 또는 비8xx이면 400 ENTRY_NOT_ASSIGNABLE 및 쓰기 0회', async () => {
      dbStore['Companies/CC/JournalEntries/j_valid'] = { status: 'POSTED', lines: [{ account_code: '813', debit: 1000, credit: 0 }] };
      dbStore['Companies/CC/JournalEntries/j_void'] = { status: 'VOID', lines: [{ account_code: '813', debit: 1000, credit: 0 }] };

      const res = await POST(postReq({ action: 'ASSIGN', journal_ids: ['j_valid', 'j_void'], department_id: 'd1' }));
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.code).toBe('ENTRY_NOT_ASSIGNABLE');
      expect(json.invalid_ids).toContain('j_void');
      expect(batchUpdates.length).toBe(0);
    });

    it('ASSIGN: 이미 같은 부서면 skipped_same 증가, 다르면 moved 증가', async () => {
      dbStore['Companies/CC/JournalEntries/j1'] = { department_id: 'd1', status: 'POSTED', lines: [{ account_code: '813', debit: 1000, credit: 0 }] };
      dbStore['Companies/CC/JournalEntries/j2'] = { department_id: 'd2', status: 'POSTED', lines: [{ account_code: '813', debit: 1000, credit: 0 }] };

      const res = await POST(postReq({ action: 'ASSIGN', journal_ids: ['j1', 'j2'], department_id: 'd1' }));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.moved).toBe(1);
      expect(json.skipped_same).toBe(1);
      expect(dbStore['Companies/CC/JournalEntries/j2'].department_id).toBe('d1');
    });

    it('MARK_REVIEWED: post_review를 DONE으로 갱신', async () => {
      dbStore['Companies/CC/JournalEntries/jq'] = { post_review: 'PENDING' };
      const res = await POST(postReq({ action: 'MARK_REVIEWED', journal_ids: ['jq'] }));
      expect(res.status).toBe(200);
      expect((await res.json()).reviewed).toBe(1);
      expect(dbStore['Companies/CC/JournalEntries/jq'].post_review).toBe('DONE');
    });
  });
});
