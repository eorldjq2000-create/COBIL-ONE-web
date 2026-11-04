import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from './contracts/route';

vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/subscription/apiModuleGate', () => ({
  checkCompanyModules: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkWritePermission: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/lib/branch/serverScope', () => ({
  readBranchSwitch: vi.fn().mockResolvedValue(false),
  scopeAdminQuery: vi.fn((q: any) => q),
}));

vi.mock('@/lib/branch/branchScope', () => ({
  branchScope: vi.fn().mockReturnValue('ALL'),
}));

vi.mock('@/utils/auditLogger', () => ({
  logAuditAction: vi.fn(),
}));

describe('Rental Contracts API route tests', () => {
  const store = new Map<string, any>();
  const mockDb = {
    collection: (col: string) => ({
      doc: (docId: string) => ({
        id: docId,
        collection: (subCol: string) => ({
          get: vi.fn().mockResolvedValue({ docs: [], size: 0 }),
          doc: (subId?: string) => ({
            id: subId || 'auto_sub',
            set: vi.fn(),
          }),
        }),
        get: vi.fn().mockResolvedValue({
          exists: store.has(`${col}/${docId}`),
          data: () => store.get(`${col}/${docId}`),
        }),
      }),
    }),
  } as any;

  beforeEach(async () => {
    store.clear();
    const { verifyUser } = await import('@/lib/api-auth');
    (verifyUser as any).mockResolvedValue({
      uid: 'user_1',
      userData: { company_code: 'CC_TEST', role: 'admin', branch_uid: 'HQ' },
    });
    const { getAdminDb } = await import('@/lib/firebase-admin');
    (getAdminDb as any).mockReturnValue(mockDb);
  });

  it('rejects POST with 400 when start_date > end_date', async () => {
    const req = new NextRequest('http://localhost/api/rental/contracts', {
      method: 'POST',
      body: JSON.stringify({
        kind: 'RENTAL',
        asset_id: 'AST-1',
        asset_name: '정수기',
        client_id: 'CLI-1',
        client_name: '한빛상사',
        start_date: '2026-12-31',
        end_date: '2026-01-01',
        monthly_fee: 150000,
        deposit: 500000,
        billing_day: 25,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('시작일은 종료일보다 이전이어야 합니다.');
  });

  it('rejects POST with 400 when required fields are missing', async () => {
    const req = new NextRequest('http://localhost/api/rental/contracts', {
      method: 'POST',
      body: JSON.stringify({
        monthly_fee: 150000,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('rejects unauthorized requests with 401', async () => {
    const { verifyUser } = await import('@/lib/api-auth');
    (verifyUser as any).mockResolvedValueOnce({
      error: '인증이 필요합니다.',
      status: 401,
    });

    const req = new NextRequest('http://localhost/api/rental/contracts');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });
});
