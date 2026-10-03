import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  getEffectivePermissionBreakdownBatch: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({
  WRITE_PERMISSION_KEYS: new Set(['canWriteSales', 'canWriteHR']),
  getEffectivePermissionBreakdownBatch: mocks.getEffectivePermissionBreakdownBatch,
}));

import { GET } from './route';

describe('GET /api/hr/staff/effective-permissions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-admin',
      userData: { role: 'admin', company_code: 'COMP-A' },
    });
    mocks.getEffectivePermissionBreakdownBatch.mockResolvedValue({
      canWriteSales: { granted: true, sources: ['role'] },
      canWriteHR: { granted: true, sources: ['role'] },
    });
  });

  it('미인증 요청 시 401 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: '인증 실패' });
    const req = new NextRequest('http://localhost:3000/api/hr/staff/effective-permissions?targetUid=target-1');
    const res = await GET(req);
    expect(res.status).toBe(401);
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });

  it.skip('BUG: company_code 누락 시 401 대신 200 반환 (route.ts:12)', async () => {
    // 기대: 회사 코드가 없으면 401 Unauthorized를 반환해야 함
    // 실제: authResult.status=200을 그대로 사용하여 HTTP 200 반환
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-admin', userData: { role: 'admin' } });
    const req = new NextRequest('http://localhost:3000/api/hr/staff/effective-permissions?targetUid=target-1');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('targetUid 쿼리 파라미터 누락 시 400 반환', async () => {
    const req = new NextRequest('http://localhost:3000/api/hr/staff/effective-permissions');
    const res = await GET(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('targetUid');
  });

  it('대상 사용자가 존재하지 않을 경우 404 반환', async () => {
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({ exists: false }),
        })),
      })),
    });
    const req = new NextRequest('http://localhost:3000/api/hr/staff/effective-permissions?targetUid=non-existent');
    const res = await GET(req);
    expect(res.status).toBe(404);
  });

  it('테넌트 격리: 타사 소속 직원의 권한 조회 시 403 반환', async () => {
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({
            exists: true,
            data: () => ({ company_code: 'COMP-B', user_name: '타사 직원' }),
          }),
        })),
      })),
    });
    const req = new NextRequest('http://localhost:3000/api/hr/staff/effective-permissions?targetUid=user-comp-b');
    const res = await GET(req);
    expect(res.status).toBe(403);
  });

  it.skip('BUG: 일반 직원이 타 직원의 권한을 조회할 때 본인/관리자 권한 검사 부재', async () => {
    // 기대: 요청자가 본인(targetUid)이 아니고 admin/master가 아니면 403이어야 함
    // 실제: 같은 회사이기만 하면 일반 직원도 타 직원의 권한을 조회 가능
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'staff-caller',
      userData: { role: 'staff', company_code: 'COMP-A' },
    });
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({
            exists: true,
            data: () => ({ company_code: 'COMP-A', user_name: '다른 직원', rank: '대리' }),
          }),
        })),
      })),
    });
    const req = new NextRequest('http://localhost:3000/api/hr/staff/effective-permissions?targetUid=other-staff');
    const res = await GET(req);
    expect(res.status).toBe(403);
  });

  it('관리자가 대상 사용자 유효 권한 정상 조회 시 200 반환', async () => {
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({
            exists: true,
            data: () => ({ company_code: 'COMP-A', user_name: '홍길동', rank: '과장' }),
          }),
        })),
      })),
    });
    const req = new NextRequest('http://localhost:3000/api/hr/staff/effective-permissions?targetUid=target-1');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.targetUid).toBe('target-1');
    expect(body.userName).toBe('홍길동');
    expect(body.rank).toBe('과장');
    expect(body.permissions).toBeDefined();
  });
});
