import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  logWORMEvent: vi.fn(),
  checkViewPermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));
vi.mock('@/utils/permissions/serverPermissions', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return { ...actual, checkViewPermission: mocks.checkViewPermission };
});
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

describe('/api/hr/leave/adjust', () => {
  const company_code = 'COMP-A';
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const postReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/hr/leave/adjust', {
      method: 'POST',
      body: JSON.stringify(body),
    });

  const validPayload = {
    uid: 'target-1',
    bucket: 'ANNUAL',
    hours: 8,
    effective_date: '2026-10-01',
    reason: '보상휴가 부여',
  };

  const setupDb = (targetData: any = { company_code, branch: '본사' }) => {
    const addMock = vi.fn().mockResolvedValue({ id: 'adj-doc-1' });
    const mockDb = {
      collection: vi.fn((col: string) => {
        if (col === 'Users') {
          return {
            doc: vi.fn(() => ({
              get: vi.fn().mockResolvedValue({ exists: Boolean(targetData), data: () => targetData }),
            })),
          };
        }
        return {
          doc: vi.fn(() => ({
            collection: vi.fn(() => ({ add: addMock })),
          })),
        };
      }),
    };
    mocks.getAdminDb.mockReturnValue(mockDb);
    return { mockDb, addMock };
  };

  it('1. 권한표만 canViewHR true (판정 목 true, 개인 없음) -> 403 차단 및 DB 쓰기 0회 (정책 변경: 변경 API)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'caller-1',
      userData: { company_code, role: 'staff', rank: '대리', branch: '본사', rankPermissionMatrix: { 대리: { canViewHR: true } } },
    });
    mocks.checkViewPermission.mockResolvedValueOnce(true);
    const { addMock } = setupDb({ company_code, branch: '본사' });

    const res = await POST(postReq(validPayload));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('HR 관리 권한이 없습니다.');
    expect(addMock).toHaveBeenCalledTimes(0);
    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(0);
  });

  it('1-1. 개인 canViewHR+canWriteHR: 권한 검사는 통과하지만 PG 이관으로 410, DB 쓰기·WORM 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'caller-hr',
      userData: { company_code, role: 'staff', rank: '대리', branch: '본사', custom_permissions: { canViewHR: true, canWriteHR: true } },
    });
    const { addMock } = setupDb({ company_code, branch: '본사' });

    const res = await POST(postReq(validPayload));
    expect(res.status).toBe(410);
    const body = await res.json();
    expect(body.code).toBe('LEAVE_MOVED_TO_PG');
    expect(body.moved_to).toBe('/api/v2/hr/leave-adjustments');
    expect(addMock).toHaveBeenCalledTimes(0);
    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(0);
  });

  it('2. false / 개인 없음 -> 403 차단 및 DB 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'caller-2',
      userData: { company_code, role: 'staff', rank: '사원', branch: '본사' },
    });
    mocks.checkViewPermission.mockResolvedValueOnce(false);
    const { addMock } = setupDb({ company_code, branch: '본사' });

    const res = await POST(postReq(validPayload));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('HR 관리 권한이 없습니다.');
    expect(addMock).toHaveBeenCalledTimes(0);
  });

  it('3. permission_level 80/90만 설정된 레거시 사용자 -> 403 차단 및 DB 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'caller-3',
      userData: { company_code, role: 'staff', rank: '부장', permission_level: 90, branch: '본사' },
    });
    mocks.checkViewPermission.mockResolvedValueOnce(false);
    const { addMock } = setupDb({ company_code, branch: '본사' });

    const res = await POST(postReq(validPayload));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('HR 관리 권한이 없습니다.');
    expect(addMock).toHaveBeenCalledTimes(0);
  });

  it('4. 본인 대상 조정 시도 (master 제외) -> 403 차단 및 DB 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'caller-1',
      userData: { company_code, role: 'staff', rank: '부장', custom_permissions: { canViewHR: true, canWriteHR: true }, branch: '본사' },
    });
    mocks.checkViewPermission.mockResolvedValueOnce(true);
    const { addMock } = setupDb({ company_code, branch: '본사' });

    const res = await POST(postReq({ ...validPayload, uid: 'caller-1' }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('본인에 대한 연차 조정은 등록할 수 없습니다.');
    expect(addMock).toHaveBeenCalledTimes(0);
  });
});
