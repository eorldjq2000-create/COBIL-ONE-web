import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  logWORMEvent: vi.fn().mockResolvedValue({ logId: 'log-1', wormHash: 'hash-1' }),
  deleteField: vi.fn(() => '__DELETE__'),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { delete: mocks.deleteField } }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { handleDeleteDepartment, handleAssignMembers } from './deleteAssignDept';

describe('HR Department Actions Behavior — deleteAssignDept', () => {
  let deptsStore: Map<string, any>;
  let usersStore: Map<string, any>;
  let commitCount: number;

  const ctxDir = { authUid: 'u_dir', company_code: 'COMP_A', userRank: '이사' };
  const ctxBM_HQ = { authUid: 'u_bm', company_code: 'COMP_A', userRank: '지점장', userBranch: '본사' };
  const ctxBM_Other = { authUid: 'u_bm', company_code: 'COMP_A', userRank: '지점장', userBranch: '부산지점' };
  const ctxEmp = { authUid: 'u_emp', company_code: 'COMP_A', userRank: '사원', userBranch: '본사' };

  beforeEach(() => {
    vi.clearAllMocks();
    deptsStore = new Map([
      ['dept_1', { dept_name: '영업1팀', branch: '본사', member_uids: ['u_old'] }],
    ]);
    usersStore = new Map([
      ['u_old', { dept_ids: ['dept_1'], email: 'old@test.com' }],
      ['u_new', { dept_ids: [], email: 'new@test.com' }],
      ['u_legacy', { dept_id: 'dept_1', email: 'legacy@test.com' }],
    ]);
    commitCount = 0;

    mocks.getAdminDb.mockReturnValue({
      collection: (colName: string) => {
        if (colName === 'Companies') {
          return {
            doc: (_cCode: string) => ({
              collection: (_sName: string) => ({
                doc: (id: string) => ({
                  id,
                  get: async () => ({ id, exists: deptsStore.has(id), data: () => deptsStore.get(id) }),
                }),
              }),
            }),
          };
        }
        if (colName === 'Users') {
          return {
            doc: (uid: string) => ({
              id: uid,
              ref: { id: uid, type: 'user' },
              get: async () => ({ id: uid, ref: { id: uid, type: 'user' }, exists: usersStore.has(uid), data: () => usersStore.get(uid) }),
            }),
            where: (field: string, op: string, val: any) => ({
              get: async () => {
                const docs: any[] = [];
                usersStore.forEach((uData, uid) => {
                  if (op === 'array-contains' && field === 'dept_ids' && Array.isArray(uData.dept_ids) && uData.dept_ids.includes(val)) {
                    docs.push({ id: uid, ref: { id: uid, type: 'user' }, data: () => uData });
                  } else if (op === '==' && field === 'dept_id' && uData.dept_id === val) {
                    docs.push({ id: uid, ref: { id: uid, type: 'user' }, data: () => uData });
                  }
                });
                return { docs };
              },
            }),
          };
        }
        throw new Error(`Unexpected collection: ${colName}`);
      },
      batch: () => {
        const ops: any[] = [];
        return {
          update: (ref: any, data: any) => ops.push({ type: 'update', ref, data }),
          delete: (ref: any) => ops.push({ type: 'delete', ref }),
          commit: async () => {
            commitCount++;
            for (const op of ops) {
              if (op.ref.type === 'user') {
                const u = usersStore.get(op.ref.id) || {};
                usersStore.set(op.ref.id, { ...u, ...op.data });
              } else if (op.type === 'delete') {
                deptsStore.delete(op.ref.id);
              } else if (op.type === 'update') {
                const d = deptsStore.get(op.ref.id) || {};
                deptsStore.set(op.ref.id, { ...d, ...op.data });
              }
            }
          },
        };
      },
    });
  });

  describe('1. handleDeleteDepartment', () => {
    it('입력 검증 실패: dept_id 누락 시 400 반환 및 commit 0회', async () => {
      const res = await handleDeleteDepartment({}, ctxDir);
      expect(res.status).toBe(400);
      expect(commitCount).toBe(0);
    });

    it('미존재 부서: 404 반환 및 commit 0회', async () => {
      const res = await handleDeleteDepartment({ dept_id: 'dept_none' }, ctxDir);
      expect(res.status).toBe(404);
      expect(commitCount).toBe(0);
    });

    it('권한 거부: 일반 사원 또는 타 지점 지점장 요청 시 403 및 commit 0회', async () => {
      const res1 = await handleDeleteDepartment({ dept_id: 'dept_1' }, ctxEmp);
      const res2 = await handleDeleteDepartment({ dept_id: 'dept_1' }, ctxBM_Other);
      expect(res1.status).toBe(403);
      expect(res2.status).toBe(403);
      expect(commitCount).toBe(0);
    });

    it('정상 삭제: 소속 직원 dept_ids/legacy 정리 후 부서 삭제 commit 실행 (하위부서 분기 없음)', async () => {
      const res = await handleDeleteDepartment({ dept_id: 'dept_1' }, ctxBM_HQ);
      expect(res.status).toBe(200);
      expect(commitCount).toBe(1);
      expect(deptsStore.has('dept_1')).toBe(false);
      expect(usersStore.get('u_old').dept_ids).not.toContain('dept_1');
      expect(usersStore.get('u_legacy').dept_ids).not.toContain('dept_1');
      expect(mocks.logWORMEvent).toHaveBeenCalledTimes(1);
    });

    it('삭제 재시도: 이미 삭제된 부서 재요청 시 404 반환', async () => {
      await handleDeleteDepartment({ dept_id: 'dept_1' }, ctxDir);
      const res = await handleDeleteDepartment({ dept_id: 'dept_1' }, ctxDir);
      expect(res.status).toBe(404);
    });
  });

  describe('2. handleAssignMembers', () => {
    it('입력 검증 실패: dept_id 누락 또는 member_uids 배열 누락 시 400', async () => {
      const res1 = await handleAssignMembers({ member_uids: ['u_1'] }, ctxDir);
      const res2 = await handleAssignMembers({ dept_id: 'dept_1' }, ctxDir);
      expect(res1.status).toBe(400);
      expect(res2.status).toBe(400);
      expect(commitCount).toBe(0);
    });

    it('미존재 부서: 404 반환 및 commit 0회', async () => {
      const res = await handleAssignMembers({ dept_id: 'dept_none', member_uids: ['u_1'] }, ctxDir);
      expect(res.status).toBe(404);
      expect(commitCount).toBe(0);
    });

    it('권한 거부: 타 지점 지점장 요청 시 403 및 commit 0회', async () => {
      const res = await handleAssignMembers({ dept_id: 'dept_1', member_uids: ['u_new'] }, ctxBM_Other);
      expect(res.status).toBe(403);
      expect(commitCount).toBe(0);
    });

    it('정상 배정: 신규 추가/제외 멤버 반영 및 deptDoc member_uids 갱신', async () => {
      const res = await handleAssignMembers({ dept_id: 'dept_1', member_uids: ['u_new'] }, ctxDir);
      expect(res.status).toBe(200);
      expect(commitCount).toBe(1);
      expect(usersStore.get('u_new').dept_ids).toContain('dept_1');
      expect(usersStore.get('u_old').dept_ids).not.toContain('dept_1');
      expect(deptsStore.get('dept_1').member_uids).toEqual(['u_new']);
      expect(mocks.logWORMEvent).toHaveBeenCalledTimes(1);
    });

    it('외래키 방어: 존재하지 않는 userUid 배정 시 400 반환 및 쓰기 0회', async () => {
      const res = await handleAssignMembers({ dept_id: 'dept_1', member_uids: ['u_ghost_999'] }, ctxDir);
      expect(res.status).toBe(400);
      expect(res.data.error).toBe('존재하지 않는 직원이 포함되어 있습니다.');
      expect(commitCount).toBe(0);
      expect(deptsStore.get('dept_1').member_uids).not.toContain('u_ghost_999');
    });
  });
});
