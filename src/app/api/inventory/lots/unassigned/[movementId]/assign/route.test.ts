import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { POST } from './route';
import { LotGuardError } from '@/lib/inventory/lots/lotGuard';

vi.mock('../../../_work', () => ({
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

vi.mock('@/services/inventory/lotUnassignedAssign', () => ({
  assignUnassigned: vi.fn(),
}));

import { authorizeLotWork, readJsonBody } from '../../../_work';
import { assignUnassigned } from '@/services/inventory/lotUnassignedAssign';

describe('POST /api/inventory/lots/unassigned/[movementId]/assign route', () => {
  const validContext = { params: Promise.resolve({ movementId: 'MV-123' }) };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. 401 Unauthorized', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce(
      NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
    );
    const req = new NextRequest('http://localhost/api/inventory/lots/unassigned/MV-123/assign', { method: 'POST' });
    const res = await POST(req, validContext);
    expect(res.status).toBe(401);
  });

  it('2. 403 Forbidden', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce(
      NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 })
    );
    const req = new NextRequest('http://localhost/api/inventory/lots/unassigned/MV-123/assign', { method: 'POST' });
    const res = await POST(req, validContext);
    expect(res.status).toBe(403);
  });

  it('3. 잘못된 movementId 400 INVALID_MOVEMENT_ID', async () => {
    const badContext = { params: Promise.resolve({ movementId: 'bad id with spaces' }) };
    const req = new NextRequest('http://localhost/api/inventory/lots/unassigned/bad/assign', { method: 'POST' });
    const res = await POST(req, badContext);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe('INVALID_MOVEMENT_ID');
  });

  it('4. 모르는 본문 키 포함 시 400 INVALID_REQUEST (.strict())', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce({
      db: {}, cc: 'CC', actor: { uid: 'u1', role: 'admin', company_code: 'CC' } as any,
    });
    vi.mocked(readJsonBody).mockResolvedValueOnce({
      picks: [{ lot_id: 'L1', qty: 5 }],
      idem_key: 'key-1234567890123456',
      unknown_field: 'evil',
    });
    const req = new NextRequest('http://localhost/api/inventory/lots/unassigned/MV-123/assign', { method: 'POST' });
    const res = await POST(req, validContext);
    expect(res.status).toBe(400);
  });

  it('5. 정상 200 반환: { success: true, ...result }', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce({
      db: {}, cc: 'CC', actor: { uid: 'u1', role: 'admin', company_code: 'CC' } as any,
    });
    vi.mocked(readJsonBody).mockResolvedValueOnce({
      picks: [{ lot_id: 'L1', qty: 5 }],
      idem_key: 'key-1234567890123456',
    });
    vi.mocked(assignUnassigned).mockResolvedValueOnce({
      open_qty: 0,
      assigned: 5,
    });
    const req = new NextRequest('http://localhost/api/inventory/lots/unassigned/MV-123/assign', { method: 'POST' });
    const res = await POST(req, validContext);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.assigned).toBe(5);
  });

  it('6. LotGuardError 발생 시 status 및 code 유지', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce({
      db: {}, cc: 'CC', actor: { uid: 'u1', role: 'admin', company_code: 'CC' } as any,
    });
    vi.mocked(readJsonBody).mockResolvedValueOnce({
      picks: [{ lot_id: 'L1', qty: 5 }],
      idem_key: 'key-1234567890123456',
    });
    vi.mocked(assignUnassigned).mockRejectedValueOnce(new LotGuardError('LOT_FOOD_NO_RETRO', 409));

    const req = new NextRequest('http://localhost/api/inventory/lots/unassigned/MV-123/assign', { method: 'POST' });
    const res = await POST(req, validContext);
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('LOT_FOOD_NO_RETRO');
  });
});
