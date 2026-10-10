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

vi.mock('@/services/inventory/lotMigrate', () => ({
  migrateLot: vi.fn(),
}));

import { authorizeLotWork, readJsonBody } from '../../_work';
import { migrateLot } from '@/services/inventory/lotMigrate';

describe('POST /api/inventory/lots/[lotId]/migrate route', () => {
  const context = { params: Promise.resolve({ lotId: 'OLD_LOT_123' }) };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. 유효하지 않은 lotId 형식 거부 400', async () => {
    const req = new NextRequest('http://localhost/api/inventory/lots/bad$id/migrate', { method: 'POST' });
    const res = await POST(req, { params: Promise.resolve({ lotId: 'bad$id' }) });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe('INVALID_LOT_ID');
  });

  it('2. 401 Unauthorized', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce(
      NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
    );
    const req = new NextRequest('http://localhost/api/inventory/lots/OLD_LOT_123/migrate', { method: 'POST' });
    const res = await POST(req, context);
    expect(res.status).toBe(401);
  });

  it('3. 본문 오류 400 (.strict() 모르는 키 cc 포함)', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce({
      db: {},
      cc: 'CC',
      actor: { uid: 'u1', role: 'admin', company_code: 'CC' } as any,
    });
    vi.mocked(readJsonBody).mockResolvedValueOnce({
      lot_remaining_qty: 10,
      reason: '이관 사유',
      idem_key: 'idem_1234567890123456',
      cc: 'HACK',
    });

    const req = new NextRequest('http://localhost/api/inventory/lots/OLD_LOT_123/migrate', { method: 'POST' });
    const res = await POST(req, context);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('INVALID_REQUEST');
  });

  it('4. 정상 200 모양', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce({
      db: {},
      cc: 'CC',
      actor: { uid: 'u1', role: 'admin', company_code: 'CC' } as any,
    });
    vi.mocked(readJsonBody).mockResolvedValueOnce({
      lot_remaining_qty: 10,
      expiration_date: '2026-12-31',
      reason: '옛 LOT 이관',
      idem_key: 'idem_1234567890123456',
    });
    vi.mocked(migrateLot).mockResolvedValueOnce({
      lot_id: 'OLD_LOT_123',
      legacy_open: 0,
    });

    const req = new NextRequest('http://localhost/api/inventory/lots/OLD_LOT_123/migrate', { method: 'POST' });
    const res = await POST(req, context);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.lot_id).toBe('OLD_LOT_123');
    expect(json.legacy_open).toBe(0);
  });

  it('5. LotGuardError 코드 및 상태 통과', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce({
      db: {},
      cc: 'CC',
      actor: { uid: 'u1', role: 'admin', company_code: 'CC' } as any,
    });
    vi.mocked(readJsonBody).mockResolvedValueOnce({
      lot_remaining_qty: 10,
      reason: '옛 LOT 이관',
      idem_key: 'idem_1234567890123456',
    });
    vi.mocked(migrateLot).mockRejectedValueOnce(new LotGuardError('LOT_ALREADY_V2', 409));

    const req = new NextRequest('http://localhost/api/inventory/lots/OLD_LOT_123/migrate', { method: 'POST' });
    const res = await POST(req, context);
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('LOT_ALREADY_V2');
    expect(json.stack).toBeUndefined();
  });
});
