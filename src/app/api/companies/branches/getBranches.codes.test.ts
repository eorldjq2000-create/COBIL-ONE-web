import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkViewPermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));

let mockStore: Record<string, any>;
let hrUpdateCalls: any[] = [];
let hrSetCalls: any[] = [];
let deleteCalls: string[] = [];
let shouldThrowHrUpdate = false;

const makeDocRef = (p: string) => ({
  id: p.split('/').pop()!,
  path: p,
  get: async () => ({ id: p.split('/').pop()!, exists: p in mockStore, data: () => mockStore[p] }),
  set: async (d: any, opt?: any) => {
    if (p.includes('Settings/HR')) hrSetCalls.push(d);
    mockStore[p] = opt?.merge ? { ...(mockStore[p] || {}), ...d } : { ...d };
  },
  update: async (d: any) => {
    if (p.includes('Settings/HR')) {
      hrUpdateCalls.push(d);
      if (shouldThrowHrUpdate) throw new Error('HR update failure');
    }
    mockStore[p] = { ...(mockStore[p] || {}), ...d };
  },
  delete: async () => {
    deleteCalls.push(p);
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
    const t = {
      get: async (r: any) => r.get(),
      set: (r: any, d: any, opt?: any) => {
        if (r.path.includes('Settings/HR')) hrSetCalls.push(d);
        mockStore[r.path] = opt?.merge ? { ...(mockStore[r.path] || {}), ...d } : { ...d };
      },
      update: (r: any, d: any) => {
        if (r.path.includes('Settings/HR')) hrUpdateCalls.push(d);
        mockStore[r.path] = { ...(mockStore[r.path] || {}), ...d };
      },
      delete: (r: any) => {
        deleteCalls.push(r.path);
        delete mockStore[r.path];
      },
    };
    return await fn(t);
  },
  batch: () => ({
    update: (r: any, d: any) => { mockStore[r.path] = { ...(mockStore[r.path] || {}), ...d }; },
    commit: async () => {},
  }),
};

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mockDb }));

import { GET, POST } from './route';

const authedMaster = {
  status: 200,
  uid: 'USR_MASTER_01',
  userData: { company_code: 'COMP_A', role: 'master', permission_level: 99, user_name: '대표' },
};

const authedStaff = {
  status: 200,
  uid: 'USR_STAFF_01',
  userData: { company_code: 'COMP_A', role: 'staff', permission_level: 10, user_name: '직원' },
};

describe('BR-A1 지점 목록 branch_codes 비공개 및 삭제 결함 방어 테스트', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore = {};
    hrUpdateCalls = [];
    hrSetCalls = [];
    deleteCalls = [];
    shouldThrowHrUpdate = false;
    mocks.verifyUser.mockResolvedValue(authedMaster);
    mocks.checkViewPermission.mockResolvedValue(false);
  });

  it('GET: 일반 직원 및 master 모두 응답에 branch_codes 키 없음', async () => {
    mockStore['Companies/COMP_A/Settings/HR'] = { branches: ['본사'] };

    mocks.verifyUser.mockResolvedValue(authedStaff);
    const staffRes = await GET(new NextRequest('http://localhost/api/companies/branches'));
    expect(staffRes.status).toBe(200);
    const staffJson = await staffRes.json();
    expect('branch_codes' in staffJson).toBe(false);

    mocks.verifyUser.mockResolvedValue(authedMaster);
    const masterRes = await GET(new NextRequest('http://localhost/api/companies/branches'));
    expect(masterRes.status).toBe(200);
    const masterJson = await masterRes.json();
    expect('branch_codes' in masterJson).toBe(false);
  });

  it('GET: HR 에 branch_codes 가 있으면 delete update 1회 실행', async () => {
    mockStore['Companies/COMP_A/Settings/HR'] = { branches: ['본사'], branch_codes: { 본사: 'BR-1111' } };
    const res = await GET(new NextRequest('http://localhost/api/companies/branches'));
    expect(res.status).toBe(200);
    expect(hrUpdateCalls.length).toBe(1);
    expect(hrUpdateCalls[0]).toEqual({ branch_codes: FieldValue.delete() });
  });

  it('GET: HR update 가 throw 해도 200 응답 유지', async () => {
    mockStore['Companies/COMP_A/Settings/HR'] = { branches: ['본사'], branch_codes: { 본사: 'BR-1111' } };
    shouldThrowHrUpdate = true;
    const res = await GET(new NextRequest('http://localhost/api/companies/branches'));
    expect(res.status).toBe(200);
  });

  it('POST: create 응답 newCode 유지 및 HR set 인자에 코드 맵 없음', async () => {
    mockStore['Companies/COMP_A/Settings/HR'] = { branches: ['본사'] };
    const res = await POST(new NextRequest('http://localhost/api/companies/branches', {
      method: 'POST',
      body: JSON.stringify({ action: 'create', branchName: '판교점' }),
    }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.newCode).toMatch(/^BR-[A-HJ-NP-Z2-9]{8}$/);

    expect(hrSetCalls.length).toBeGreaterThan(0);
    const lastHrSet = hrSetCalls[hrSetCalls.length - 1];
    expect(lastHrSet.branch_codes).toEqual(FieldValue.delete());
  });

  it('POST: delete body 에 branchCodeToDelete: "BR-OTHER" 전송 시 타사 문서 delete 0, 자기 회사 문서만 delete', async () => {
    mockStore['Companies/COMP_A/Settings/HR'] = { branches: ['본사', '삭제점'] };
    mockStore['BranchCodes/BR-MINE'] = { company_code: 'COMP_A', branch_name: '삭제점' };
    mockStore['BranchCodes/BR-OTHER'] = { company_code: 'OTHER_CO', branch_name: '타사점' };

    const res = await POST(new NextRequest('http://localhost/api/companies/branches', {
      method: 'POST',
      body: JSON.stringify({ action: 'delete', branchName: '삭제점', branchCodeToDelete: 'BR-OTHER' }),
    }));
    expect(res.status).toBe(200);
    expect(deleteCalls).not.toContain('BranchCodes/BR-OTHER');
    expect(mockStore['BranchCodes/BR-OTHER']).toBeDefined();
    expect(deleteCalls).toContain('BranchCodes/BR-MINE');
    expect(mockStore['BranchCodes/BR-MINE']).toBeUndefined();
  });
});
