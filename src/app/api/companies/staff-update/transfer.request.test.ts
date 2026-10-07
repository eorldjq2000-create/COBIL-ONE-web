import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), userUpdate: vi.fn(), transferUpdate: vi.fn(), transferSet: vi.fn(), batchCommit: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP') },
}));

const usersDb: Record<string, any> = {};
const hrDb: Record<string, any> = {};
const transfersList: Array<{ id: string; data: Record<string, any> }> = [];

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
    collection: vi.fn((colName: string) => {
      if (colName === 'Users') {
        return {
          doc: vi.fn((uid: string) => ({
            get: vi.fn(async () => ({ exists: Boolean(usersDb[uid]), data: () => usersDb[uid] })),
            update: mocks.userUpdate,
          })),
        };
      }
      if (colName === 'Companies') {
        return {
          doc: vi.fn((cid: string) => ({
            collection: vi.fn((subCol: string) => subCol === 'Settings' ? {
              doc: vi.fn((docId: string) => ({
                get: vi.fn(async () => ({ exists: Boolean(hrDb[`${cid}/${docId}`]), data: () => hrDb[`${cid}/${docId}`] })),
              })),
            } : subCol === 'BranchTransfers' ? {
              where: vi.fn((field: string, _op: string, val: any) => ({
                get: vi.fn(async () => ({
                  docs: transfersList.filter(t => t.data[field] === val).map(t => ({ id: t.id, data: () => t.data })),
                })),
              })),
              doc: vi.fn(() => ({ set: mocks.transferSet, update: mocks.transferUpdate })),
            } : {}),
          })),
        };
      }
      return {};
    }),
    batch: vi.fn(() => ({ update: vi.fn(), commit: mocks.batchCommit })),
  }),
}));

import { POST } from './route';

function makeReq(action: string, targetUid: string, payload: any) {
  return new NextRequest('http://localhost:3000/api/companies/staff-update', {
    method: 'POST', body: JSON.stringify({ action, targetUid, payload }),
  });
}

function expectZeroWrites() {
  expect(mocks.userUpdate).toHaveBeenCalledTimes(0);
  expect(mocks.transferUpdate).toHaveBeenCalledTimes(0);
  expect(mocks.transferSet).toHaveBeenCalledTimes(0);
  expect(mocks.batchCommit).toHaveBeenCalledTimes(0);
}

