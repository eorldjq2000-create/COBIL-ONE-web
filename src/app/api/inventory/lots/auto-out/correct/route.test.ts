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

vi.mock('@/services/inventory/lotAutoOut', () => ({
  correctAutoOut: vi.fn(),
}));

import { authorizeLotWork, readJsonBody } from '../../_work';
import { correctAutoOut } from '@/services/inventory/lotAutoOut';

describe('POST /api/inventory/lots/auto-out/correct route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. 401 Unauthorized', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce(
      NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
    );
    const req = new NextRequest('http://localhost/api/inventory/lots/auto-out/correct', { method: 'POST' });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('2. 403 Forbidden', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce(
      NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 })
    );
    const req = new NextRequest('http://localhost/api/inventory/lots/auto-out/correct', { method: 'POST' });
    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it('3. 모르는 본문 키 포함 시 400 INVALID_REQUEST (.strict())', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce({
      db: {}, cc: 'CC', actor: { uid: 'u1', role: 'admin', company_code: 'CC' } as any,
    });
    vi.mocked(readJsonBody).mockResolvedValueOnce({
      from_lot: 'L1',
      to_lot: 'L2',
      qty: 3,
      resolves_id: 'MV-123',
      reason: '정정 사유',
      idem_key: 'key-1234567890123456',
      unknown_field: 123,
    });
    const req = new NextRequest('http://localhost/api/inventory/lots/auto-out/correct', { method: 'POST' });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('4. 정상 200 반환: { success: true, ...result }', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce({
      db: {}, cc: 'CC', actor: { uid: 'u1', role: 'admin', company_code: 'CC' } as any,
    });
    vi.mocked(readJsonBody).mockResolvedValueOnce({
      from_lot: 'L1',
      to_lot: 'L2',
      qty: 3,
      resolves_id: 'MV-123',
      reason: '정정 사유',
      idem_key: 'key-1234567890123456',
    });
    vi.mocked(correctAutoOut).mockResolvedValueOnce({
      from_remaining: 13,
      to_remaining: 2,
      open_qty: 2,
    });
    const req = new NextRequest('http://localhost/api/inventory/lots/auto-out/correct', { method: 'POST' });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.from_remaining).toBe(13);
  });

  it('5. LotGuardError 발생 시 status 및 code 유지', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce({
      db: {}, cc: 'CC', actor: { uid: 'u1', role: 'admin', company_code: 'CC' } as any,
    });
    vi.mocked(readJsonBody).mockResolvedValueOnce({
      from_lot: 'L1',
      to_lot: 'L2',
      qty: 3,
      resolves_id: 'MV-123',
      reason: '정정 사유',
      idem_key: 'key-1234567890123456',
    });
    vi.mocked(correctAutoOut).mockRejectedValueOnce(new LotGuardError('AUTO_OUT_FIX_OVER', 409));

    const req = new NextRequest('http://localhost/api/inventory/lots/auto-out/correct', { method: 'POST' });
    const res = await POST(req);
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('AUTO_OUT_FIX_OVER');
  });
});
