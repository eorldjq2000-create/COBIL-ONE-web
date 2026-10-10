import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { GET } from './route';
import { LotGuardError } from '@/lib/inventory/lots/lotGuard';

vi.mock('@/lib/inventory/lots/lotReadAuth', () => ({
  authorizeLotRead: vi.fn(),
}));

vi.mock('@/services/inventory/lotUnassignedList', () => ({
  listUnassigned: vi.fn(),
}));

vi.mock('../_work', () => ({
  lotWorkError: vi.fn((err: any) => {
    const isLotGuard = err?.name === 'LotGuardError';
    const status = isLotGuard ? err.status || 409 : 500;
    const body: Record<string, any> = { error: isLotGuard ? err.code : '서버 오류' };
    if (isLotGuard) body.code = err.code;
    return NextResponse.json(body, { status });
  }),
}));

import { authorizeLotRead } from '@/lib/inventory/lots/lotReadAuth';
import { listUnassigned } from '@/services/inventory/lotUnassignedList';

describe('GET /api/inventory/lots/unassigned route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. 401 Unauthorized', async () => {
    vi.mocked(authorizeLotRead).mockResolvedValueOnce({
      res: NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 }),
    });
    const req = new NextRequest('http://localhost/api/inventory/lots/unassigned');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('2. 403 Forbidden', async () => {
    vi.mocked(authorizeLotRead).mockResolvedValueOnce({
      res: NextResponse.json({ error: 'PERMISSION_DENIED' }, { status: 403 }),
    });
    const req = new NextRequest('http://localhost/api/inventory/lots/unassigned');
    const res = await GET(req);
    expect(res.status).toBe(403);
  });

  it('3. 잘못된 쿼리 파라미터 400 에러 (status, month)', async () => {
    vi.mocked(authorizeLotRead).mockResolvedValue({
      ctx: { db: {}, cc: 'CC', uid: 'u1', userData: {}, scope: 'ALL', canViewSales: true, nowMs: 100 },
    });

    const badStatusReq = new NextRequest('http://localhost/api/inventory/lots/unassigned?status=unknown');
    const res1 = await GET(badStatusReq);
    expect(res1.status).toBe(400);

    const badMonthReq = new NextRequest('http://localhost/api/inventory/lots/unassigned?month=2026-99');
    const res2 = await GET(badMonthReq);
    expect(res2.status).toBe(400);
  });

  it('4. 정상 200 반환: { success: true, rows: [...], truncated: false }', async () => {
    vi.mocked(authorizeLotRead).mockResolvedValueOnce({
      ctx: { db: {}, cc: 'CC', uid: 'u1', userData: {}, scope: 'ALL', canViewSales: true, nowMs: 100 },
    });
    vi.mocked(listUnassigned).mockResolvedValueOnce({
      rows: [{ movement_id: 'M1', open_qty: 5 } as any],
      truncated: false,
    });

    const req = new NextRequest('http://localhost/api/inventory/lots/unassigned?status=open&month=2026-10');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.rows).toHaveLength(1);
    expect(json.truncated).toBe(false);
  });

  it('5. LotGuardError 발생 시 status 및 code 유지', async () => {
    vi.mocked(authorizeLotRead).mockResolvedValueOnce({
      ctx: { db: {}, cc: 'CC', uid: 'u1', userData: {}, scope: 'ALL', canViewSales: true, nowMs: 100 },
    });
    vi.mocked(listUnassigned).mockRejectedValueOnce(new LotGuardError('INVALID_STATUS', 400));

    const req = new NextRequest('http://localhost/api/inventory/lots/unassigned');
    const res = await GET(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe('INVALID_STATUS');
  });
});
