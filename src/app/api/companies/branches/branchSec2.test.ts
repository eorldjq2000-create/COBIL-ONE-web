import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkViewPermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));

let store: Record<string, any>;
let deleteCounts: Record<string, number>;

const ref = (p: string): any => ({
  id: p.split('/').pop()!,
  path: p,
  get: async () => ({
    id: p.split('/').pop()!,
    exists: p in store,
    data: () => store[p],
  }),
  collection: (sub: string) => mockDb.collection(`${p}/${sub}`),
});

const query = (col: string, filters: Array<[string, unknown]>): any => ({
  where: (f: string, _op: string, v: unknown) => query(col, [...filters, [f, v]]),
  limit: () => query(col, filters),
  get: async () => {
    const docs = Object.keys(store)
      .filter((k) => k.startsWith(`${col}/`) && filters.every(([f, v]) => store[k]?.[f] === v))
      .map((k) => ({ id: k.split('/').pop()!, ref: ref(k), data: () => store[k] }));
    return { docs, size: docs.length };
  },
});

const mockDb: any = {
  collection: (col: string) => ({
    doc: (id = 'doc') => ref(`${col}/${id}`),
    ...query(col, []),
  }),
  runTransaction: async (fn: (t: any) => Promise<any>) => {
    let wrote = false;
    const t = {
      get: async (r: any) => {
        if (wrote) throw new Error('read after write');
        return r.get();
      },
      update: (r: any, d: any) => {
        wrote = true;
        store[r.path] = { ...(store[r.path] || {}), ...d };
      },
      delete: (r: any) => {
        wrote = true;
        deleteCounts[r.path] = (deleteCounts[r.path] || 0) + 1;
        delete store[r.path];
      },
    };
    return await fn(t);
  },
};

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mockDb }));

import { GET, POST } from './route';

const HR = 'Companies/COMP_A/Settings/HR';

const post = (body: object) =>
  POST(new NextRequest('http://localhost/api/companies/branches', { method: 'POST', body: JSON.stringify(body) }));

const get = () =>
  GET(new NextRequest('http://localhost/api/companies/branches'));

describe('지점 보안 테스트 FIX-SX (branchSec2)', () => {
  beforeEach(() => {
    store = {};
    deleteCounts = {};
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'M1',
      userData: { company_code: 'COMP_A', role: 'master', permission_level: 99 },
    });
    mocks.checkViewPermission.mockResolvedValue(true);
  });

  it('클라이언트가 다른 회사 코드를 보내도 그 BranchCodes 문서 delete 0회', async () => {
    store[HR] = { branches: ['지점A'], branch_codes: {} };
    store['BranchCodes/BR-OTHER'] = { company_code: 'OTHER_CO' };

    const res = await post({ action: 'delete', branchName: '지점A', branchCodeToDelete: 'BR-OTHER' });
    expect(res.status).toBe(200);
    expect(deleteCounts['BranchCodes/BR-OTHER'] || 0).toBe(0);
    expect(store['BranchCodes/BR-OTHER']).toBeDefined();
  });

  it('서버 코드가 다른 회사 소유면 delete 0회·지점은 삭제됨', async () => {
    store[HR] = { branches: ['지점A'], branch_codes: { 지점A: 'BR-STOLEN' } };
    store['BranchCodes/BR-STOLEN'] = { company_code: 'OTHER_CO' };

    const res = await post({ action: 'delete', branchName: '지점A' });
    expect(res.status).toBe(200);
    expect(deleteCounts['BranchCodes/BR-STOLEN'] || 0).toBe(0);
    expect(store['BranchCodes/BR-STOLEN']).toBeDefined();
    expect(store[HR].branches).not.toContain('지점A');
    expect(store[HR].branch_codes.지점A).toBeUndefined();
  });

  it('정상 코드 delete 1회', async () => {
    store[HR] = { branches: ['지점A'], branch_codes: { 지점A: 'BR-NORMAL' } };
    store['BranchCodes/BR-NORMAL'] = { company_code: 'COMP_A' };

    const res = await post({ action: 'delete', branchName: '지점A' });
    expect(res.status).toBe(200);
    expect(deleteCounts['BranchCodes/BR-NORMAL']).toBe(1);
    expect(store['BranchCodes/BR-NORMAL']).toBeUndefined();
    expect(store[HR].branches).not.toContain('지점A');
  });

  it('일반 직원 GET → branch_codes 키 없음', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'U1',
      userData: { company_code: 'COMP_A', role: 'employee', permission_level: 10 },
    });
    mocks.checkViewPermission.mockResolvedValue(false);
    store[HR] = { branches: ['지점A'], branch_codes: { 지점A: 'BR-SECRET' } };

    const res = await get();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).not.toHaveProperty('branch_codes');
  });

  it('대표 GET → branch_codes 키 없음(코드는 codes API)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'M1',
      userData: { company_code: 'COMP_A', role: 'master', permission_level: 99 },
    });
    store[HR] = { branches: ['지점A'], branch_codes: { 지점A: 'BR-SECRET' } };

    const res = await get();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).not.toHaveProperty('branch_codes');
  });
});
