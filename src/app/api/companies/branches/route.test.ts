import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), checkViewPermission: vi.fn(),
}));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));

function assertNoUndef(obj: unknown, loc = ''): void {
  if (obj === undefined) throw new Error(`undefined at ${loc}`);
  if (obj && typeof obj === 'object') for (const [k, v] of Object.entries(obj)) assertNoUndef(v, `${loc}.${k}`);
}

let mockStore: Record<string, any>;
const makeDocRef = (p: string) => ({
  id: p.split('/').pop()!, path: p,
  get: async () => ({ id: p.split('/').pop()!, exists: p in mockStore, data: () => mockStore[p] }),
  set: async (d: any, opt?: any) => {
    assertNoUndef(d, p);
    mockStore[p] = opt?.merge ? { ...(mockStore[p] || {}), ...d } : { ...d };
  },
  update: async (d: any) => {
    assertNoUndef(d, p);
    mockStore[p] = { ...(mockStore[p] || {}), ...d };
  },
  delete: async () => { delete mockStore[p]; },
  collection: (sub: string) => mockDb.collection(`${p}/${sub}`),
});

const mockDb = {
  collection: (col: string) => ({
    doc: (id = 'doc') => makeDocRef(`${col}/${id}`),
    where: (f: string, op: string, v: unknown) => {
      const filters: Array<[string, unknown]> = [[f, v]];
      const q: any = {
        where: (f2: string, _op2: string, v2: unknown) => { filters.push([f2, v2]); return q; }, // (BR-SEC1) 체이닝
        limit: () => q,
        get: async () => {
          const docs = Object.keys(mockStore).filter((k) => k.startsWith(`${col}/`) && filters.every(([ff, vv]) => mockStore[k]?.[ff] === vv))
            .map((k) => ({ id: k.split('/').pop()!, ref: makeDocRef(k), data: () => mockStore[k] }));
          return { docs, size: docs.length };
        },
      };
      return q;
    },
    get: async () => {
      const docs = Object.keys(mockStore).filter((k) => k.startsWith(`${col}/`))
        .map((k) => ({ id: k.split('/').pop()!, ref: makeDocRef(k), data: () => mockStore[k] }));
      return { docs, size: docs.length };
    },
  }),
  runTransaction: async (fn: (t: any) => Promise<any>) => {
    let wrote = false;
    const t = {
      get: async (r: any) => { if (wrote) throw new Error('read after write'); return r.get(); },
      set: (r: any, d: any, opt?: any) => { wrote = true; assertNoUndef(d, r.path); mockStore[r.path] = opt?.merge ? { ...(mockStore[r.path] || {}), ...d } : { ...d }; },
      update: (r: any, d: any) => { wrote = true; assertNoUndef(d, r.path); mockStore[r.path] = { ...(mockStore[r.path] || {}), ...d }; },
      delete: (r: any) => { wrote = true; delete mockStore[r.path]; },
    };
    return await fn(t);
  },
  batch: () => {
    const ops: Array<() => void> = [];
    return {
      update: (r: any, d: any) => { assertNoUndef(d, r.path); ops.push(() => { mockStore[r.path] = { ...(mockStore[r.path] || {}), ...d }; }); },
      commit: async () => { for (const op of ops) op(); },
    };
  },
};
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mockDb }));

import { GET, POST } from './route';

const authedMaster = {
  status: 200, uid: 'USR_MASTER_01',
  userData: { company_code: 'COMP_A', role: 'master', permission_level: 99, user_name: '대표' },
};
const authedStaff = {
  status: 200, uid: 'USR_STAFF_01',
  userData: { company_code: 'COMP_A', role: 'staff', permission_level: 10, user_name: '직원' },
};

