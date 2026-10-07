import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), userUpdate: vi.fn(), transferUpdate: vi.fn(),
  transferSet: vi.fn(), batchCommit: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP') },
}));

const usersDb: Record<string, any> = {};
const branchesDb: Record<string, any> = {};
const transfersDb: Record<string, any> = {};

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
    runTransaction: vi.fn(),
    collection: vi.fn((colName: string) => {
      if (colName === 'Users') {
        return {
          doc: vi.fn((uid: string) => ({
            id: uid,
            get: vi.fn(async () => ({ exists: Boolean(usersDb[uid]), data: () => usersDb[uid] })),
            update: mocks.userUpdate,
          })),
        };
      }
      if (colName === 'Companies') {
        return {
          doc: vi.fn((cid: string) => ({
            collection: vi.fn((subCol: string) => {
              if (subCol === 'Branches') {
                return {
                  doc: vi.fn((bid: string) => ({
                    get: vi.fn(async () => ({
                      id: bid, exists: Boolean(branchesDb[`${cid}/${bid}`]),
                      data: () => branchesDb[`${cid}/${bid}`],
                    })),
                  })),
                  where: vi.fn((field: string, _op: string, val: any) => ({
                    get: vi.fn(async () => {
                      const docs = Object.entries(branchesDb)
                        .filter(([k, v]) => k.startsWith(`${cid}/`) && v[field] === val)
                        .map(([k, v]) => ({ id: k.split('/')[1], data: () => v }));
                      return { docs, empty: docs.length === 0 };
                    }),
                  })),
                };
              }
              if (subCol === 'BranchTransfers') {
                return {
                  doc: vi.fn((tid?: string) => ({
                    id: tid || 'new-tf',
                    get: vi.fn(async () => ({
                      exists: Boolean(transfersDb[tid || '']),
                      data: () => transfersDb[tid || ''],
                    })),
                    set: mocks.transferSet, update: mocks.transferUpdate,
                  })),
                  where: vi.fn(() => ({ get: vi.fn(async () => ({ docs: [] })) })),
                };
              }
              return {};
            }),
          })),
        };
      }
      return {};
    }),
    batch: vi.fn(() => ({
      update: vi.fn((ref: any, data: any) => { if (ref?.update) ref.update(data); }),
      set: vi.fn((ref: any, data: any) => { if (ref?.set) ref.set(data); }),
      commit: mocks.batchCommit.mockResolvedValue(undefined),
    })),
  }),
}));

import { POST } from './route';

const makeReq = (action: string, targetUid: string, payload: any) =>
  new NextRequest('http://localhost/api/companies/staff-update', {
    method: 'POST', body: JSON.stringify({ action, targetUid, payload }),
  });

