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

vi.mock('@/services/inventory/lotUnassignedClose', () => ({
  closeUnassigned: vi.fn(),
}));

import { authorizeLotWork, readJsonBody } from '../../../_work';
import { closeUnassigned } from '@/services/inventory/lotUnassignedClose';

describe('POST /api/inventory/lots/unassigned/[movementId]/close route', () => {
  const validContext = { params: Promise.resolve({ movementId: 'MV-CLOSE-123' }) };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. 401 Unauthorized', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce(
      NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
    );
    const req = new NextRequest('http://localhost/api/inventory/lots/unassigned/MV-1/close', { method: 'POST' });
    const res = await POST(req, validContext);
    expect(res.status).toBe(401);
  });

  it('2. 403 Forbidden (M 전용 close에 W 사용자)', async () => {
    vi.mocked(authorizeLotWork).mockImplementationOnce(async (_req, mode) => {
      if (mode === 'M') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
      return { db: {}, cc: 'CC', actor: {} as any };
    });
    const req = new NextRequest('http://localhost/api/inventory/lots/unassigned/MV-1/close', { method: 'POST' });
    const res = await POST(req, validContext);
    expect(res.status).toBe(403);
  });

  it('3. 잘못된 movementId 400 INVALID_MOVEMENT_ID', async () => {
    const badContext = { params: Promise.resolve({ movementId: 'inv@lid!' }) };
    const req = new NextRequest('http://localhost/api/inventory/lots/unassigned/bad/close', { method: 'POST' });
    const res = await POST(req, badContext);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe('INVALID_MOVEMENT_ID');
  });

  it('4. 모르는 본문 키 포함 시 400 INVALID_REQUEST (.strict())', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce({
      db: {}, cc: 'CC', actor: { uid: 'm1', role: 'master', company_code: 'CC' } as any,
    });
    vi.mocked(readJsonBody).mockResolvedValueOnce({
      reason: '사유',
      idem_key: 'key-1234567890123456',
      extra_key: 'bad',
    });
    const req = new NextRequest('http://localhost/api/inventory/lots/unassigned/MV-1/close', { method: 'POST' });
    const res = await POST(req, validContext);
    expect(res.status).toBe(400);
  });

  it('5. 정상 200 반환: { success: true, ...result }', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce({
      db: {}, cc: 'CC', actor: { uid: 'm1', role: 'master', company_code: 'CC' } as any,
    });
    vi.mocked(readJsonBody).mockResolvedValueOnce({
      reason: '사유',
      idem_key: 'key-1234567890123456',
    });
    vi.mocked(closeUnassigned).mockResolvedValueOnce({
      closed_qty: 10,
    });
    const req = new NextRequest('http://localhost/api/inventory/lots/unassigned/MV-1/close', { method: 'POST' });
    const res = await POST(req, validContext);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.closed_qty).toBe(10);
  });

  it('6. LotGuardError 발생 시 status 및 code 유지', async () => {
    vi.mocked(authorizeLotWork).mockResolvedValueOnce({
      db: {}, cc: 'CC', actor: { uid: 'm1', role: 'master', company_code: 'CC' } as any,
    });
    vi.mocked(readJsonBody).mockResolvedValueOnce({
      reason: '사유',
      idem_key: 'key-1234567890123456',
    });
    vi.mocked(closeUnassigned).mockRejectedValueOnce(new LotGuardError('ALREADY_RESOLVED', 409));

    const req = new NextRequest('http://localhost/api/inventory/lots/unassigned/MV-1/close', { method: 'POST' });
    const res = await POST(req, validContext);
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.code).toBe('ALREADY_RESOLVED');
  });
});
