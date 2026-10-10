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

vi.mock('@/services/inventory/lotAdjust', () => ({
  adjustLot: vi.fn(),
}));

import { authorizeLotWork, readJsonBody } from '../../_work';
import { adjustLot } from '@/services/inventory/lotAdjust';

describe('POST /api/inventory/lots/[lotId]/adjust route', () => {
  const context = { params: Promise.resolve({ lotId: 'LOT_VALID_123' }) };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. 유효하지 않은 lotId 형식 거부 400', async () => {
    const req = new NextRequest('http://localhost/api/inventory/lots/bad%20id/adjust', { method: 'POST' });
    const res = await POST(req, { params: Promise.resolve({ lotId: 'bad id with space!' }) });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe('INVALID_LOT_ID');
  });

  it('2. 403 Forbidden (권한 부족)', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce(
      NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 })
    );
    const req = new NextRequest('http://localhost/api/inventory/lots/LOT_1/adjust', { method: 'POST' });
    const res = await POST(req, context);
    expect(res.status).toBe(403);
  });

  it('3. 본문 오류 400 (.strict() 모르는 키 actor 포함)', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce({
      db: {},
      cc: 'CC',
      actor: { uid: 'm1', role: 'master', company_code: 'CC' } as any,
    });
    vi.mocked(readJsonBody).mockResolvedValueOnce({
      new_lot_remaining_qty: 10,
      reason: '조정 사유',
      idem_key: 'idem_1234567890123456',
      actor: 'malicious_actor',
    });

    const req = new NextRequest('http://localhost/api/inventory/lots/LOT_1/adjust', { method: 'POST' });
    const res = await POST(req, context);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('INVALID_REQUEST');
  });

  it('4. 정상 200 모양', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce({
      db: {},
      cc: 'CC',
      actor: { uid: 'm1', role: 'master', company_code: 'CC' } as any,
    });
    vi.mocked(readJsonBody).mockResolvedValueOnce({
      new_lot_remaining_qty: 15,
      reason: '정기실사',
      idem_key: 'idem_1234567890123456',
    });
    vi.mocked(adjustLot).mockResolvedValueOnce({
      lot_remaining_qty: 15,
      unassigned: 35,
    });

    const req = new NextRequest('http://localhost/api/inventory/lots/LOT_1/adjust', { method: 'POST' });
    const res = await POST(req, context);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.lot_remaining_qty).toBe(15);
  });

  it('5. LotGuardError 코드 및 상태 통과', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce({
      db: {},
      cc: 'CC',
      actor: { uid: 'm1', role: 'master', company_code: 'CC' } as any,
    });
    vi.mocked(readJsonBody).mockResolvedValueOnce({
      new_lot_remaining_qty: 15,
      reason: '정기실사',
      idem_key: 'idem_1234567890123456',
    });
    vi.mocked(adjustLot).mockRejectedValueOnce(new LotGuardError('LOT_EXPIRED_FOOD', 409));

    const req = new NextRequest('http://localhost/api/inventory/lots/LOT_1/adjust', { method: 'POST' });
    const res = await POST(req, context);
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('LOT_EXPIRED_FOOD');
    expect(json.stack).toBeUndefined();
  });
});
