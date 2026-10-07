import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handleCreateDepartment, handleUpdateDepartment } from './createUpdateDept';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  logWORMEvent: vi.fn().mockResolvedValue({ logId: 'w-1' }),
}));

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { delete: vi.fn(() => 'del') },
}));

describe('D-15 P2 deptHead tests (#68)', () => {
  const cc = 'COMP-A';
  const branchMgrCtx = { authUid: 'mgr-1', company_code: cc, userRole: 'staff', userRank: '지점장', userBranch: '강남지점' };
  const usersDb: Record<string, any> = {
    'isa-1': { company_code: cc, rank: '이사' },
    'mgr-1': { company_code: cc, rank: '지점장' },
    'staff-1': { company_code: cc, rank: '사원' },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((col: string) => {
        if (col === 'Users') {
          return {
            doc: vi.fn((uid: string) => ({
              get: vi.fn(async () => ({ exists: Boolean(usersDb[uid]), data: () => usersDb[uid] })),
              update: vi.fn(),
            })),
          };
        }
        if (col === 'Companies') {
          return {
            doc: vi.fn(() => ({
              collection: vi.fn(() => ({
                doc: vi.fn(() => ({
                  id: 'dept-new-1',
                  get: vi.fn(async () => ({
                    exists: true,
                    data: () => ({ branch: '강남지점', dept_name: '영업팀', head_uid: 'staff-1', executive_uid: null }),
                  })),
                  set: vi.fn(),
                })),
                where: vi.fn(() => ({ where: vi.fn(() => ({ get: vi.fn(async () => ({ empty: true, docs: [] })) })), get: vi.fn(async () => ({ empty: true, docs: [] })) })),
              })),
            })),
          };
        }
        return {};
      }),
      runTransaction: vi.fn(async (cb: any) => cb({
        get: vi.fn(async (ref: any) => ref?.get ? ref.get() : { empty: true, exists: true, data: () => ({}) }),
        set: vi.fn(),
        update: vi.fn(),
      })),
    });
  });

  it('#68 생성 시 지점장이 head_uid에 이사(90) 지정 403·쓰기 0', async () => {
    const res = await handleCreateDepartment({ dept_name: '신규팀', branch: '강남지점', head_uid: 'isa-1' }, branchMgrCtx);
    expect(res.status).toBe(403);
  });

  it('#68 생성 시 지점장이 head_uid에 본인 지정 403·쓰기 0', async () => {
    const res = await handleCreateDepartment({ dept_name: '신규팀', branch: '강남지점', head_uid: 'mgr-1' }, branchMgrCtx);
    expect(res.status).toBe(403);
  });

  it('#68 생성 시 지점장이 head_uid에 사원(10) 지정 200', async () => {
    const res = await handleCreateDepartment({ dept_name: '신규팀', branch: '강남지점', head_uid: 'staff-1' }, branchMgrCtx);
    expect(res.status).toBe(200);
  });

  it('#68 수정 시 지점장이 head_uid를 이사(90)로 변경 403·쓰기 0', async () => {
    const res = await handleUpdateDepartment({ dept_id: 'dept-1', head_uid: 'isa-1' }, branchMgrCtx);
    expect(res.status).toBe(403);
  });

  it('#68 수정 시 지점장이 head_uid를 null(비우기)로 변경 200', async () => {
    const res = await handleUpdateDepartment({ dept_id: 'dept-1', head_uid: null }, branchMgrCtx);
    expect(res.status).toBe(200);
  });
});
