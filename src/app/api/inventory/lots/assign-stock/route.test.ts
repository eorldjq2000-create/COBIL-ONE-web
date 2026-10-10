import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { POST } from './route';
import { LotGuardError } from '@/lib/inventory/lots/lotGuard';

vi.mock('../_work', () => ({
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

vi.mock('@/services/inventory/lotAssign', () => ({
  assignStock: vi.fn(),
}));

import { authorizeLotWork, readJsonBody } from '../_work';
import { assignStock } from '@/services/inventory/lotAssign';

describe('POST /api/inventory/lots/assign-stock route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. 401 Unauthorized', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce(
      NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
    );
    const req = new NextRequest('http://localhost/api/inventory/lots/assign-stock', { method: 'POST' });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('2. 403 Forbidden', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce(
      NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 })
    );
    const req = new NextRequest('http://localhost/api/inventory/lots/assign-stock', { method: 'POST' });
    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it('3. 본문 오류 400 (.strict() 모르는 키 company_code 포함)', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce({
      db: {},
      cc: 'CC',
      actor: { uid: 'u1', role: 'admin', company_code: 'CC' } as any,
    });
    vi.mocked(readJsonBody).mockResolvedValueOnce({
      warehouse_id: 'W1',
      item_id: 'I1',
      lots: [{ qty: 10 }],
      idem_key: 'idem_1234567890123456',
      company_code: 'ATTACKER', // unauthorized extra key
    });

    const req = new NextRequest('http://localhost/api/inventory/lots/assign-stock', { method: 'POST' });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('INVALID_REQUEST');
  });

  it('4. 정상 200 및 결과 전달', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce({
      db: {},
      cc: 'CC',
      actor: { uid: 'u1', role: 'admin', company_code: 'CC' } as any,
    });
    vi.mocked(readJsonBody).mockResolvedValueOnce({
      warehouse_id: 'W1',
      item_id: 'I1',
      lots: [{ qty: 10 }],
      idem_key: 'idem_1234567890123456',
    });
    vi.mocked(assignStock).mockResolvedValueOnce({
      lots_created: [{ lot_id: 'LOT_1', lot_number: 'L1' }],
      lot_assigned_qty: 10,
      unassigned: 90,
    });

    const req = new NextRequest('http://localhost/api/inventory/lots/assign-stock', { method: 'POST' });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.lot_assigned_qty).toBe(10);
  });

  it('5. LotGuardError 코드 및 상태 그대로 통과', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce({
      db: {},
      cc: 'CC',
      actor: { uid: 'u1', role: 'admin', company_code: 'CC' } as any,
    });
    vi.mocked(readJsonBody).mockResolvedValueOnce({
      warehouse_id: 'W1',
      item_id: 'I1',
      lots: [{ qty: 10 }],
      idem_key: 'idem_1234567890123456',
    });
    vi.mocked(assignStock).mockRejectedValueOnce(new LotGuardError('LOT_ASSIGN_REQUIRED', 409));

    const req = new NextRequest('http://localhost/api/inventory/lots/assign-stock', { method: 'POST' });
    const res = await POST(req);
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('LOT_ASSIGN_REQUIRED');
    expect(json.stack).toBeUndefined();
  });
});
