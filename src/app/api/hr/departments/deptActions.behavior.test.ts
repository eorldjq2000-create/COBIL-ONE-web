import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  logWORMEvent: vi.fn().mockResolvedValue({ logId: 'log-1', wormHash: 'hash-1' }),
  deleteField: vi.fn(() => '__DELETE__'),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { delete: mocks.deleteField } }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { handleCreateDepartment, handleUpdateDepartment, handleUpdateAllowedModules } from './createUpdateDept';

describe('HR Department Actions Behavior — createUpdateDept', () => {
  let deptsStore: Map<string, any>;
  let usersStore: Map<string, any>;
  let writeCount: number;

  const ctxDir = { authUid: 'u_dir', company_code: 'COMP_A', userRank: '이사' };
  const ctxBM_HQ = { authUid: 'u_bm', company_code: 'COMP_A', userRank: '지점장', userBranch: '본사' };
  const ctxBM_Other = { authUid: 'u_bm', company_code: 'COMP_A', userRank: '지점장', userBranch: '부산지점' };
  const ctxEmp = { authUid: 'u_emp', company_code: 'COMP_A', userRank: '사원', userBranch: '본사' };

  beforeEach(() => {
    vi.clearAllMocks();
    deptsStore = new Map();
    usersStore = new Map([
      ['head_1', { dept_ids: ['dept_old'], email: 'head1@test.com' }],
      ['head_2', { dept_id: 'dept_legacy', email: 'head2@test.com' }],
    ]);
    writeCount = 0;

    mocks.getAdminDb.mockReturnValue({
      collection: (colName: string) => {
        if (colName === 'Companies') {
          return {
            doc: (_cCode: string) => ({
              collection: (_sName: string) => ({
                doc: (deptId?: string) => {
                  const id = deptId || `dept_${deptsStore.size + 1}`;
                  return {
                    id,
                    get: async () => ({
                      id,
                      exists: deptsStore.has(id),
                      data: () => deptsStore.get(id),
                    }),
                    set: async (data: any, opts?: any) => {
                      writeCount++;
                      const prev = opts?.merge ? deptsStore.get(id) || {} : {};
                      deptsStore.set(id, { ...prev, ...data });
                    },
                    update: async (data: any) => {
                      writeCount++;
                      const prev = deptsStore.get(id) || {};
                      deptsStore.set(id, { ...prev, ...data });
                    },
                  };
                },
              }),
            }),
          };
        }
        if (colName === 'Users') {
          return {
            doc: (uid: string) => ({
              id: uid,
              get: async () => ({
                id: uid,
                exists: usersStore.has(uid),
                data: () => usersStore.get(uid),
              }),
              update: async (data: any) => {
                writeCount++;
                const prev = usersStore.get(uid) || {};
                usersStore.set(uid, { ...prev, ...data });
              },
            }),
          };
        }
        throw new Error(`Unexpected collection: ${colName}`);
      },
    });
  });

  describe('1. handleCreateDepartment', () => {
    it('입력 검증 실패: dept_name 또는 branch 누락 시 400 및 쓰기 0회', async () => {
      const res1 = await handleCreateDepartment({ branch: '본사' }, ctxDir);
      const res2 = await handleCreateDepartment({ dept_name: '영업부' }, ctxDir);
      expect(res1.status).toBe(400);
      expect(res2.status).toBe(400);
      expect(writeCount).toBe(0);
    });

    it('입력 검증 실패: 유효하지 않은 allowed_modules 시 400 및 쓰기 0회', async () => {
      const res = await handleCreateDepartment({ dept_name: '영업부', branch: '본사', allowed_modules: ['invalidKey'] }, ctxDir);
      expect(res.status).toBe(400);
      expect(res.data.error).toContain('유효하지 않은 허용 모듈 키입니다');
      expect(writeCount).toBe(0);
    });

    it('권한 거부: 일반 사원 요청 시 403 및 쓰기 0회', async () => {
      const res = await handleCreateDepartment({ dept_name: '영업부', branch: '본사' }, ctxEmp);
      expect(res.status).toBe(403);
      expect(writeCount).toBe(0);
    });

    it('권한 거부: 타 지점 지점장 요청 시 403 및 쓰기 0회', async () => {
      const res = await handleCreateDepartment({ dept_name: '영업부', branch: '본사' }, ctxBM_Other);
      expect(res.status).toBe(403);
      expect(writeCount).toBe(0);
    });

    it('정상 경로: 본인 지점 지점장 정상 생성 및 Users 부서장 dept_ids 반영', async () => {
      const res = await handleCreateDepartment({ dept_name: '영업부', branch: '본사', head_uid: 'head_1' }, ctxBM_HQ);
      expect(res.status).toBe(200);
      expect(res.data.success).toBe(true);
      expect(deptsStore.get(res.data.dept_id!)?.dept_name).toBe('영업부');
      expect(usersStore.get('head_1')?.dept_ids).toContain(res.data.dept_id!);
      expect(mocks.logWORMEvent).toHaveBeenCalledTimes(1);
    });

    it('중복 재시도 [결함 후보]: 동일 부서명으로 2회 생성 시 중복 방지 없이 각각 신규 생성', async () => {
      const res1 = await handleCreateDepartment({ dept_name: '마케팅부', branch: '본사' }, ctxDir);
      const res2 = await handleCreateDepartment({ dept_name: '마케팅부', branch: '본사' }, ctxDir);
      expect(res1.status).toBe(200);
      expect(res2.status).toBe(200);
      expect(res1.data.dept_id).not.toBe(res2.data.dept_id);
    });
  });

  describe('2. handleUpdateDepartment', () => {
    it('입력 검증 실패: dept_id 누락 시 400 및 쓰기 0회', async () => {
      const res = await handleUpdateDepartment({ dept_name: '개명' }, ctxDir);
      expect(res.status).toBe(400);
      expect(writeCount).toBe(0);
    });

    it('부서 미존재: 404 반환 및 쓰기 0회', async () => {
      const res = await handleUpdateDepartment({ dept_id: 'dept_none', dept_name: '개명' }, ctxDir);
      expect(res.status).toBe(404);
      expect(writeCount).toBe(0);
    });

    it('권한 거부: 타 지점 부서 수정 시도 시 403 및 쓰기 0회', async () => {
      deptsStore.set('dept_1', { dept_name: '개발팀', branch: '본사' });
      const res = await handleUpdateDepartment({ dept_id: 'dept_1', dept_name: '개발2팀' }, ctxBM_Other);
      expect(res.status).toBe(403);
      expect(writeCount).toBe(0);
    });

    it('정상 경로: 부서 정보 및 신규 head_uid 배정 시 member_uids 및 Users 갱신', async () => {
      deptsStore.set('dept_1', { dept_name: '개발팀', branch: '본사', member_uids: [] });
      const res = await handleUpdateDepartment(
        { dept_id: 'dept_1', dept_name: '플랫폼팀', head_uid: 'head_2', allowed_modules: ['canWriteFinance'] },
        ctxDir
      );
      expect(res.status).toBe(200);
      const updated = deptsStore.get('dept_1');
      expect(updated.dept_name).toBe('플랫폼팀');
      expect(updated.member_uids).toContain('head_2');
      expect(usersStore.get('head_2')?.dept_ids).toContain('dept_1');
      expect(mocks.logWORMEvent).toHaveBeenCalledTimes(1);
    });
  });

  describe('3. handleUpdateAllowedModules', () => {
    it('입력 검증 실패: dept_id 누락 또는 모듈 미배열 시 400', async () => {
      const res = await handleUpdateAllowedModules({ dept_id: 'd1' }, ctxDir);
      expect(res.status).toBe(400);
      expect(writeCount).toBe(0);
    });

    it('정상 경로: 허용 모듈 갱신 성공 및 WORM 로그 기록', async () => {
      deptsStore.set('dept_1', { dept_name: '회계팀', branch: '본사', allowed_modules: [] });
      const res = await handleUpdateAllowedModules({ dept_id: 'dept_1', allowed_modules: ['canWriteFinance'] }, ctxDir);
      expect(res.status).toBe(200);
      expect(deptsStore.get('dept_1').allowed_modules).toEqual(['canWriteFinance']);
      expect(mocks.logWORMEvent).toHaveBeenCalledTimes(1);
    });
  });
});
