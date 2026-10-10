import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { POST } from './route';
import { LotGuardError } from '@/lib/inventory/lots/lotGuard';

vi.mock('../../../_work', () => ({
  authorizeLotWork: vi.fn(),
  lotWorkError: vi.fn((err: any) => {
    const isLotGuard = err?.name === 'LotGuardError';
    const status = isLotGuard ? err.status || 409 : 500;
    const body: Record<string, any> = { error: isLotGuard ? err.code : '서버 오류' };
    if (isLotGuard) body.code = err.code;
    return NextResponse.json(body, { status });
  }),
}));

vi.mock('@/services/inventory/lotAutoOut', () => ({
  confirmAutoOut: vi.fn(),
}));

import { authorizeLotWork } from '../../../_work';
import { confirmAutoOut } from '@/services/inventory/lotAutoOut';

describe('POST /api/inventory/lots/auto-out/[movementId]/confirm route', () => {
  const validContext = { params: Promise.resolve({ movementId: 'MV-AO-123' }) };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. 401 Unauthorized', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce(
      NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
    );
    const req = new NextRequest('http://localhost/api/inventory/lots/auto-out/MV-1/confirm', { method: 'POST' });
    const res = await POST(req, validContext);
    expect(res.status).toBe(401);
  });

  it('2. 403 Forbidden', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce(
      NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 })
    );
    const req = new NextRequest('http://localhost/api/inventory/lots/auto-out/MV-1/confirm', { method: 'POST' });
    const res = await POST(req, validContext);
    expect(res.status).toBe(403);
  });

  it('3. 잘못된 movementId 400 INVALID_MOVEMENT_ID', async () => {
    const badContext = { params: Promise.resolve({ movementId: 'bad movement id' }) };
    const req = new NextRequest('http://localhost/api/inventory/lots/auto-out/bad/confirm', { method: 'POST' });
    const res = await POST(req, badContext);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe('INVALID_MOVEMENT_ID');
  });

  it('4. 정상 200 반환: { success: true, unresolved: false }', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce({
      db: {}, cc: 'CC', actor: { uid: 'u1', role: 'staff', company_code: 'CC' } as any,
    });
    vi.mocked(confirmAutoOut).mockResolvedValueOnce({
      unresolved: false,
    });
    const req = new NextRequest('http://localhost/api/inventory/lots/auto-out/MV-AO-123/confirm', { method: 'POST' });
    const res = await POST(req, validContext);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.unresolved).toBe(false);
  });

  it('5. LotGuardError 발생 시 status 및 code 유지', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce({
      db: {}, cc: 'CC', actor: { uid: 'u1', role: 'staff', company_code: 'CC' } as any,
    });
    vi.mocked(confirmAutoOut).mockRejectedValueOnce(new LotGuardError('MOVEMENT_NOT_FOUND', 404));

    const req = new NextRequest('http://localhost/api/inventory/lots/auto-out/MV-AO-123/confirm', { method: 'POST' });
    const res = await POST(req, validContext);
    expect(res.status).toBe(404);
    const json = await res.json();
    expect(json.code).toBe('MOVEMENT_NOT_FOUND');
  });
});
