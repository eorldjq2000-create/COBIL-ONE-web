import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  userUpdate: vi.fn(),
  transferUpdate: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));

const usersDb: Record<string, any> = {};

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
    collection: vi.fn((colName: string) => {
      if (colName === 'Users') {
        return {
          doc: vi.fn((uid: string) => ({
            get: vi.fn(async () => ({
              exists: Boolean(usersDb[uid]),
              data: () => usersDb[uid],
            })),
            update: mocks.userUpdate,
          })),
        };
      }
      if (colName === 'Companies') {
        return {
          doc: vi.fn(() => ({
            collection: vi.fn((subCol: string) => {
              if (subCol === 'BranchTransfers') {
                return {
                  doc: vi.fn(() => ({
                    update: mocks.transferUpdate,
                  })),
                };
              }
              return {};
            }),
          })),
        };
      }
      return {};
    }),
  }),
}));

import { POST } from './route';

describe('/api/companies/staff-update route tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of Object.keys(usersDb)) delete usersDb[key];
  });

  it('savePermissions·changeRank 400·쓰기 0회', async () => {
    usersDb['target-1'] = { company_code: 'COMP_A', rank: '사원' };
    mocks.verifyUser.mockResolvedValue({
      uid: 'admin-1',
      userData: { company_code: 'COMP_A', role: 'admin', rank: '이사' },
      status: 200,
    });

    const req1 = new NextRequest('http://localhost:3000/api/companies/staff-update', {
      method: 'POST',
      body: JSON.stringify({ action: 'savePermissions', targetUid: 'target-1', payload: { custom_permissions: {} } }),
    });
    const res1 = await POST(req1);
    expect(res1.status).toBe(400);
    expect((await res1.json()).error).toBe('알 수 없는 액션입니다.');
    expect(mocks.userUpdate).toHaveBeenCalledTimes(0);
    expect(mocks.transferUpdate).toHaveBeenCalledTimes(0);

    const req2 = new NextRequest('http://localhost:3000/api/companies/staff-update', {
      method: 'POST',
      body: JSON.stringify({ action: 'changeRank', targetUid: 'target-1', payload: { rank: '대리' } }),
    });
    const res2 = await POST(req2);
    expect(res2.status).toBe(400);
    expect((await res2.json()).error).toBe('알 수 없는 액션입니다.');
    expect(mocks.userUpdate).toHaveBeenCalledTimes(0);
    expect(mocks.transferUpdate).toHaveBeenCalledTimes(0);
  });

  it('acceptTransfer 다른 회사 staffUid 403·쓰기 0회(Users·BranchTransfers 둘 다)', async () => {
    usersDb['target-1'] = { company_code: 'COMP_A', rank: '사원' };
    usersDb['other-staff'] = { company_code: 'COMP_B', rank: '사원' };
    mocks.verifyUser.mockResolvedValue({
      uid: 'dir-1',
      userData: { company_code: 'COMP_A', role: 'staff', rank: '이사' },
      status: 200,
    });

    const req = new NextRequest('http://localhost:3000/api/companies/staff-update', {
      method: 'POST',
      body: JSON.stringify({
        action: 'acceptTransfer',
        targetUid: 'target-1',
        payload: { transferId: 'tf-1', toBranch: '서초지점', staffUid: 'other-staff' },
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('같은 회사의 직원만 관리할 수 있습니다.');
    expect(mocks.userUpdate).toHaveBeenCalledTimes(0);
    expect(mocks.transferUpdate).toHaveBeenCalledTimes(0);
  });

  it('부장이 이사 revoke 403·쓰기 0회', async () => {
    usersDb['target-dir'] = { company_code: 'COMP_A', rank: '이사' };
    mocks.verifyUser.mockResolvedValue({
      uid: 'mgr-1',
      userData: { company_code: 'COMP_A', role: 'staff', rank: '부장' },
      status: 200,
    });

    const req = new NextRequest('http://localhost:3000/api/companies/staff-update', {
      method: 'POST',
      body: JSON.stringify({ action: 'revoke', targetUid: 'target-dir', payload: {} }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mocks.userUpdate).toHaveBeenCalledTimes(0);
    expect(mocks.transferUpdate).toHaveBeenCalledTimes(0);
  });

  it('이사가 사원 acceptTransfer 200', async () => {
    usersDb['target-1'] = { company_code: 'COMP_A', rank: '사원' };
    usersDb['staff-1'] = { company_code: 'COMP_A', rank: '사원' };
    mocks.verifyUser.mockResolvedValue({
      uid: 'dir-1',
      userData: { company_code: 'COMP_A', role: 'staff', rank: '이사' },
      status: 200,
    });

    const req = new NextRequest('http://localhost:3000/api/companies/staff-update', {
      method: 'POST',
      body: JSON.stringify({
        action: 'acceptTransfer',
        targetUid: 'target-1',
        payload: { transferId: 'tf-1', toBranch: '서초지점', staffUid: 'staff-1' },
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.userUpdate).toHaveBeenCalledWith({ branch: '서초지점', custom_permissions: {} });
    expect(mocks.transferUpdate).toHaveBeenCalledWith({ status: 'APPROVED' });
  });
});
