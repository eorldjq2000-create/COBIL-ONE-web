import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/finance/fixed-assets/depreciation/run/route';

vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn(),
}));

vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkWritePermission: vi.fn(),
}));

vi.mock('@/services/finance/fixedAssets/depreciationRun', () => ({
  runMonthlyDepreciation: vi.fn(),
}));

describe('depreciation/run/route', () => {
  it('인증 실패 시 401 반환', async () => {
    const { verifyUser } = await import('@/lib/api-auth');
    (verifyUser as any).mockResolvedValueOnce({ error: '인증 필요', status: 401 });

    const req = new NextRequest('http://localhost/api/finance/fixed-assets/depreciation/run', {
      method: 'POST',
      body: JSON.stringify({ month: '2026-01' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('권한 없는 사용자 403 반환', async () => {
    const { verifyUser } = await import('@/lib/api-auth');
    const { checkWritePermission } = await import('@/utils/permissions/serverPermissions');
    (verifyUser as any).mockResolvedValueOnce({
      uid: 'u1',
      userData: { company_code: 'COMP_A', role: 'member' },
    });
    (checkWritePermission as any).mockResolvedValueOnce(false);

    const req = new NextRequest('http://localhost/api/finance/fixed-assets/depreciation/run', {
      method: 'POST',
      body: JSON.stringify({ month: '2026-01' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it('월 미입력 시 400 반환', async () => {
    const { verifyUser } = await import('@/lib/api-auth');
    (verifyUser as any).mockResolvedValueOnce({
      uid: 'u1',
      userData: { company_code: 'COMP_A', role: 'admin' },
    });

    const req = new NextRequest('http://localhost/api/finance/fixed-assets/depreciation/run', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('정상 실행 시 200 반환', async () => {
    const { verifyUser } = await import('@/lib/api-auth');
    const { runMonthlyDepreciation } = await import('@/services/finance/fixedAssets/depreciationRun');
    (verifyUser as any).mockResolvedValueOnce({
      uid: 'u1',
      userData: { company_code: 'COMP_A', role: 'admin' },
    });
    (runMonthlyDepreciation as any).mockResolvedValueOnce({
      processed: 1,
      skipped: [],
      remaining: 0,
      journals: ['JOURNAL_DEP_1_2026-01'],
    });

    const req = new NextRequest('http://localhost/api/finance/fixed-assets/depreciation/run', {
      method: 'POST',
      body: JSON.stringify({ month: '2026-01' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.processed).toBe(1);
  });
});
