import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/finance/fixed-assets/[id]/dispose/route';

vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn(),
}));

vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkWritePermission: vi.fn(),
}));

vi.mock('@/services/finance/fixedAssets/disposal', () => ({
  disposeAsset: vi.fn(),
}));

describe('[id]/dispose/route', () => {
  it('인증 실패 시 401 반환', async () => {
    const { verifyUser } = await import('@/lib/api-auth');
    (verifyUser as any).mockResolvedValueOnce({ error: '인증 필요', status: 401 });

    const req = new NextRequest('http://localhost/api/finance/fixed-assets/FA1/dispose', {
      method: 'POST',
      body: JSON.stringify({ date: '2026-05-10', proceeds: 500000 }),
    });
    const res = await POST(req, { params: { id: 'FA1' } });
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

    const req = new NextRequest('http://localhost/api/finance/fixed-assets/FA1/dispose', {
      method: 'POST',
      body: JSON.stringify({ date: '2026-05-10', proceeds: 500000 }),
    });
    const res = await POST(req, { params: { id: 'FA1' } });
    expect(res.status).toBe(403);
  });

  it('처분일자 또는 대금 미입력 시 400 반환', async () => {
    const { verifyUser } = await import('@/lib/api-auth');
    (verifyUser as any).mockResolvedValue({
      uid: 'u1',
      userData: { company_code: 'COMP_A', role: 'admin' },
    });

    const req1 = new NextRequest('http://localhost/api/finance/fixed-assets/FA1/dispose', {
      method: 'POST',
      body: JSON.stringify({ proceeds: 500000 }),
    });
    const res1 = await POST(req1, { params: { id: 'FA1' } });
    expect(res1.status).toBe(400);

    const req2 = new NextRequest('http://localhost/api/finance/fixed-assets/FA1/dispose', {
      method: 'POST',
      body: JSON.stringify({ date: '2026-05-10', proceeds: -10 }),
    });
    const res2 = await POST(req2, { params: { id: 'FA1' } });
    expect(res2.status).toBe(400);
  });

  it('정상 처분 시 200 반환', async () => {
    const { verifyUser } = await import('@/lib/api-auth');
    const { disposeAsset } = await import('@/services/finance/fixedAssets/disposal');
    (verifyUser as any).mockResolvedValueOnce({
      uid: 'u1',
      userData: { company_code: 'COMP_A', role: 'admin' },
    });
    (disposeAsset as any).mockResolvedValueOnce({
      status: 200,
      asset: { id: 'FA1', status: 'DISPOSED' },
      journal_id: 'JOURNAL_DISP_FA1',
      idempotent: false,
    });

    const req = new NextRequest('http://localhost/api/finance/fixed-assets/FA1/dispose', {
      method: 'POST',
      body: JSON.stringify({ date: '2026-05-10', proceeds: 500000, memo: '매각' }),
    });
    const res = await POST(req, { params: { id: 'FA1' } });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.asset.status).toBe('DISPOSED');
  });
});
