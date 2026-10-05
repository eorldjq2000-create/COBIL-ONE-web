import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  logWORMEvent: vi.fn().mockResolvedValue({ logId: 'log-1', wormHash: 'hash-1' }),
  deleteField: vi.fn(() => '__DELETE__'),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { delete: mocks.deleteField } }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { handleUpdateDepartment } from './createUpdateDept';

describe('HR Department Actions Behavior 3 — Update Dept Name Duplicate Check Bypass', () => {
  let deptsStore: Map<string, any>;
  let usersStore: Map<string, any>;
  let queryGetCount: number;
  let deptSetCount: number;

  const ctxDir = { authUid: 'u_dir', company_code: 'COMP_A', userRank: '이사' };

  beforeEach(() => {
    vi.clearAllMocks();
    deptsStore = new Map([
      ['dept_1', { dept_name: '영업팀', branch: '본사', member_uids: ['head_1'] }],
      ['dept_2', { dept_name: '영업팀', branch: '본사', member_uids: [] }],
      ['dept_3', { dept_name: '마케팅팀', branch: '본사', member_uids: [] }],
    ]);
    usersStore = new Map([
      ['head_1', { dept_ids: ['dept_1'], email: 'head1@test.com' }],
    ]);
    queryGetCount = 0;
    deptSetCount = 0;

    const makeDeptDoc = (id: string) => ({
      id,
      get: async () => ({ id, exists: deptsStore.has(id), data: () => deptsStore.get(id) }),
      set: async (data: any, opts?: any) => {
        deptSetCount++;
        deptsStore.set(id, { ...(opts?.merge ? deptsStore.get(id) || {} : {}), ...data });
      },
    });

    const makeDeptQuery = (filters: Array<{ f: string; v: any }>) => ({
      where: (f2: string, _op2: string, v2: any) => makeDeptQuery([...filters, { f: f2, v: v2 }]),
      get: async () => {
        queryGetCount++;
        const docs = Array.from(deptsStore.entries())
          .filter(([, d]) => filters.every((flt) => d[flt.f] === flt.v))
          .map(([id, d]) => ({ id, exists: true, data: () => d }));
        return { empty: docs.length === 0, docs };
      },
    });

    mocks.getAdminDb.mockReturnValue({
      collection: (colName: string) => {
        if (colName === 'Companies') {
          return {
            doc: () => ({
              collection: () => ({
                doc: (id: string) => makeDeptDoc(id),
                where: (f: string, _op: string, v: any) => makeDeptQuery([{ f, v }]),
              }),
            }),
          };
        }
        if (colName === 'Users') {
          return {
            doc: (uid: string) => ({
              id: uid,
              get: async () => ({ id: uid, exists: usersStore.has(uid), data: () => usersStore.get(uid) }),
              update: async (data: any) => {
                usersStore.set(uid, { ...(usersStore.get(uid) || {}), ...data });
              },
            }),
          };
        }
        throw new Error(`Unexpected collection: ${colName}`);
      },
    });
  });

  it('1. 저장된 이름 "영업팀"과 동일한 이름으로 수정 시: 성공, 부서 set 호출됨, 중복 쿼리 get 호출 0회', async () => {
    const res = await handleUpdateDepartment(
      { dept_id: 'dept_1', dept_name: '영업팀', head_uid: 'head_1' },
      ctxDir
    );
    expect(res.status).toBe(200);
    expect((res.data as any).success).toBe(true);
    expect(deptSetCount).toBeGreaterThan(0);
    expect(queryGetCount).toBe(0);
  });

  it('2. 저장된 이름 "영업팀"과 앞뒤 공백만 다른 " 영업팀 " 수정 시: 성공, 중복 쿼리 0회', async () => {
    const res = await handleUpdateDepartment(
      { dept_id: 'dept_1', dept_name: ' 영업팀 ', head_uid: 'head_1' },
      ctxDir
    );
    expect(res.status).toBe(200);
    expect((res.data as any).success).toBe(true);
    expect(deptSetCount).toBeGreaterThan(0);
    expect(queryGetCount).toBe(0);
    expect(deptsStore.get('dept_1')?.dept_name).toBe('영업팀');
  });

  it('3. 저장된 이름 "영업팀"에서 다른 부서 이름 "마케팅팀"으로 변경 시: 409 반환, 부서 set 0회', async () => {
    const res = await handleUpdateDepartment(
      { dept_id: 'dept_1', dept_name: '마케팅팀' },
      ctxDir
    );
    expect(res.status).toBe(409);
    expect((res.data as any).error).toBe('같은 이름의 부서가 이미 있습니다.');
    expect(deptSetCount).toBe(0);
    expect(queryGetCount).toBe(1);
  });
});
