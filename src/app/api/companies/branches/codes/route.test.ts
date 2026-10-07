import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import crypto from 'node:crypto';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));

let mockStore: Record<string, any>;
let writes: number;
let setOps: string[];
let deleteOps: string[];
let settingsWrites: number;

const makeDocRef = (p: string) => ({
  id: p.split('/').pop()!,
  path: p,
  get: async () => ({ id: p.split('/').pop()!, exists: p in mockStore, data: () => mockStore[p] }),
  set: async (d: any, opt?: any) => {
    writes++;
    setOps.push(p);
    if (p.includes('Settings')) settingsWrites++;
    mockStore[p] = opt?.merge ? { ...(mockStore[p] || {}), ...d } : { ...d };
  },
  delete: async () => {
    writes++;
    deleteOps.push(p);
    if (p.includes('Settings')) settingsWrites++;
    delete mockStore[p];
  },
  collection: (sub: string) => mockDb.collection(`${p}/${sub}`),
});

const mockDb = {
  collection: (col: string) => ({
    doc: (id = 'doc') => makeDocRef(`${col}/${id}`),
    where: (f: string, _op: string, v: unknown) => {
      const filters: Array<[string, unknown]> = [[f, v]];
      const q: any = {
        where: (f2: string, _op2: string, v2: unknown) => { filters.push([f2, v2]); return q; },
        limit: () => q,
        get: async () => {
          const docs = Object.keys(mockStore)
            .filter((k) => k.startsWith(`${col}/`) && filters.every(([ff, vv]) => mockStore[k]?.[ff] === vv))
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
      get: async (r: any) => {
        if (wrote) throw new Error('read after write');
        return r.get();
      },
      set: (r: any, d: any, opt?: any) => {
        wrote = true;
        writes++;
        setOps.push(r.path);
        if (r.path.includes('Settings')) settingsWrites++;
        mockStore[r.path] = opt?.merge ? { ...(mockStore[r.path] || {}), ...d } : { ...d };
      },
      delete: (r: any) => {
        wrote = true;
        writes++;
        deleteOps.push(r.path);
        if (r.path.includes('Settings')) settingsWrites++;
        delete mockStore[r.path];
      },
    };
    return await fn(t);
  },
};

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mockDb }));

import { GET, POST } from './route';

const authedMaster = {
  status: 200,
  uid: 'USR_MASTER',
  userData: { company_code: 'COMP_A', role: 'master', permission_level: 99, user_name: '대표' },
};

describe('BR-A1 지점 초대 코드 대표 전용 API (/codes)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore = {};
    writes = 0;
    setOps = [];
    deleteOps = [];
    settingsWrites = 0;
    mocks.verifyUser.mockResolvedValue(authedMaster);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('GET: 부장·이사·permission_level 90 권한자 모두 403 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'U_MGR',
      userData: { company_code: 'COMP_A', role: 'admin', rank: '부장', permission_level: 50 },
    });
    const resMgr = await GET(new NextRequest('http://localhost/api/companies/branches/codes'));
    expect(resMgr.status).toBe(403);

    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'U_DIR',
      userData: { company_code: 'COMP_A', role: 'director', rank: '이사', permission_level: 90 },
    });
    const resDir = await GET(new NextRequest('http://localhost/api/companies/branches/codes'));
    expect(resDir.status).toBe(403);
  });

  it('GET: master 조회 시 자기 회사 코드만 반환 (타사 문서 혼합 격리)', async () => {
    mockStore['BranchCodes/BR-A1'] = { company_code: 'COMP_A', branch_name: '강남점' };
    mockStore['BranchCodes/BR-A2'] = { company_code: 'COMP_A', branch_name: '판교점' };
    mockStore['BranchCodes/BR-B1'] = { company_code: 'COMP_B', branch_name: '서초점' };

    const res = await GET(new NextRequest('http://localhost/api/companies/branches/codes'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.codes).toHaveLength(2);
    const foundCodes = json.codes.map((c: any) => c.code);
    expect(foundCodes).toContain('BR-A1');
    expect(foundCodes).toContain('BR-A2');
    expect(foundCodes).not.toContain('BR-B1');
  });

  it('POST reissue: 비대표 403, 없는 지점 404, 충돌 5회 503 → 쓰기 0회', async () => {
    mockStore['Companies/COMP_A/Settings/HR'] = { branches: ['강남점'] };

    // 1. 비대표 403
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'U_STAFF',
      userData: { company_code: 'COMP_A', role: 'staff', permission_level: 10 },
    });
    const res403 = await POST(new NextRequest('http://localhost/api/companies/branches/codes', {
      method: 'POST', body: JSON.stringify({ action: 'reissue', branch_name: '강남점' }),
    }));
    expect(res403.status).toBe(403);
    expect(writes).toBe(0);

    // 2. 없는 지점 404
    mocks.verifyUser.mockResolvedValue(authedMaster);
    const res404 = await POST(new NextRequest('http://localhost/api/companies/branches/codes', {
      method: 'POST', body: JSON.stringify({ action: 'reissue', branch_name: '없는점' }),
    }));
    expect(res404.status).toBe(404);
    expect(writes).toBe(0);

    // 3. 충돌 5회 503
    mockStore['BranchCodes/BR-AAAAAAAA'] = { company_code: 'OTHER' };
    vi.spyOn(crypto, 'randomInt').mockImplementation((() => 0) as any);
    const res503 = await POST(new NextRequest('http://localhost/api/companies/branches/codes', {
      method: 'POST', body: JSON.stringify({ action: 'reissue', branch_name: '강남점' }),
    }));
    expect(res503.status).toBe(503);
    expect(writes).toBe(0);
  });

  it('POST reissue: 정상 재발급 시 set 1회, delete 1회, Settings 쓰기 0회, 코드 형식 일치', async () => {
    mockStore['Companies/COMP_A/Settings/HR'] = { branches: ['강남점'] };
    mockStore['BranchCodes/BR-OLD'] = { company_code: 'COMP_A', branch_name: '강남점' };

    const res = await POST(new NextRequest('http://localhost/api/companies/branches/codes', {
      method: 'POST', body: JSON.stringify({ action: 'reissue', branch_name: '강남점' }),
    }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.code).toMatch(/^BR-[A-HJ-NP-Z2-9]{8}$/);
    expect(setOps.length).toBe(1);
    expect(deleteOps.length).toBe(1);
    expect(deleteOps[0]).toBe('BranchCodes/BR-OLD');
    expect(settingsWrites).toBe(0);
    expect(mockStore['BranchCodes/BR-OLD']).toBeUndefined();
    expect(mockStore[`BranchCodes/${json.code}`]).toEqual(expect.objectContaining({
      company_code: 'COMP_A',
      branch_name: '강남점',
    }));
  });
});
