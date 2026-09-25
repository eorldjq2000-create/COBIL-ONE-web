import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  logWORMEvent: vi.fn().mockResolvedValue({ logId: 'w1' }),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));

import { GET, PUT } from './route';

const getReq = () => new NextRequest('http://localhost/api/finance/budget/policy', { method: 'GET' });
const putReq = (body: Record<string, unknown>) =>
  new NextRequest('http://localhost/api/finance/budget/policy', { method: 'PUT', body: JSON.stringify(body) });

describe('Budget Policy Route GET / PUT', () => {
  let dbStore: Record<string, any>;

  const mockDb = {
    collection: (col: string) => ({
      doc: (docId: string) => ({
        collection: (subCol: string) => ({
          doc: (subId?: string) => ({
            id: subId,
            get: vi.fn(async () => ({
              exists: !!dbStore[`${col}/${docId}/${subCol}/${subId}`],
              data: () => dbStore[`${col}/${docId}/${subCol}/${subId}`],
            })),
            set: vi.fn(async (data: any) => { dbStore[`${col}/${docId}/${subCol}/${subId}`] = data; }),
          }),
          get: vi.fn(async () => {
            const docs = Object.entries(dbStore)
              .filter(([k]) => k.startsWith(`${col}/${docId}/${subCol}/`))
              .map(([k, d]) => ({ id: k.split('/').pop()!, data: () => d }));
            return { docs };
          }),
        }),
      }),
    }),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    dbStore = {
      'Companies/CC/Departments/d1': { dept_name: '영업부', branch: '본사' },
      'Companies/CC/Departments/d2': { dept_name: '개발부', branch: '본사' },
    };
    mocks.getAdminDb.mockReturnValue(mockDb);
  });

  describe('GET /api/finance/budget/policy', () => {
    it('정책 문서가 없을 때 기본값 및 is_default: true 반환', async () => {
      mocks.verifyUser.mockResolvedValue({ uid: 'staff', userData: { company_code: 'CC', dept_ids: ['d1'] } });
      mocks.checkWritePermission.mockResolvedValue(false);

      const res = await GET(getReq());
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.policy.is_default).toBe(true);
      expect(json.policy.controlled_accounts).toContain('813');
      expect(json.me.can_choose_any).toBe(false);
      expect(json.me.departments.length).toBe(1);
      expect(json.me.departments[0].id).toBe('d1');
      expect(json.me.suggested_id).toBe('d1');
    });

    it('재무 쓰기 권한자는 전 부서 + 전사 공통 선택 가능', async () => {
      mocks.verifyUser.mockResolvedValue({ uid: 'fin_mgr', userData: { company_code: 'CC', branch: '본사' } });
      mocks.checkWritePermission.mockResolvedValue(true);

      const res = await GET(getReq());
      const json = await res.json();
      expect(json.me.can_choose_any).toBe(true);
      const ids = json.me.departments.map((d: any) => d.id);
      expect(ids).toContain('d1');
      expect(ids).toContain('d2');
      expect(ids).toContain('COMMON');
    });
  });

  describe('PUT /api/finance/budget/policy', () => {
    it('권한 없을 시 403 및 쓰기 0회', async () => {
      mocks.verifyUser.mockResolvedValue({ uid: 'staff', userData: { company_code: 'CC' } });
      mocks.checkWritePermission.mockResolvedValue(false);

      const res = await PUT(putReq({
        controlled_accounts: ['813'],
        quick_expense: { single_max: 30000, monthly_max: 200000 },
      }));
      expect(res.status).toBe(403);
      expect(dbStore['Companies/CC/Settings/budget_policy']).toBeUndefined();
    });

    it('성공 시 정책 저장 및 WORM 감사 로그 호출', async () => {
      mocks.verifyUser.mockResolvedValue({ uid: 'fin_mgr', userData: { company_code: 'CC' } });
      mocks.checkWritePermission.mockResolvedValue(true);

      const res = await PUT(putReq({
        controlled_accounts: ['811', '813'],
        quick_expense: { single_max: 40000, monthly_max: 250000 },
      }));
      expect(res.status).toBe(200);
      const saved = dbStore['Companies/CC/Settings/budget_policy'];
      expect(saved.controlled_accounts).toEqual(['811', '813']);
      expect(mocks.logWORMEvent).toHaveBeenCalledWith(
        expect.objectContaining({ targetModule: 'BUDGET_POLICY' })
      );
    });

    it('중복 계정 코드 시 400 거부', async () => {
      mocks.verifyUser.mockResolvedValue({ uid: 'fin_mgr', userData: { company_code: 'CC' } });
      mocks.checkWritePermission.mockResolvedValue(true);

      const res = await PUT(putReq({
        controlled_accounts: ['813', '813'],
        quick_expense: { single_max: 40000, monthly_max: 250000 },
      }));
      expect(res.status).toBe(400);
    });
  });
});
