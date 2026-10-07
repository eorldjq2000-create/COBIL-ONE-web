import { describe, it, expect, beforeEach, vi } from 'vitest';

// 경로 기반 메모리 Firestore 목(쓰기 횟수 계수). 쿼리는 같은 컬렉션 직속 문서만.
let store: Record<string, any>;
let writes: number;
let batchCommits: number;
const ref = (p: string): any => ({
  id: p.split('/').pop()!, path: p,
  get: async () => ({ id: p.split('/').pop()!, exists: p in store, data: () => store[p] }),
  collection: (sub: string) => col(`${p}/${sub}`),
});
const direct = (c: string, k: string) => k.startsWith(`${c}/`) && !k.slice(c.length + 1).includes('/');
const col = (c: string): any => {
  let auto = 0;
  const query = (filters: Array<[string, unknown]>): any => {
    const q: any = {
      where: (f: string, _op: string, v: unknown) => query([...filters, [f, v]]),
      limit: () => q,
      get: async () => {
        const docs = Object.keys(store).filter((k) => direct(c, k) && filters.every(([f, v]) => store[k]?.[f] === v))
          .map((k) => ({ id: k.split('/').pop()!, ref: ref(k), data: () => store[k] }));
        return { docs, size: docs.length, empty: docs.length === 0 };
      },
    };
    return q;
  };
  return { doc: (id?: string) => ref(`${c}/${id ?? `auto${++auto}`}`), ...query([]) };
};
const db: any = {
  collection: (c: string) => col(c),
  runTransaction: async (fn: any) => {
    const pending: Array<() => void> = [];
    const t = {
      get: async (r: any) => r.get(),
      set: (r: any, d: any, o?: any) => { pending.push(() => { store[r.path] = o?.merge ? { ...(store[r.path] || {}), ...d } : { ...d }; }); },
      update: (r: any, d: any) => { pending.push(() => { store[r.path] = { ...(store[r.path] || {}), ...d }; }); },
      delete: (r: any) => { pending.push(() => { delete store[r.path]; }); },
    };
    const out = await fn(t);
    writes += pending.length;
    pending.forEach((p) => p());
    return out;
  },
  batch: () => {
    const ops: Array<() => void> = [];
    return {
      update: (r: any, d: any) => { ops.push(() => { store[r.path] = { ...(store[r.path] || {}), ...d }; }); },
      commit: async () => { batchCommits++; writes += ops.length; ops.forEach((o) => o()); },
    };
  },
};

import { handleCreateBranch, handleRenameBranch, handleDeleteBranch } from './handlers/branchActionHandlers';
import { findBranchByName, resolveBranchRef } from '@/lib/branch/branchMaster';

const CC = 'C1';
const HR = `Companies/${CC}/Settings/HR`;
const BR = `Companies/${CC}/Branches`;
const run = async (p: Promise<any>) => { try { return await p; } catch (e: any) { return { status: e.status }; } };

beforeEach(() => { store = {}; writes = 0; batchCommits = 0; });

describe('지점 마스터 — 생성', () => {
  it('정상 → Branches 1(ACTIVE)·본사 마스터·BranchCodes(branch_uid==새 ID)·HR 이름 사본', async () => {
    store[HR] = { branches: [] };
    const res = await handleCreateBranch(db, CC, '강남');
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(store[`${BR}/${body.branch_uid}`]).toMatchObject({ name: '강남', status: 'ACTIVE' });
    expect(store[`${BR}/HQ`]).toMatchObject({ is_hq: true });
    expect(store[`BranchCodes/${body.newCode}`]).toMatchObject({ branch_uid: body.branch_uid, branch_name: '강남', company_code: CC });
    expect(store[HR].branches).toEqual(['강남']);
  });
  it("' 강남 ' vs '강남' → 409·쓰기 0", async () => {
    store[HR] = { branches: [] };
    store[`${BR}/B1`] = { name: '강남', status: 'ACTIVE' };
    const r = await run(handleCreateBranch(db, CC, ' 강남 '));
    expect(r.status).toBe(409);
    expect(writes).toBe(0);
  });
  it('HR.branches 에만 있는 이름 → 409', async () => {
    store[HR] = { branches: ['판교'] };
    expect((await run(handleCreateBranch(db, CC, '판교'))).status).toBe(409);
    expect(writes).toBe(0);
  });
  it("'본사'·'HQ' → 400·쓰기 0", async () => {
    store[HR] = { branches: [] };
    expect((await handleCreateBranch(db, CC, '본사')).status).toBe(400);
    expect((await handleCreateBranch(db, CC, 'HQ')).status).toBe(400);
    expect(writes).toBe(0);
  });
  it('삭제된 같은 이름 지점은 중복이 아니다', async () => {
    store[HR] = { branches: [] };
    store[`${BR}/OLD`] = { name: '강남', status: 'DELETED' };
    expect((await handleCreateBranch(db, CC, '강남')).status).toBe(200);
  });
});

