import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), getAdminDb: vi.fn(), checkWritePermission: vi.fn(),
  getEffectivePermissionBreakdownBatch: vi.fn(), logWORMEvent: vi.fn().mockResolvedValue({ logId: 'w1' }),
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

const getReq = (url: string) => new NextRequest(`http://localhost${url}`, { method: 'GET' });
const post = (body: Record<string, unknown>) =>
  POST(new NextRequest('http://localhost/api/finance/budget', { method: 'POST', body: JSON.stringify(body) }));

describe('Budget Route GET / POST', () => {
  let dbStore: Record<string, any>;
  let hasWritten: boolean;

  const mockDb = {
    collection: (colName: string) => ({
      doc: (docId: string) => ({
        collection: (subCol: string) => {
          const getDocs = () => Object.entries(dbStore)
            .filter(([k]) => k.startsWith(`${colName}/${docId}/${subCol}/`))
            .map(([k, d]) => ({ id: k.split('/').pop()!, data: () => d, ref: { id: k.split('/').pop()! } }));
          return {
            doc: (subId?: string) => ({
              id: subId || 'gen_id',
              ref: { id: subId || 'gen_id' },
              get: vi.fn(async () => ({
                exists: !!dbStore[`${colName}/${docId}/${subCol}/${subId}`],
                data: () => dbStore[`${colName}/${docId}/${subCol}/${subId}`],
                id: subId,
              })),
            }),
            where: () => {
              const qObj: any = {
                where: () => qObj,
                select: () => qObj,
                get: vi.fn(async () => ({ docs: getDocs(), empty: getDocs().length === 0 })),
              };
              return qObj;
            },
            get: vi.fn(async () => ({ docs: getDocs(), empty: getDocs().length === 0 })),
          };
        },
      }),
    }),
    runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => {
      hasWritten = false;
      const tx = {
        get: vi.fn(async (refOrQuery: any) => {
          if (hasWritten) throw new Error('Transaction get called after write');
          if (refOrQuery.get) return refOrQuery.get();
          const p = refOrQuery._path || refOrQuery.id || 'target';
          return { exists: !!dbStore[p], data: () => dbStore[p], id: p };
        }),
        set: vi.fn((ref: any, data: any, options?: any) => {
          hasWritten = true;
          const k = ref.path || ref.id;
          const matched = dbStore[k] ? k : Object.keys(dbStore).find(key => key.endsWith(`/${ref.id}`)) || k;
          if (options?.mergeFields) {
            const next = { ...(dbStore[matched] || {}) };
            for (const f of options.mergeFields) next[f] = data[f];
            dbStore[matched] = next;
          } else {
            dbStore[matched] = data;
          }
        }),
        update: vi.fn((ref: any, data: any) => {
          hasWritten = true;
          const k = ref.path || ref.id;
          const matched = dbStore[k] ? k : Object.keys(dbStore).find(key => key.endsWith(`/${ref.id}`)) || k;
          dbStore[matched] = { ...(dbStore[matched] || {}), ...data };
        }),
      };
      return cb(tx);
    }),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    dbStore = {
      'Companies/CC/Departments/d1': { dept_name: '영업부', branch: '본사', head_uid: 'head_1', executive_uid: 'exec_1' },
      'Companies/CC/Departments/d2': { dept_name: '부산영업부', branch: '부산지점' },
    };
    mocks.getAdminDb.mockReturnValue(mockDb);
  });

  describe('GET /api/finance/budget', () => {
    it('권한 4종: 재무(ALL), 지점재무(BRANCH), 부서장/임원(DEPTS), 일반직원(403)', async () => {
      mocks.verifyUser.mockResolvedValue({ uid: 'staff', userData: { company_code: 'CC' } });
      mocks.getEffectivePermissionBreakdownBatch.mockResolvedValue([{ moduleKey: 'canViewFinance', allowed: false }, { moduleKey: 'canWriteFinance', allowed: false }]);
      expect((await GET(getReq('/api/finance/budget'))).status).toBe(403);

      mocks.verifyUser.mockResolvedValue({ uid: 'head_1', userData: { company_code: 'CC' } });
      expect((await (await GET(getReq('/api/finance/budget'))).json()).scope).toBe('DEPTS');

      mocks.verifyUser.mockResolvedValue({ uid: 'fin', userData: { company_code: 'CC', branch: '본사' } });
      mocks.getEffectivePermissionBreakdownBatch.mockResolvedValue([{ moduleKey: 'canViewFinance', allowed: true }, { moduleKey: 'canWriteFinance', allowed: true }]);
      expect((await (await GET(getReq('/api/finance/budget'))).json()).scope).toBe('ALL');

      mocks.verifyUser.mockResolvedValue({ uid: 'fin_branch', userData: { company_code: 'CC', branch: '부산지점' } });
      expect((await (await GET(getReq('/api/finance/budget'))).json()).scope).toBe('BRANCH');
    });

    it('부산 부서 태그 전표(branch 필드 없음) 80만원이 부산 재무 화면 부서 라인 실적에 800000', async () => {
      mocks.verifyUser.mockResolvedValue({ uid: 'fin_busan', userData: { company_code: 'CC', branch: '부산지점' } });
      mocks.getEffectivePermissionBreakdownBatch.mockResolvedValue([{ moduleKey: 'canViewFinance', allowed: true }]);
      dbStore['Companies/CC/Budgets/2026_d2'] = { year: '2026', dept_id: 'd2', department: '부산영업부', total_allocated: 2000000 };
      dbStore['Companies/CC/JournalEntries/j_busan'] = {
        date: '2026-06-10', department_id: 'd2', status: 'POSTED',
        lines: [{ account_code: '812', debit: 800000, credit: 0 }],
      };
      const res = await GET(getReq('/api/finance/budget?year=2026'));
      expect(res.status).toBe(200);
      const json = await res.json();
      const busanLine = json.lines.find((l: any) => l.dept_id === 'd2');
      expect(busanLine?.actual).toBe(800000);
    });

    it('year와 month 불일치 시 400', async () => {
      mocks.verifyUser.mockResolvedValue({ uid: 'fin', userData: { company_code: 'CC', branch: '본사' } });
      mocks.getEffectivePermissionBreakdownBatch.mockResolvedValue([{ moduleKey: 'canViewFinance', allowed: true }]);
      expect((await GET(getReq('/api/finance/budget?year=2026&month=2025-05'))).status).toBe(400);
    });

    it('연도 기본값 KST 및 옛 문서 legacy:true 플래그', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-31T15:30:00Z'));
      mocks.verifyUser.mockResolvedValue({ uid: 'fin', userData: { company_code: 'CC', branch: '본사' } });
      mocks.getEffectivePermissionBreakdownBatch.mockResolvedValue([{ moduleKey: 'canViewFinance', allowed: true }]);
      dbStore['Companies/CC/Budgets/legacy_doc'] = { year: '2027', department: '영업부', total_allocated: 500 };

      const res = await GET(getReq('/api/finance/budget'));
      const json = await res.json();
      expect(json.year).toBe('2027');
      expect(json.lines[0]?.legacy).toBe(true);
      vi.useRealTimers();
    });
  });

  describe('POST /api/finance/budget (ALLOCATION)', () => {
    beforeEach(() => {
      mocks.verifyUser.mockResolvedValue({ uid: 'fin_mgr', userData: { company_code: 'CC', branch: '본사' } });
      mocks.checkWritePermission.mockResolvedValue(true);
    });

    it('권한 없을 시 403 반환 및 쓰기 0회', async () => {
      mocks.checkWritePermission.mockResolvedValue(false);
      const res = await post({ type: 'ALLOCATION', year: '2026', dept_id: 'd1', total_allocated: 1000 });
      expect(res.status).toBe(403);
      expect(mockDb.runTransaction).not.toHaveBeenCalled();
    });

    it('결정적 ID upsert 및 같은 요청 2번 시 문서 1개 유지', async () => {
      const payload = { type: 'ALLOCATION', year: '2026', dept_id: 'd1', total_allocated: 5000000 };
      expect((await (await post(payload)).json()).id).toBe('2026_d1');
      expect((await (await post(payload)).json()).id).toBe('2026_d1');
      expect(dbStore['2026_d1'].total_allocated).toBe(5000000);
    });

    it('옛 문서 존재 시 superseded_by 설정하여 흡수', async () => {
      dbStore['Companies/CC/Budgets/old_1'] = { year: '2026', department: '영업부', total_allocated: 1000, created_at: '2026-01-01T00:00:00.000Z' };
      const res = await post({ type: 'ALLOCATION', year: '2026', dept_id: 'd1', total_allocated: 2000 });
      expect((await res.json()).adopted).toBe('old_1');
      expect(dbStore['Companies/CC/Budgets/old_1'].superseded_by).toBe('2026_d1');
    });

    it('없는 부서 404, 비통제 계정 400, type EXPENSE는 400 거부', async () => {
      expect((await post({ type: 'ALLOCATION', year: '2026', dept_id: 'not_exist', total_allocated: 1000 })).status).toBe(404);
      expect((await post({
        type: 'ALLOCATION', year: '2026', dept_id: 'd1', total_allocated: 1000,
        account_limits: { '801': { amount: 100, period: 'MONTH' } },
      })).status).toBe(400);
      expect((await post({ type: 'EXPENSE', year: '2026', department: '영업부', amount: 500 })).status).toBe(400);
    });

    it('한도 {811,812} 저장 후 {811}만 재저장 시 812 제거', async () => {
      await post({ type: 'ALLOCATION', year: '2026', dept_id: 'd1', total_allocated: 1000, account_limits: { '811': { amount: 500, period: 'MONTH' }, '812': { amount: 500, period: 'MONTH' } } });
      expect(dbStore['2026_d1'].account_limits['812']).toBeDefined();
      await post({ type: 'ALLOCATION', year: '2026', dept_id: 'd1', total_allocated: 1000, account_limits: { '811': { amount: 500, period: 'MONTH' } } });
      expect(dbStore['2026_d1'].account_limits['811']).toBeDefined();
      expect(dbStore['2026_d1'].account_limits['812']).toBeUndefined();
    });
  });
});