describe('BR-C2 지점 변경·발령·허용 지점 테스트 (branchChange.test.ts)', () => {
  const cc = 'COMP_A';
  beforeEach(() => {
    vi.clearAllMocks();
    for (const k of Object.keys(usersDb)) delete usersDb[k];
    for (const k of Object.keys(branchesDb)) delete branchesDb[k];
    for (const k of Object.keys(transfersDb)) delete transfersDb[k];
    usersDb['target-1'] = { company_code: cc, rank: '사원', branch: '본사', user_name: '이직원' };
    branchesDb[`${cc}/B1`] = { name: '강남점', status: 'ACTIVE' };
    branchesDb[`${cc}/B_DEL`] = { name: '폐지점', status: 'DELETED' };
    mocks.verifyUser.mockResolvedValue({
      uid: 'dir-1', userData: { company_code: cc, role: 'master', rank: '대표', user_name: '김대표' }, status: 200,
    });
  });

  it('1. changeBranch 없는지점 400·쓰기 0', async () => {
    const res = await POST(makeReq('changeBranch', 'target-1', { branch: '유령지점' }));
    expect(res.status).toBe(400);
    expect(mocks.userUpdate).not.toHaveBeenCalled();
  });

  it('2. changeBranch 본사 → branch 본사·branch_uid null', async () => {
    const res = await POST(makeReq('changeBranch', 'target-1', { branch: '본사' }));
    expect(res.status).toBe(200);
    expect(mocks.userUpdate).toHaveBeenCalledWith({ branch: '본사', branch_uid: null });
  });

  it('3. changeBranch B1 uid 입력 → 마스터 이름', async () => {
    const res = await POST(makeReq('changeBranch', 'target-1', { branch_uid: 'B1' }));
    expect(res.status).toBe(200);
    expect(mocks.userUpdate).toHaveBeenCalledWith({ branch: '강남점', branch_uid: 'B1' });
  });

  it('4. immediateTransfer → Users{ branch, branch_uid, custom_permissions:{}, allowed_branch_uids:[] } + 이력 1', async () => {
    const res = await POST(makeReq('immediateTransfer', 'target-1', { toBranch: '강남점' }));
    expect(res.status).toBe(200);
    expect(mocks.userUpdate).toHaveBeenCalledWith({
      branch: '강남점', branch_uid: 'B1', custom_permissions: {}, allowed_branch_uids: [],
    });
    expect(mocks.transferSet).toHaveBeenCalledWith(expect.objectContaining({
      status: 'IMMEDIATE', staff_uid: 'target-1', to_branch: '강남점', to_branch_uid: 'B1',
      approved_at: 'SERVER_TIMESTAMP', requested_by_uid: 'dir-1',
    }));
    expect(mocks.batchCommit).toHaveBeenCalledTimes(1);
  });

  it('5. acceptTransfer 대상 지점 DELETED → 409·Users·transfer 쓰기 0', async () => {
    transfersDb['tf-del'] = { status: 'PENDING', to_branch: '폐지점', staff_uid: 'target-1', to_branch_uid: 'B_DEL' };
    const res = await POST(makeReq('acceptTransfer', 'target-1', { transferId: 'tf-del', staffUid: 'target-1' }));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('BRANCH_CHANGED');
    expect(mocks.userUpdate).not.toHaveBeenCalled();
    expect(mocks.transferUpdate).not.toHaveBeenCalled();
  });

  it('6. 정상 accept → approved_at·to_branch_uid', async () => {
    transfersDb['tf-ok'] = { status: 'PENDING', to_branch: '강남점', staff_uid: 'target-1', to_branch_uid: 'B1' };
    const res = await POST(makeReq('acceptTransfer', 'target-1', { transferId: 'tf-ok', staffUid: 'target-1' }));
    expect(res.status).toBe(200);
    expect(mocks.userUpdate).toHaveBeenCalledWith({
      branch: '강남점', branch_uid: 'B1', custom_permissions: {}, allowed_branch_uids: [],
    });
    expect(mocks.transferUpdate).toHaveBeenCalledWith({
      status: 'APPROVED', approved_at: 'SERVER_TIMESTAMP', approved_by_uid: 'dir-1', to_branch_uid: 'B1',
    });
    expect(mocks.batchCommit).toHaveBeenCalledTimes(1);
  });

  it('7. revoke → branch·branch_uid null·allowed []', async () => {
    const res = await POST(makeReq('revoke', 'target-1', {}));
    expect(res.status).toBe(200);
    expect(mocks.userUpdate).toHaveBeenCalledWith(expect.objectContaining({
      branch: null, branch_id: null, branch_uid: null, allowed_branch_uids: [],
    }));
  });

  it('8. requestTransfer → to_branch_uid 저장', async () => {
    const res = await POST(makeReq('requestTransfer', 'target-1', { toBranch: '강남점' }));
    expect(res.status).toBe(200);
    expect(mocks.transferSet).toHaveBeenCalledWith(expect.objectContaining({
      to_branch: '강남점', to_branch_uid: 'B1', status: 'PENDING',
    }));
  });
});