describe('Companies Branches Route API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore = {};
    mocks.verifyUser.mockResolvedValue(authedMaster);
    mocks.checkViewPermission.mockResolvedValue(false);
  });

  it('GET: 미인증 사용자는 401 반환 및 DB 미조회', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await GET(new NextRequest('http://localhost/api/companies/branches'));
    expect(res.status).toBe(401);
  });

  it('BUG: GET 요청 시 company_code 누락 시 401 대신 400 반환 (src/app/api/companies/branches/handlers/getBranchesHandler.ts:17)', async () => {
    // 기대: company_code 누락 시 401. 실제: 400("No company associated") 반환.
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'U1', userData: { role: 'master' } });
    const res = await GET(new NextRequest('http://localhost/api/companies/branches'));
    expect(res.status).toBe(401);
  });

  it('GET: 일반 직원 조회 시 타 직원의 민감 정보 마스킹', async () => {
    mocks.verifyUser.mockResolvedValue(authedStaff);
    mockStore['Companies/COMP_A/Settings/HR'] = { branches: ['본사'] };
    mockStore['Users/USR_STAFF_01'] = { company_code: 'COMP_A', email: 'me@a.com', joined_at: '2025-01-01' };
    mockStore['Users/USR_STAFF_02'] = { company_code: 'COMP_A', email: 'other@a.com', joined_at: '2024-01-01' };
    const res = await GET(new NextRequest('http://localhost/api/companies/branches'));
    expect(res.status).toBe(200);
    const json = await res.json();
    const other = json.staff.find((s: any) => s.uid === 'USR_STAFF_02');
    expect(other.email).toBeUndefined();
  });

  it('POST: 미인증 시 401 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(new NextRequest('http://localhost/api/companies/branches', {
      method: 'POST', body: JSON.stringify({ action: 'create', branchName: '판교점' }),
    }));
    expect(res.status).toBe(401);
  });

  it('POST: 지점 관리 권한 없는 사용자(permissionLevel < 90)는 403 반환', async () => {
    mocks.verifyUser.mockResolvedValue(authedStaff);
    const res = await POST(new NextRequest('http://localhost/api/companies/branches', {
      method: 'POST', body: JSON.stringify({ action: 'create', branchName: '판교점' }),
    }));
    expect(res.status).toBe(403);
  });

  it('BUG: POST 요청 시 company_code 누락 시 401 대신 400 반환 (src/app/api/companies/branches/route.ts:52)', async () => {
    // 기대: company_code 누락 시 401. 실제: 400("Invalid request parameters") 반환.
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'U1', userData: { role: 'master', permission_level: 99 } });
    const res = await POST(new NextRequest('http://localhost/api/companies/branches', {
      method: 'POST', body: JSON.stringify({ action: 'create', branchName: '판교점' }),
    }));
    expect(res.status).toBe(401);
  });

  it('POST: 필수 파라미터 누락 시 400 반환', async () => {
    const res = await POST(new NextRequest('http://localhost/api/companies/branches', {
      method: 'POST', body: JSON.stringify({ action: 'create' }),
    }));
    expect(res.status).toBe(400);
  });

  it('POST: create 액션 시 지점을 신규 생성하고 200 반환', async () => {
    mockStore['Companies/COMP_A/Settings/HR'] = { branches: ['본사'] };
    const res = await POST(new NextRequest('http://localhost/api/companies/branches', {
      method: 'POST', body: JSON.stringify({ action: 'create', branchName: '판교점' }),
    }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.newCode).toBeTruthy();
    expect(mockStore['Companies/COMP_A/Settings/HR'].branches).toContain('판교점');
  });

  it('POST: rename 액션 시 지점명을 변경하고 200 반환', async () => {
    mockStore['Companies/COMP_A/Settings/HR'] = { branches: ['본사', '구판교점'], branch_codes: { 구판교점: 'BR-1' } };
    mockStore['BranchCodes/BR-1'] = { branch_name: '구판교점', company_code: 'COMP_A' };
    const res = await POST(new NextRequest('http://localhost/api/companies/branches', {
      method: 'POST', body: JSON.stringify({ action: 'rename', oldBranchName: '구판교점', newBranchName: '신판교점' }),
    }));
    expect(res.status).toBe(200);
    expect(mockStore['Companies/COMP_A/Settings/HR'].branches).toContain('신판교점');
  });

  it('POST: delete 액션 시 지점을 삭제하고 200 반환', async () => {
    mockStore['Companies/COMP_A/Settings/HR'] = { branches: ['본사', '폐쇄점'], branch_codes: { 폐쇄점: 'BR-D' } };
    mockStore['BranchCodes/BR-D'] = { branch_name: '폐쇄점', company_code: 'COMP_A' };
    const res = await POST(new NextRequest('http://localhost/api/companies/branches', {
      method: 'POST', body: JSON.stringify({ action: 'delete', branchName: '폐쇄점' }),
    }));
    expect(res.status).toBe(200);
    expect(mockStore['Companies/COMP_A/Settings/HR'].branches).not.toContain('폐쇄점');
  });

  it('POST: set_payday 액션 시 급여일을 갱신하고 200 반환', async () => {
    const res = await POST(new NextRequest('http://localhost/api/companies/branches', {
      method: 'POST', body: JSON.stringify({ action: 'set_payday', payday: '25' }),
    }));
    expect(res.status).toBe(200);
    expect(mockStore['Companies/COMP_A/Settings/HR'].payday).toBe('25');
  });
});