describe('/api/companies/staff-update transfer.request tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of Object.keys(usersDb)) delete usersDb[key];
    for (const key of Object.keys(hrDb)) delete hrDb[key];
    transfersList.length = 0;
  });

  it('다른 회사 대상 403·쓰기 0회', async () => {
    usersDb['target-1'] = { company_code: 'COMP_B', rank: '사원', user_name: '타사직원' };
    mocks.verifyUser.mockResolvedValue({
      uid: 'dir-1', userData: { company_code: 'COMP_A', role: 'admin', rank: '이사', user_name: '김이사' }, status: 200,
    });
    const res = await POST(makeReq('requestTransfer', 'target-1', { toBranch: '판교점' }));
    expect(res.status).toBe(403);
    expectZeroWrites();
  });

  it('대상 없음 404·쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'dir-1', userData: { company_code: 'COMP_A', role: 'admin', rank: '이사', user_name: '김이사' }, status: 200,
    });
    const res = await POST(makeReq('requestTransfer', 'non-existent', { toBranch: '판교점' }));
    expect(res.status).toBe(404);
    expectZeroWrites();
  });

  it('\'없는지점\' 400·쓰기 0회', async () => {
    usersDb['target-1'] = { company_code: 'COMP_A', rank: '사원', user_name: '이직원', branch: '본사' };
    hrDb['COMP_A/HR'] = { branches: ['본사', '판교점'] };
    mocks.verifyUser.mockResolvedValue({
      uid: 'dir-1', userData: { company_code: 'COMP_A', role: 'admin', rank: '이사', user_name: '김이사' }, status: 200,
    });
    const res = await POST(makeReq('requestTransfer', 'target-1', { toBranch: '유령지점' }));
    expect(res.status).toBe(400);
    expectZeroWrites();
  });

  it('현재 지점과 같음 400·쓰기 0회', async () => {
    usersDb['target-1'] = { company_code: 'COMP_A', rank: '사원', user_name: '이직원', branch: '본사' };
    usersDb['target-2'] = { company_code: 'COMP_A', rank: '사원', user_name: '박직원', branch: '판교점' };
    usersDb['target-3'] = { company_code: 'COMP_A', rank: '사원', user_name: '최직원' };
    hrDb['COMP_A/HR'] = { branches: ['본사', '판교점'] };
    mocks.verifyUser.mockResolvedValue({
      uid: 'dir-1', userData: { company_code: 'COMP_A', role: 'admin', rank: '이사', user_name: '김이사' }, status: 200,
    });

    const res1 = await POST(makeReq('requestTransfer', 'target-1', { toBranch: '본사' }));
    expect(res1.status).toBe(400);
    const res2 = await POST(makeReq('requestTransfer', 'target-2', { toBranch: '판교점' }));
    expect(res2.status).toBe(400);
    const res3 = await POST(makeReq('requestTransfer', 'target-3', { toBranch: 'HQ' }));
    expect(res3.status).toBe(400);
    expectZeroWrites();
  });

  it('PENDING 중복 409·쓰기 0회', async () => {
    usersDb['target-1'] = { company_code: 'COMP_A', rank: '사원', user_name: '이직원', branch: '본사' };
    hrDb['COMP_A/HR'] = { branches: ['본사', '판교점'] };
    transfersList.push({ id: 'tr-old', data: { staff_uid: 'target-1', status: 'PENDING' } });
    mocks.verifyUser.mockResolvedValue({
      uid: 'dir-1', userData: { company_code: 'COMP_A', role: 'admin', rank: '이사', user_name: '김이사' }, status: 200,
    });
    const res = await POST(makeReq('requestTransfer', 'target-1', { toBranch: '판교점' }));
    expect(res.status).toBe(409);
    expectZeroWrites();
  });

  it('권한 없는 사용자(대리 등 부장 미만) 403·쓰기 0회', async () => {
    usersDb['target-1'] = { company_code: 'COMP_A', rank: '사원', user_name: '이직원', branch: '본사' };
    hrDb['COMP_A/HR'] = { branches: ['본사', '판교점'] };
    mocks.verifyUser.mockResolvedValue({
      uid: 'sub-1', userData: { company_code: 'COMP_A', role: 'staff', rank: '대리', user_name: '정대리' }, status: 200,
    });
    const res = await POST(makeReq('requestTransfer', 'target-1', { toBranch: '판교점' }));
    expect(res.status).toBe(403);
    expectZeroWrites();
  });

  it('부장 요청자 정상 요청: set 1회', async () => {
    usersDb['target-1'] = { company_code: 'COMP_A', rank: '사원', user_name: '이직원', branch: '본사' };
    hrDb['COMP_A/HR'] = { branches: ['본사', '판교점'] };
    mocks.verifyUser.mockResolvedValue({
      uid: 'mgr-1', userData: { company_code: 'COMP_A', role: 'staff', rank: '부장', user_name: '최부장' }, status: 200,
    });
    const res = await POST(makeReq('requestTransfer', 'target-1', { toBranch: '판교점' }));
    expect(res.status).toBe(200);
    expect(mocks.transferSet).toHaveBeenCalledTimes(1);
  });

  it('본인 대상 400 및 동급/상급자 대상 403·쓰기 0회', async () => {
    usersDb['dir-1'] = { company_code: 'COMP_A', rank: '이사', user_name: '김이사', branch: '본사' };
    usersDb['rep-1'] = { company_code: 'COMP_A', rank: '대표', user_name: '박대표', branch: '본사' };
    hrDb['COMP_A/HR'] = { branches: ['본사', '판교점'] };
    mocks.verifyUser.mockResolvedValue({
      uid: 'dir-1', userData: { company_code: 'COMP_A', role: 'staff', rank: '이사', user_name: '김이사' }, status: 200,
    });
    const res1 = await POST(makeReq('requestTransfer', 'dir-1', { toBranch: '판교점' }));
    expect(res1.status).toBe(400);
    const res2 = await POST(makeReq('requestTransfer', 'rep-1', { toBranch: '판교점' }));
    expect(res2.status).toBe(403);
    expectZeroWrites();
  });

  it('정상 요청: set 1회, 저장 키 집합 8개 일치, payload 변조값 무시(서버값 적용)', async () => {
    usersDb['target-1'] = { company_code: 'COMP_A', rank: '사원', user_name: '이신입', branch: '본사' };
    hrDb['COMP_A/HR'] = { branches: ['본사', '판교점'] };
    mocks.verifyUser.mockResolvedValue({
      uid: 'dir-1', userData: { company_code: 'COMP_A', role: 'admin', rank: '이사', user_name: '김이사' }, status: 200,
    });
    const res = await POST(makeReq('requestTransfer', 'target-1', {
      toBranch: '판교점', from_branch: '해킹지점', requested_by_uid: 'hacker-uid', status: 'APPROVED', extraField: 'inject',
    }));
    expect(res.status).toBe(200);
    expect(mocks.transferSet).toHaveBeenCalledTimes(1);
    expect(mocks.userUpdate).toHaveBeenCalledTimes(0);
    expect(mocks.transferUpdate).toHaveBeenCalledTimes(0);
    expect(mocks.batchCommit).toHaveBeenCalledTimes(0);

    const saved = mocks.transferSet.mock.calls[0][0];
    const expectedKeys = ['from_branch', 'requested_at', 'requested_by_name', 'requested_by_uid', 'staff_name', 'staff_uid', 'status', 'to_branch'];
    expect(Object.keys(saved).sort()).toEqual(expectedKeys.sort());
    expect(saved.staff_uid).toBe('target-1');
    expect(saved.staff_name).toBe('이신입');
    expect(saved.from_branch).toBe('본사');
    expect(saved.to_branch).toBe('판교점');
    expect(saved.status).toBe('PENDING');
    expect(saved.requested_by_name).toBe('김이사');
    expect(saved.requested_by_uid).toBe('dir-1');
    expect(saved.requested_at).toBe('SERVER_TIMESTAMP');
  });
});
