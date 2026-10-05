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

    const makeDeptDoc = (deptId?: string) => {
      const id = deptId || `dept_${deptsStore.size + 1}`;
      return {
        id,
        get: async () => ({ id, exists: deptsStore.has(id), data: () => deptsStore.get(id) }),
        set: async (data: any, opts?: any) => {
          writeCount++;
          deptsStore.set(id, { ...(opts?.merge ? deptsStore.get(id) || {} : {}), ...data });
        },
        update: async (data: any) => {
          writeCount++;
          deptsStore.set(id, { ...(deptsStore.get(id) || {}), ...data });
        },
      };
    };

    const makeDeptQuery = (filters: Array<{ f: string; v: any }>) => ({
      where: (f2: string, _op2: string, v2: any) => makeDeptQuery([...filters, { f: f2, v: v2 }]),
      get: async () => {
        const docs = Array.from(deptsStore.entries())
          .filter(([, d]) => filters.every((flt) => d[flt.f] === flt.v))
          .map(([id, d]) => ({ id, exists: true, data: () => d }));
        return { empty: docs.length === 0, docs };
      },
    });

    mocks.getAdminDb.mockReturnValue({
      runTransaction: async (fn: any) => {
        let hasWritten = false;
        return await fn({
          get: async (target: any) => {
            if (hasWritten) throw new Error('Firestore transactions require all reads to be executed before all writes');
            return target.get();
          },
          set: (ref: any, data: any, opts?: any) => { hasWritten = true; return ref.set(data, opts); },
          update: (ref: any, data: any) => { hasWritten = true; return ref.update(data); },
        });
      },
      collection: (colName: string) => {
        if (colName === 'Companies') {
          return {
            doc: () => ({
              collection: () => ({
                doc: (id?: string) => makeDeptDoc(id),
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
                writeCount++;
                usersStore.set(uid, { ...(usersStore.get(uid) || {}), ...data });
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
      expect([res1.status, res2.status]).toEqual([400, 400]);
      expect(writeCount).toBe(0);
    });

    it('입력 검증 실패: 유효하지 않은 allowed_modules 시 400 및 쓰기 0회', async () => {
      const res = await handleCreateDepartment({ dept_name: '영업부', branch: '본사', allowed_modules: ['invalidKey'] }, ctxDir);
      expect(res.status).toBe(400);
      expect((res.data as any).error).toContain('유효하지 않은 허용 모듈 키입니다');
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
      expect((res.data as any).success).toBe(true);
      expect(deptsStore.get((res.data as any).dept_id)?.dept_name).toBe('영업부');
      expect(usersStore.get('head_1')?.dept_ids).toContain((res.data as any).dept_id);
      expect(mocks.logWORMEvent).toHaveBeenCalledTimes(1);
    });

    it('원자적 방어: 부서장 유저 미존재 시 400 반환 및 쓰기 0회', async () => {
      const res = await handleCreateDepartment({ dept_name: '신규팀', branch: '본사', head_uid: 'ghost_user' }, ctxDir);
      expect(res.status).toBe(400);
      expect((res.data as any).error).toBe('부서장으로 지정한 직원을 찾을 수 없습니다.');
      expect(writeCount).toBe(0);
      expect(deptsStore.size).toBe(0);
    });

    it('중복 재시도: 동일 부서명으로 2회 생성 시 409 반환 및 쓰기 0회', async () => {
      const res1 = await handleCreateDepartment({ dept_name: '마케팅부', branch: '본사' }, ctxDir);
      expect(res1.status).toBe(200);
      const writesAfterFirst = writeCount;
      const res2 = await handleCreateDepartment({ dept_name: '마케팅부', branch: '본사' }, ctxDir);
      expect(res2.status).toBe(409);
      expect((res2.data as any).error).toBe('같은 이름의 부서가 이미 있습니다.');
      expect(writeCount).toBe(writesAfterFirst);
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

    it('수정 시 중복 방어: 타 부서와 이름 중복 시 409 반환', async () => {
      deptsStore.set('dept_1', { dept_name: '영업팀', branch: '본사' });
      deptsStore.set('dept_2', { dept_name: '개발팀', branch: '본사' });
      const res = await handleUpdateDepartment({ dept_id: 'dept_2', dept_name: '영업팀' }, ctxDir);
      expect(res.status).toBe(409);
      expect(res.data.error).toBe('같은 이름의 부서가 이미 있습니다.');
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
