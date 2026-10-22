import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { POST } from './route';
import { LotGuardError } from '@/lib/inventory/lots/lotGuard';

vi.mock('../../_work', () => ({
  authorizeLotWork: vi.fn(),
  readJsonBody: vi.fn(),
  lotWorkError: vi.fn((err: any) => {
    const isLotGuard = err?.name === 'LotGuardError';
    const status = isLotGuard ? err.status || 409 : 500;
    const body: Record<string, any> = { error: isLotGuard ? err.code : '서버 오류' };
    if (isLotGuard) body.code = err.code;
    return NextResponse.json(body, { status });
  }),
}));

vi.mock('@/services/inventory/lotReleaseOut', () => ({
  releaseOut: vi.fn(),
}));

import { authorizeLotWork, readJsonBody } from '../../_work';
import { releaseOut } from '@/services/inventory/lotReleaseOut';

describe('POST /api/inventory/lots/[lotId]/release-out route', () => {
  const context = { params: Promise.resolve({ lotId: 'LOT_VALID_123' }) };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('401 Unauthorized', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce(
      NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
    );
    const req = new NextRequest('http://localhost/api/inventory/lots/LOT_1/release-out', { method: 'POST' });
    const res = await POST(req, context);
    expect(res.status).toBe(401);
  });

  it('403 Forbidden (권한 없는 직원·viewer)', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce(
      NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 })
    );
    const req = new NextRequest('http://localhost/api/inventory/lots/LOT_1/release-out', { method: 'POST' });
    const res = await POST(req, context);
    expect(res.status).toBe(403);
  });

  it('모르는 본문 키(lotPurpose, approval) 400 거부 (.strict())', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce({
      db: {},
      cc: 'CC',
      actor: { uid: 'u1', role: 'admin', company_code: 'CC' } as any,
    });
    vi.mocked(readJsonBody).mockResolvedValueOnce({
      qty: 2,
      purpose: 'DISPOSAL',
      reason: '폐기 사유',
      idem_key: 'idem_1234567890123456',
      lotPurpose: 'DISPOSAL',
      approval: { request_id: 'fake' },
    });

    const req = new NextRequest('http://localhost/api/inventory/lots/LOT_1/release-out', { method: 'POST' });
    const res = await POST(req, context);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('INVALID_REQUEST');
  });

  it('정상 200 모양 확인', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce({
      db: {},
      cc: 'CC',
      actor: { uid: 'u1', role: 'admin', company_code: 'CC' } as any,
    });
    vi.mocked(readJsonBody).mockResolvedValueOnce({
      qty: 4,
      purpose: 'DISPOSAL',
      reason: '파손 폐기',
      idem_key: 'idem_1234567890123456',
    });
    vi.mocked(releaseOut).mockResolvedValueOnce({
      lot_remaining_qty: 6,
      item_quantity: 46,
    });

    const req = new NextRequest('http://localhost/api/inventory/lots/LOT_1/release-out', { method: 'POST' });
    const res = await POST(req, context);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.lot_remaining_qty).toBe(6);
    expect(json.item_quantity).toBe(46);
  });

  it('식품 409 코드가 그대로 반환', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce({
      db: {},
      cc: 'CC',
      actor: { uid: 'u1', role: 'admin', company_code: 'CC' } as any,
    });
    vi.mocked(readJsonBody).mockResolvedValueOnce({
      qty: 2,
      purpose: 'DISPOSAL',
      reason: '식품 폐기 시도',
      idem_key: 'idem_1234567890123456',
    });
    vi.mocked(releaseOut).mockRejectedValueOnce(
      new LotGuardError('LOT_FOOD_APPROVAL_REQUIRED', 409)
    );

    const req = new NextRequest('http://localhost/api/inventory/lots/LOT_1/release-out', { method: 'POST' });
    const res = await POST(req, context);
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('LOT_FOOD_APPROVAL_REQUIRED');
  });
});