describe('지점 마스터 — 이름 변경', () => {
  beforeEach(() => {
    store[HR] = { branches: ['강남', '판교'] };
    store[`${BR}/B1`] = { name: '강남', status: 'ACTIVE' };
    store['BranchCodes/BR-AAAA'] = { company_code: CC, branch_name: '강남', branch_uid: 'B1' };
  });
  it('정상 → 마스터·코드·HR·직원(uid 일치·옛 이름 일치) 4곳, 다른 지점 직원 0', async () => {
    store['Users/u1'] = { company_code: CC, branch_uid: 'B1', branch: '예전이름' };
    store['Users/u2'] = { company_code: CC, branch: '강남' };
    store['Users/u3'] = { company_code: CC, branch: '판교' };
    const res = await handleRenameBranch(db, CC, '강남', '강남역');
    expect(res.status).toBe(200);
    expect(store[`${BR}/B1`].name).toBe('강남역');
    expect(store['BranchCodes/BR-AAAA'].branch_name).toBe('강남역');
    expect(store[HR].branches).toEqual(['강남역', '판교']);
    expect(store['Users/u1'].branch).toBe('강남역');
    expect(store['Users/u2'].branch).toBe('강남역');
    expect(store['Users/u3'].branch).toBe('판교');
  });
  it('대상 없음 404·새 이름 중복 409 → 쓰기 0', async () => {
    expect((await run(handleRenameBranch(db, CC, '없음', '새'))).status).toBe(404);
    expect((await run(handleRenameBranch(db, CC, '강남', '판교'))).status).toBe(409);
    expect(writes).toBe(0);
  });
  it('직원 501명 → 배치 2회', async () => {
    for (let i = 0; i < 501; i++) store[`Users/x${i}`] = { company_code: CC, branch: '강남' };
    await handleRenameBranch(db, CC, '강남', '강남역');
    expect(batchCommits).toBe(2);
  });
});

describe('지점 마스터 — 삭제', () => {
  beforeEach(() => {
    store[HR] = { branches: ['강남'] };
    store[`${BR}/B1`] = { name: '강남', status: 'ACTIVE' };
  });
  it('uid 로만 소속된 직원 1명 → 409·쓰기 0', async () => {
    store['Users/u1'] = { company_code: CC, branch_uid: 'B1', branch: '다른표기' };
    expect((await run(handleDeleteBranch(db, CC, '강남'))).status).toBe(409);
    expect(writes).toBe(0);
  });
  it('이름으로만 소속된 직원 1명 → 409', async () => {
    store['Users/u1'] = { company_code: CC, branch: '강남' };
    expect((await run(handleDeleteBranch(db, CC, '강남'))).status).toBe(409);
  });
  it('정상 → 마스터 status DELETED(문서 삭제 아님)·HR 제거', async () => {
    const res = await handleDeleteBranch(db, CC, '강남');
    expect(res.status).toBe(200);
    expect(store[`${BR}/B1`]).toMatchObject({ status: 'DELETED' });
    expect(store[HR].branches).toEqual([]);
  });
});

describe('branchMaster 조회', () => {
  it('findBranchByName: 본사 별칭 → 본사, DELETED 제외', async () => {
    store[`${BR}/B1`] = { name: '강남', status: 'DELETED' };
    expect(await findBranchByName(db, db, CC, '본사')).toEqual({ uid: null, name: '본사' });
    expect(await findBranchByName(db, db, CC, '강남')).toBeNull();
  });
  it("resolveBranchRef: uid 우선·'HQ' → 본사·없는 uid → null", async () => {
    store[`${BR}/B1`] = { name: '강남', status: 'ACTIVE' };
    expect(await resolveBranchRef(db, CC, { branch_uid: 'B1' })).toEqual({ uid: 'B1', name: '강남' });
    expect(await resolveBranchRef(db, CC, { branch_uid: 'HQ' })).toEqual({ uid: null, name: '본사' });
    expect(await resolveBranchRef(db, CC, { branch_uid: 'NOPE' })).toBeNull();
    expect(await resolveBranchRef(db, CC, { branch_name: ' 강남 ' })).toEqual({ uid: 'B1', name: '강남' });
  });
});
