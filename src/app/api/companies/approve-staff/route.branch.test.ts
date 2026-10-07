import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({ verifyUser: vi.fn(), getAdminDb: vi.fn(), logWORMEvent: vi.fn() }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));

import { POST } from './route';

let store: Record<string, any>;
let updates: Array<{ path: string; data: any }>;
const ref = (p: string): any => ({
  id: p.split('/').pop(), path: p,
  get: async () => ({ id: p.split('/').pop(), exists: p in store, data: () => store[p] }),
  update: async (d: any) => { updates.push({ path: p, data: d }); },
  collection: (s: string) => col(`${p}/${s}`),
});
const col = (c: string): any => ({
  doc: (id: string) => ref(`${c}/${id}`),
  where: () => ({ get: async () => ({ docs: [], empty: true }) }),
});

function setup(switchOn: boolean, target: any = { role: 'staff', company_code: 'C1', is_approved: false }) {
  store = {
    'Users/T1': target,
    'Companies/C1': { branch_isolation: switchOn },
    'Companies/C1/Branches/B1': { name: '강남', status: 'ACTIVE' },
    'Companies/C1/Branches/DEL': { name: '폐지', status: 'DELETED' },
  };
  updates = [];
  mocks.getAdminDb.mockReturnValue({ collection: (c: string) => col(c) });
  mocks.verifyUser.mockResolvedValue({ uid: 'M1', userData: { role: 'master', company_code: 'C1' }, status: 200 });
}
const post = (body: any) => POST(new NextRequest('http://localhost/api/companies/approve-staff', { method: 'POST', body: JSON.stringify(body) }));

describe('직원 승인 — 지점 지정 (BR-C1)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('스위치 꺼짐·body 지점 없음 → 지금과 같음(is_approved 만)', async () => {
    setup(false);
    expect((await post({ targetUid: 'T1' })).status).toBe(200);
    expect(updates).toEqual([{ path: 'Users/T1', data: { is_approved: true } }]);
  });
  it('스위치 켜짐·대상·body 둘 다 지점 없음 → 400 BRANCH_REQUIRED·쓰기 0', async () => {
    setup(true);
    const res = await post({ targetUid: 'T1' });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('BRANCH_REQUIRED');
    expect(updates).toEqual([]);
  });
  it('스위치 켜짐·대상에 지점 있음 → body 없이 승인', async () => {
    setup(true, { role: 'staff', company_code: 'C1', is_approved: false, branch_uid: 'B1' });
    expect((await post({ targetUid: 'T1' })).status).toBe(200);
  });
  it("없는 ID 'NOPE'·삭제된 지점·숫자 → 400·쓰기 0", async () => {
    setup(true);
    for (const b of ['NOPE', 'DEL', 123]) {
      expect((await post({ targetUid: 'T1', branch_uid: b })).status).toBe(400);
    }
    expect(updates).toEqual([]);
  });
  it("'HQ' → branch_uid null·branch '본사' / 'B1' → 'B1'·마스터 이름", async () => {
    setup(true);
    await post({ targetUid: 'T1', branch_uid: 'HQ' });
    expect(updates[0].data).toEqual({ is_approved: true, branch_uid: null, branch: '본사' });
    setup(false);
    await post({ targetUid: 'T1', branch_uid: 'B1' });
    expect(updates[0].data).toEqual({ is_approved: true, branch_uid: 'B1', branch: '강남' });
  });
});
