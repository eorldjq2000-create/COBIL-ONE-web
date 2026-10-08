import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), userUpdate: vi.fn(), transferUpdate: vi.fn(), batchCommit: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));

const usersDb: Record<string, any> = {};
const transfersDb: Record<string, any> = {};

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
          doc: vi.fn(() => ({
            get: vi.fn(async () => ({ exists: true, data: () => ({}) })),
            collection: vi.fn((subCol: string) => subCol === 'BranchTransfers' ? {
              doc: vi.fn((tid: string) => ({
                get: vi.fn(async () => ({ exists: Boolean(transfersDb[tid]), data: () => transfersDb[tid] })),
                update: mocks.transferUpdate,
              })),
            } : {}),
          })),
        };
      }
      return {};
    }),
    batch: vi.fn(() => ({
      update: vi.fn((ref: any, data: any) => { if (ref?.update) ref.update(data); }),
      commit: mocks.batchCommit.mockResolvedValue(undefined),
    })),
  }),
}));

import { POST } from './route';

describe('/api/companies/staff-update route tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of Object.keys(usersDb)) delete usersDb[key];
    for (const key of Object.keys(transfersDb)) delete transfersDb[key];
  });

  it('savePermissions·changeRank 400·쓰기 0회', async () => {
    usersDb['target-1'] = { company_code: 'COMP_A', rank: '사원' };
    mocks.verifyUser.mockResolvedValue({ uid: 'admin-1', userData: { company_code: 'COMP_A', role: 'admin', rank: '이사' }, status: 200 });
    const req1 = new NextRequest('http://localhost:3000/api/companies/staff-update', { method: 'POST', body: JSON.stringify({ action: 'savePermissions', targetUid: 'target-1', payload: { custom_permissions: {} } }) });
    const res1 = await POST(req1);
    expect(res1.status).toBe(400);
    expect((await res1.json()).error).toBe('알 수 없는 액션입니다.');

    const req2 = new NextRequest('http://localhost:3000/api/companies/staff-update', { method: 'POST', body: JSON.stringify({ action: 'changeRank', targetUid: 'target-1', payload: { rank: '대리' } }) });
    const res2 = await POST(req2);
    expect(res2.status).toBe(400);
    expect((await res2.json()).error).toBe('알 수 없는 액션입니다.');
    expect(mocks.userUpdate).toHaveBeenCalledTimes(0);
    expect(mocks.transferUpdate).toHaveBeenCalledTimes(0);
    expect(mocks.batchCommit).toHaveBeenCalledTimes(0);
  });

  it('acceptTransfer 다른 회사 staffUid 403·쓰기 0회(Users·BranchTransfers 둘 다)', async () => {
    usersDb['target-1'] = { company_code: 'COMP_A', rank: '사원' };
    usersDb['other-staff'] = { company_code: 'COMP_B', rank: '사원' };
    transfersDb['tf-1'] = { status: 'PENDING', to_branch: '서초지점', staff_uid: 'other-staff' };
    mocks.verifyUser.mockResolvedValue({ uid: 'dir-1', userData: { company_code: 'COMP_A', role: 'staff', rank: '이사' }, status: 200 });

    const req = new NextRequest('http://localhost:3000/api/companies/staff-update', {
      method: 'POST', body: JSON.stringify({ action: 'acceptTransfer', targetUid: 'target-1', payload: { transferId: 'tf-1', toBranch: '서초지점', staffUid: 'other-staff' } }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('같은 회사의 직원만 관리할 수 있습니다.');
    expect(mocks.userUpdate).toHaveBeenCalledTimes(0);
    expect(mocks.transferUpdate).toHaveBeenCalledTimes(0);
    expect(mocks.batchCommit).toHaveBeenCalledTimes(0);
  });

  it('부장이 이사 revoke 403·쓰기 0회', async () => {
    usersDb['target-dir'] = { company_code: 'COMP_A', rank: '이사' };
    mocks.verifyUser.mockResolvedValue({ uid: 'mgr-1', userData: { company_code: 'COMP_A', role: 'staff', rank: '부장' }, status: 200 });
    const req = new NextRequest('http://localhost:3000/api/companies/staff-update', { method: 'POST', body: JSON.stringify({ action: 'revoke', targetUid: 'target-dir', payload: {} }) });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mocks.userUpdate).toHaveBeenCalledTimes(0);
    expect(mocks.transferUpdate).toHaveBeenCalledTimes(0);
  });

  it('이사가 사원 acceptTransfer 200', async () => {
    usersDb['target-1'] = { company_code: 'COMP_A', rank: '사원' };
    usersDb['staff-1'] = { company_code: 'COMP_A', rank: '사원' };
    transfersDb['tf-1'] = { status: 'PENDING', to_branch: '서초지점', staff_uid: 'staff-1' };
    mocks.verifyUser.mockResolvedValue({ uid: 'dir-1', userData: { company_code: 'COMP_A', role: 'staff', rank: '이사' }, status: 200 });

    const req = new NextRequest('http://localhost:3000/api/companies/staff-update', {
      method: 'POST', body: JSON.stringify({ action: 'acceptTransfer', targetUid: 'target-1', payload: { transferId: 'tf-1', toBranch: '서초지점', staffUid: 'staff-1' } }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.userUpdate).toHaveBeenCalledWith({ branch: '서초지점', custom_permissions: {} });
    expect(mocks.transferUpdate).toHaveBeenCalledWith({ status: 'APPROVED' });
  });

  it('acceptTransfer 문서 없음 404·쓰기 0회', async () => {
    usersDb['target-1'] = { company_code: 'COMP_A', rank: '사원' };
    mocks.verifyUser.mockResolvedValue({ uid: 'dir-1', userData: { company_code: 'COMP_A', role: 'staff', rank: '이사' }, status: 200 });
    const req = new NextRequest('http://localhost:3000/api/companies/staff-update', {
      method: 'POST', body: JSON.stringify({ action: 'acceptTransfer', targetUid: 'target-1', payload: { transferId: 'tf-none', staffUid: 'staff-1' } }),
    });
    const res = await POST(req);
    expect(res.status).toBe(404);
    expect(mocks.userUpdate).toHaveBeenCalledTimes(0);
    expect(mocks.transferUpdate).toHaveBeenCalledTimes(0);
    expect(mocks.batchCommit).toHaveBeenCalledTimes(0);
  });

  it('acceptTransfer PENDING 아님 409·쓰기 0회', async () => {
    usersDb['target-1'] = { company_code: 'COMP_A', rank: '사원' };
    transfersDb['tf-done'] = { status: 'APPROVED', to_branch: '서초지점', staff_uid: 'staff-1' };
    mocks.verifyUser.mockResolvedValue({ uid: 'dir-1', userData: { company_code: 'COMP_A', role: 'staff', rank: '이사' }, status: 200 });
    const req = new NextRequest('http://localhost:3000/api/companies/staff-update', {
      method: 'POST', body: JSON.stringify({ action: 'acceptTransfer', targetUid: 'target-1', payload: { transferId: 'tf-done', staffUid: 'staff-1' } }),
    });
    const res = await POST(req);
    expect(res.status).toBe(409);
    expect(mocks.userUpdate).toHaveBeenCalledTimes(0);
    expect(mocks.transferUpdate).toHaveBeenCalledTimes(0);
    expect(mocks.batchCommit).toHaveBeenCalledTimes(0);
  });

  it('acceptTransfer staff_uid 불일치 400·쓰기 0회', async () => {
    usersDb['target-1'] = { company_code: 'COMP_A', rank: '사원' };
    transfersDb['tf-mismatch'] = { status: 'PENDING', to_branch: '서초지점', staff_uid: 'staff-2' };
    mocks.verifyUser.mockResolvedValue({ uid: 'dir-1', userData: { company_code: 'COMP_A', role: 'staff', rank: '이사' }, status: 200 });
    const req = new NextRequest('http://localhost:3000/api/companies/staff-update', {
      method: 'POST', body: JSON.stringify({ action: 'acceptTransfer', targetUid: 'target-1', payload: { transferId: 'tf-mismatch', staffUid: 'staff-1' } }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(mocks.userUpdate).toHaveBeenCalledTimes(0);
    expect(mocks.transferUpdate).toHaveBeenCalledTimes(0);
    expect(mocks.batchCommit).toHaveBeenCalledTimes(0);
  });

  it('acceptTransfer 정상 시 batch 1회에 문서 to_branch 사용(payload.toBranch 가 달라도)', async () => {
    usersDb['target-1'] = { company_code: 'COMP_A', rank: '사원' };
    usersDb['staff-1'] = { company_code: 'COMP_A', rank: '사원' };
    transfersDb['tf-valid'] = { status: 'PENDING', to_branch: '문서지점', staff_uid: 'staff-1' };
    mocks.verifyUser.mockResolvedValue({ uid: 'dir-1', userData: { company_code: 'COMP_A', role: 'staff', rank: '이사' }, status: 200 });

    const req = new NextRequest('http://localhost:3000/api/companies/staff-update', {
      method: 'POST', body: JSON.stringify({ action: 'acceptTransfer', targetUid: 'target-1', payload: { transferId: 'tf-valid', toBranch: '페이로드지점', staffUid: 'staff-1' } }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.userUpdate).toHaveBeenCalledWith({ branch: '문서지점', custom_permissions: {} });
    expect(mocks.transferUpdate).toHaveBeenCalledWith({ status: 'APPROVED' });
    expect(mocks.batchCommit).toHaveBeenCalledTimes(1);
  });

  it('rejectTransfer 없음 404·쓰기 0회', async () => {
    usersDb['target-1'] = { company_code: 'COMP_A', rank: '사원' };
    mocks.verifyUser.mockResolvedValue({ uid: 'dir-1', userData: { company_code: 'COMP_A', role: 'staff', rank: '이사' }, status: 200 });
    const req = new NextRequest('http://localhost:3000/api/companies/staff-update', {
      method: 'POST', body: JSON.stringify({ action: 'rejectTransfer', targetUid: 'target-1', payload: { transferId: 'tf-none' } }),
    });
    const res = await POST(req);
    expect(res.status).toBe(404);
    expect(mocks.transferUpdate).toHaveBeenCalledTimes(0);
  });

  it('부장이 이사 changeName 403·쓰기 0회', async () => {
    usersDb['target-dir'] = { company_code: 'COMP_A', rank: '이사' };
    mocks.verifyUser.mockResolvedValue({ uid: 'mgr-1', userData: { company_code: 'COMP_A', role: 'staff', rank: '부장' }, status: 200 });
    const req = new NextRequest('http://localhost:3000/api/companies/staff-update', {
      method: 'POST', body: JSON.stringify({ action: 'changeName', targetUid: 'target-dir', payload: { name: '새이름' } }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mocks.userUpdate).toHaveBeenCalledTimes(0);
  });
});
