import { describe, it, expect, vi } from 'vitest';
import { POST as rollbackRoute } from './route';
import { NextRequest } from 'next/server';

vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn(async (req: NextRequest) => {
    const isUnauthorized = req.headers.get('x-test-unauthorized') === 'true';
    if (isUnauthorized) {
      return {
        userData: {
          company_code: 'COMP-TEST',
          uid: 'user-normal',
          user_name: '일반직원',
          role: 'staff',
          permission_level: 10,
        },
      };
    }
    return {
      userData: {
        company_code: 'COMP-TEST',
        uid: 'user-admin',
        user_name: '대표관리자',
        role: 'master',
        permission_level: 99,
      },
    };
  }),
}));

vi.mock('@/lib/audit/wormRollbackEngine', () => ({
  executeWormRollback: vi.fn(async ({ company_code, docPath, reason }) => ({
    success: true,
    docPath,
    restoredData: { status: 'PREVIOUS_STATE', amount: 50000 },
    rollbackEventId: 'WORM-RB-TEST01',
    message: `성공적으로 복원되었습니다: ${reason}`,
  })),
}));

describe('Epic 4: WORM Rollback API Route', () => {
  it('1. 일반 권한(staff, level 10) 사용자는 WORM 롤백 요청 시 403 차단되어야 한다', async () => {
    const req = new NextRequest('http://localhost/api/audit/worm/rollback', {
      method: 'POST',
      headers: { 'x-test-unauthorized': 'true' },
      body: JSON.stringify({
        docPath: 'Companies/COMP-TEST/SalesOpportunities/OPP-001',
        reason: '실수로 잘못 수정한 데이터 복구',
      }),
    });

    const res = await rollbackRoute(req);
    expect(res.status).toBe(403);
  });

  it('2. 마스터 권한 사용자는 WORM 롤백을 정상 호출하여 직전 상태로 복원할 수 있어야 한다', async () => {
    const req = new NextRequest('http://localhost/api/audit/worm/rollback', {
      method: 'POST',
      body: JSON.stringify({
        docPath: 'Companies/COMP-TEST/SalesOpportunities/OPP-001',
        reason: '실수로 잘못 수정한 데이터 복구',
      }),
    });

    const res = await rollbackRoute(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.rollbackEventId).toBe('WORM-RB-TEST01');
    expect(data.restoredData.status).toBe('PREVIOUS_STATE');
  });

  it('3. 타사 경로(COMP-OTHER) 문서 롤백 시도시 403 차단되어야 한다', async () => {
    const req = new NextRequest('http://localhost/api/audit/worm/rollback', {
      method: 'POST',
      body: JSON.stringify({
        docPath: 'Companies/COMP-OTHER/SalesOpportunities/OPP-999',
        reason: '타사 데이터 조작 시도',
      }),
    });

    const res = await rollbackRoute(req);
    expect(res.status).toBe(403);
  });

  it('4. canRollbackWORM: true 권한을 가진 직원은 롤백 허용 (200)', async () => {
    const { verifyUser } = await import('@/lib/api-auth');
    (verifyUser as any).mockResolvedValueOnce({
      userData: { company_code: 'COMP-TEST', uid: 'user-worm', role: 'staff', custom_permissions: { canRollbackWORM: true } },
    });
    const req = new NextRequest('http://localhost/api/audit/worm/rollback', {
      method: 'POST',
      body: JSON.stringify({ docPath: 'Companies/COMP-TEST/SalesOpportunities/OPP-001', reason: '권한 복구' }),
    });
    const res = await rollbackRoute(req);
    expect(res.status).toBe(200);
  });

  it('5. 레거시 permission_level 90만 보유한 직원은 403 차단', async () => {
    const { verifyUser } = await import('@/lib/api-auth');
    (verifyUser as any).mockResolvedValueOnce({
      userData: { company_code: 'COMP-TEST', uid: 'user-leg', role: 'staff', permission_level: 90 },
    });
    const req = new NextRequest('http://localhost/api/audit/worm/rollback', {
      method: 'POST',
      body: JSON.stringify({ docPath: 'Companies/COMP-TEST/SalesOpportunities/OPP-001', reason: '레거시 시도' }),
    });
    const res = await rollbackRoute(req);
    expect(res.status).toBe(403);
  });
});
