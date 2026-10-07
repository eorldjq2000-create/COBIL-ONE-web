import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  logWORMEvent: vi.fn().mockResolvedValue({ logId: 'w-1' }),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));

import { POST as approveStaffPOST } from './approve-staff/route';
import { POST as staffUpdatePOST } from './staff-update/route';

describe('D-15 P2 rankUnify tests (approve-staff & staff-update)', () => {
  const cc = 'COMP-A';
  let targetUpdateMock: any;
  let targetData: any;

  beforeEach(() => {
    vi.clearAllMocks();
    targetUpdateMock = vi.fn().mockResolvedValue(true);
    targetData = { company_code: cc, rank: '사원', is_approved: false };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((col: string) => {
        if (col === 'Users') {
          return {
            doc: vi.fn(() => ({
              get: vi.fn(async () => ({ exists: Boolean(targetData), data: () => targetData })),
              update: targetUpdateMock,
            })),
          };
        }
        // BR-C2 이후 changeBranch 는 지점 마스터로 지점을 확인한다 — '강남' 지점이 있는 회사 목(목 추가만)
        if (col === 'Companies') {
          const branchDocs = [{ id: 'B-GN', data: () => ({ name: '강남', status: 'ACTIVE' }) }];
          return {
            doc: vi.fn(() => ({
              get: vi.fn(async () => ({ exists: true, data: () => ({}) })),
              collection: vi.fn(() => ({
                where: vi.fn(() => ({ get: vi.fn(async () => ({ docs: branchDocs, empty: false })) })),
                doc: vi.fn((id: string) => ({ get: vi.fn(async () => ({ exists: id === 'B-GN', data: () => branchDocs[0].data() })) })),
              })),
            })),
          };
        }
        return {};
      }),
    });
  });

  const approveReq = (targetUid: string) => new NextRequest('http://localhost/api/companies/approve-staff', {
    method: 'POST', body: JSON.stringify({ targetUid }),
  });
  const updateReq = (body: any) => new NextRequest('http://localhost/api/companies/staff-update', {
    method: 'POST', body: JSON.stringify(body),
  });

  it('#37 지점장(80): 사원 승인 200 + WORM 1', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'branch-mgr', userData: { company_code: cc, role: 'staff', rank: '지점장' } });
    const res = await approveStaffPOST(approveReq('target-1'));
    expect(res.status).toBe(200);
    expect(targetUpdateMock).toHaveBeenCalledWith(expect.objectContaining({ is_approved: true }));
    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(1);
  });

  it('#38 팀장(60): 사원 승인 403·쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'team-lead', userData: { company_code: cc, role: 'staff', rank: '팀장' } });
    const res = await approveStaffPOST(approveReq('target-1'));
    expect(res.status).toBe(403);
    expect(targetUpdateMock).not.toHaveBeenCalled();
  });

  it('#39 부장(70): 부장(동급) 승인 403 (신설 서열 검사)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'bujang-1', userData: { company_code: cc, role: 'staff', rank: '부장' } });
    targetData.rank = '부장';
    const res = await approveStaffPOST(approveReq('target-1'));
    expect(res.status).toBe(403);
    expect(targetUpdateMock).not.toHaveBeenCalled();
  });

  it('#40 부장: 본인 승인 403', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'bujang-1', userData: { company_code: cc, role: 'staff', rank: '부장' } });
    const res = await approveStaffPOST(approveReq('bujang-1'));
    expect(res.status).toBe(403);
    expect(targetUpdateMock).not.toHaveBeenCalled();
  });

  it('#41 이사(90): 사원 revoke 200', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'isa-1', userData: { company_code: cc, role: 'staff', rank: '이사' } });
    const res = await staffUpdatePOST(updateReq({ action: 'revoke', targetUid: 'target-1', payload: {} }));
    expect(res.status).toBe(200);
    expect(targetUpdateMock).toHaveBeenCalledTimes(1);
  });

  it('#42 지점장(80): 사원 revoke 403(이사 이상)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'mgr-1', userData: { company_code: cc, role: 'staff', rank: '지점장' } });
    const res = await staffUpdatePOST(updateReq({ action: 'revoke', targetUid: 'target-1', payload: {} }));
    expect(res.status).toBe(403);
    expect(targetUpdateMock).not.toHaveBeenCalled();
  });

  it('#43 팀장(60): changeBranch 403 / 이사(90) 하급자 200', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'team-1', userData: { company_code: cc, role: 'staff', rank: '팀장' } });
    expect((await staffUpdatePOST(updateReq({ action: 'changeBranch', targetUid: 'target-1', payload: { branch: '강남' } }))).status).toBe(403);

    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'isa-1', userData: { company_code: cc, role: 'staff', rank: '이사' } });
    expect((await staffUpdatePOST(updateReq({ action: 'changeBranch', targetUid: 'target-1', payload: { branch: '강남' } }))).status).toBe(200);
  });

  it('#44 주임(20) 대상: 이사가 revoke 200', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'isa-1', userData: { company_code: cc, role: 'staff', rank: '이사' } });
    targetData.rank = '주임';
    const res = await staffUpdatePOST(updateReq({ action: 'revoke', targetUid: 'target-1', payload: {} }));
    expect(res.status).toBe(200);
    expect(targetUpdateMock).toHaveBeenCalledTimes(1);
  });
});
