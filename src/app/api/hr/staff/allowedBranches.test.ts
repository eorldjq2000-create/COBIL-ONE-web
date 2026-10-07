import { beforeEach, describe, expect, it, vi } from 'vitest';
import { executeStaffUpdate, StaffUpdateError } from './staffUpdateExecutor';

vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: vi.fn().mockResolvedValue(undefined) }));
vi.mock('./staffChangeNotify', () => ({ notifyMasterOfStaffChange: vi.fn().mockResolvedValue(undefined) }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'), delete: vi.fn(() => 'DELETE_FIELD') },
}));

const branchesStore: Record<string, any> = {};
const auditLogsStore: Array<any> = [];

function createMockDb(batchUpdateFn: any, batchCommitFn: any) {
  return {
    runTransaction: vi.fn(),
    collection: vi.fn((colName: string) => {
      if (colName === 'Companies') {
        return {
          doc: vi.fn((cid: string) => ({
            collection: vi.fn((subCol: string) => {
              if (subCol === 'Branches') {
                return {
                  doc: vi.fn((bid: string) => ({
                    get: vi.fn(async () => ({
                      id: bid, exists: Boolean(branchesStore[`${cid}/${bid}`]),
                      data: () => branchesStore[`${cid}/${bid}`],
                    })),
                  })),
                  where: vi.fn((field: string, _op: string, val: any) => ({
                    get: vi.fn(async () => {
                      const docs = Object.entries(branchesStore)
                        .filter(([k, v]) => k.startsWith(`${cid}/`) && v[field] === val && v.status !== 'DELETED')
                        .map(([k, v]) => ({ id: k.split('/')[1], data: () => v }));
                      return { docs, empty: docs.length === 0 };
                    }),
                  })),
                };
              }
              if (subCol === 'AuditTrailLogs') {
                return {
                  doc: vi.fn(() => ({
                    set: vi.fn(async (d: any) => { auditLogsStore.push(d); }),
                  })),
                };
              }
              return {};
            }),
          })),
        };
      }
      if (colName === 'Users') {
        return {
          doc: vi.fn(() => ({
            get: vi.fn(async () => ({ exists: true, data: () => ({ branch_uid: 'HQ' }) })),
          })),
        };
      }
      return {};
    }),
    batch: vi.fn(() => ({
      update: batchUpdateFn,
      commit: batchCommitFn,
    })),
  } as any;
}

describe('BR-C2 staffUpdateExecutor allowed_branch_uids tests (allowedBranches.test.ts)', () => {
  const cc = 'COMP_A';
  let batchUpdateMock: any;
  let batchCommitMock: any;
  let mockDb: any;
  let targetUserDoc: any;

  beforeEach(() => {
    vi.clearAllMocks();
    for (const k of Object.keys(branchesStore)) delete branchesStore[k];
    auditLogsStore.length = 0;

    branchesStore[`${cc}/B_GANGNAM`] = { name: '강남', status: 'ACTIVE' };
    branchesStore[`${cc}/B_PANGYO`] = { name: '판교', status: 'ACTIVE' };
    branchesStore[`COMP_OTHER/B_OTHER`] = { name: '타사지점', status: 'ACTIVE' };

    batchUpdateMock = vi.fn();
    batchCommitMock = vi.fn().mockResolvedValue(undefined);
    mockDb = createMockDb(batchUpdateMock, batchCommitMock);

    const targetData = { company_code: cc, rank: '사원', branch: '강남', user_name: '테스터' };
    targetUserDoc = {
      ref: { get: vi.fn(async () => ({ data: () => targetData })) },
      data: () => targetData,
    };
  });

  const runExecutor = (allowedBranches: any, callerUser: any = { branch_uid: 'B_CALLER' }) =>
    executeStaffUpdate({
      adminDb: mockDb, company_code: cc, uid: 'caller-1', callerRole: 'master',
      callerUser, targetUid: 'target-1', targetUserDoc,
      safeUpdates: { custom_permissions: { allowedBranches } },
      updates: { custom_permissions: { allowedBranches } },
      prevWorkType: '정규직', isTransitioningToRestricted: false,
    });

  it('1. [강남, 없음] → 400·쓰기 0', async () => {
    await expect(runExecutor(['강남', '없음'])).rejects.toMatchObject({ status: 400 });
    expect(batchUpdateMock).not.toHaveBeenCalled();
    expect(batchCommitMock).not.toHaveBeenCalled();
  });

  it('2. [강남] → [uid]', async () => {
    await runExecutor(['강남']);
    expect(batchUpdateMock).toHaveBeenCalledWith(
      targetUserDoc.ref,
      expect.objectContaining({ allowed_branch_uids: ['B_GANGNAM'] })
    );
    expect(batchCommitMock).toHaveBeenCalledTimes(1);
  });

  it('3. 29개 → 400', async () => {
    const list29 = Array.from({ length: 29 }, (_, i) => `지점_${i}`);
    await expect(runExecutor(list29)).rejects.toMatchObject({ status: 400 });
    expect(batchCommitMock).not.toHaveBeenCalled();
  });

  it('4. null → []', async () => {
    await runExecutor(null);
    expect(batchUpdateMock).toHaveBeenCalledWith(
      targetUserDoc.ref,
      expect.objectContaining({ allowed_branch_uids: [] })
    );
  });

  it('5. 다른 회사에만 있는 이름 → 400', async () => {
    await expect(runExecutor(['타사지점'])).rejects.toMatchObject({ status: 400 });
    expect(batchCommitMock).not.toHaveBeenCalled();
  });

  it('6. 본사 별칭 포함 → 제외', async () => {
    await runExecutor(['본사', '강남']);
    expect(batchUpdateMock).toHaveBeenCalledWith(
      targetUserDoc.ref,
      expect.objectContaining({ allowed_branch_uids: ['B_GANGNAM'] })
    );
  });

  it('7. 감사 로그 branch_uid', async () => {
    await runExecutor(['강남'], { branch_uid: 'B_MY_BRANCH' });
    expect(auditLogsStore.length).toBe(1);
    expect(auditLogsStore[0].branch_uid).toBe('B_MY_BRANCH');

    // caller 본사일 때 HQ_BRANCH_UID 확인
    await runExecutor(['강남'], { branch_uid: null });
    expect(auditLogsStore.length).toBe(2);
    expect(auditLogsStore[1].branch_uid).toBe('HQ');
  });
});
