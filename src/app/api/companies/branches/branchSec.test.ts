import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import crypto from 'node:crypto';

const mocks = vi.hoisted(() => ({ verifyUser: vi.fn() }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));

let store: Record<string, any>;
let writes: number;

const ref = (p: string): any => ({
  id: p.split('/').pop()!, path: p,
  get: async () => ({ exists: p in store, data: () => store[p] }),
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
  collection: (col: string) => ({ doc: (id = 'doc') => ref(`${col}/${id}`), ...query(col, []) }),
  // 엄격 트랜잭션: 쓰기 뒤 get 이면 throw
  runTransaction: async (fn: (t: any) => Promise<any>) => {
    let wrote = false;
    const t = {
      get: async (r: any) => { if (wrote) throw new Error('read after write'); return r.get(); },
      set: (r: any, d: any, o?: any) => { wrote = true; writes++; store[r.path] = o?.merge ? { ...(store[r.path] || {}), ...d } : { ...d }; },
      update: (r: any, d: any) => { wrote = true; writes++; store[r.path] = { ...(store[r.path] || {}), ...d }; },
      delete: (r: any) => { wrote = true; writes++; delete store[r.path]; },
    };
    return await fn(t);
  },
  batch: () => ({ update: () => { writes++; }, commit: async () => {} }),
};
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mockDb }));

import { POST } from './route';

const HR = 'Companies/COMP_A/Settings/HR';
const post = (body: object) =>
  POST(new NextRequest('http://localhost/api/companies/branches', { method: 'POST', body: JSON.stringify(body) }));

describe('Branches API 보안 (BR-SEC1)', () => {
  beforeEach(() => {
    store = {}; writes = 0; vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'M1', userData: { company_code: 'COMP_A', role: 'master', permission_level: 99 },
    });
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it('create 예약어 → 400, 쓰기 0', async () => {
    const res = await post({ action: 'create', branchName: '본사' });
    expect(res.status).toBe(400);
    expect((await res.json()).reason).toBe('RESERVED');
    expect(writes).toBe(0);
  });

  it('create 중복 → 409, 쓰기 0', async () => {
    store[HR] = { branches: ['강남점'] };
    const res = await post({ action: 'create', branchName: '강남점' });
    expect(res.status).toBe(409);
    expect(writes).toBe(0);
  });

  it('rename 없는 지점 → 404, 쓰기 0', async () => {
    store[HR] = { branches: ['강남점'] };
    const res = await post({ action: 'rename', oldBranchName: '없는점', newBranchName: '신점' });
    expect(res.status).toBe(404);
    expect(writes).toBe(0);
  });

  it('rename 중복 → 409', async () => {
    store[HR] = { branches: ['강남점', '부산점'] };
    const res = await post({ action: 'rename', oldBranchName: '강남점', newBranchName: '부산점' });
    expect(res.status).toBe(409);
    expect(writes).toBe(0);
  });

  it('delete 소속 직원 있음 → 409, 쓰기 0', async () => {
    store[HR] = { branches: ['강남점'], branch_codes: { 강남점: 'BR-X' } };
    store['Users/U1'] = { company_code: 'COMP_A', branch: '강남점' };
    const res = await post({ action: 'delete', branchName: '강남점' });
    expect(res.status).toBe(409);
    expect(writes).toBe(0);
    expect(store[HR].branches).toContain('강남점');
  });

  it('delete 없는 지점 → 404, 쓰기 0', async () => {
    store[HR] = { branches: ['강남점'] };
    const res = await post({ action: 'delete', branchName: '없는점' });
    expect(res.status).toBe(404);
    expect(writes).toBe(0);
  });

  it('초대 코드 형식 BR-XXXXXXXX (혼동 문자 제외)', async () => {
    const res = await post({ action: 'create', branchName: '판교점' });
    expect(res.status).toBe(200);
    expect((await res.json()).newCode).toMatch(/^BR-[A-HJ-NP-Z2-9]{8}$/);
  });

  it('첫 코드 충돌 → 재생성 코드로 저장', async () => {
    store['BranchCodes/BR-AAAAAAAA'] = { company_code: 'OTHER' };
    let n = 0;
    vi.spyOn(crypto, 'randomInt').mockImplementation((() => (n++ < 8 ? 0 : 1)) as any);
    const res = await post({ action: 'create', branchName: '판교점' });
    expect(res.status).toBe(200);
    expect((await res.json()).newCode).toBe('BR-BBBBBBBB');
    expect(store['BranchCodes/BR-BBBBBBBB'].branch_name).toBe('판교점');
    expect(store['BranchCodes/BR-AAAAAAAA'].company_code).toBe('OTHER');
  });

  it('5회 모두 충돌 → 503, 쓰기 0', async () => {
    store['BranchCodes/BR-AAAAAAAA'] = { company_code: 'OTHER' };
    vi.spyOn(crypto, 'randomInt').mockImplementation((() => 0) as any);
    const res = await post({ action: 'create', branchName: '판교점' });
    expect(res.status).toBe(503);
    expect(writes).toBe(0);
  });
});
