import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { TradeDocError } from '@/lib/trade/tradeDocModel';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  voidTradeDocument: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));
vi.mock('@/services/trade/tradeDocDelete', () => ({
  voidTradeDocument: mocks.voidTradeDocument,
}));

import { POST } from './route';

describe('POST /api/trade/documents/[id]/void', () => {
  const params = Promise.resolve({ id: 'doc-123' });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAdminDb.mockReturnValue({});
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-1',
      userData: { company_code: 'COMP01', role: 'admin' },
    });
    mocks.voidTradeDocument.mockResolvedValue({
      status: 200,
      body: { status: 'VOID', void_reason: 'reason', voided_at: 1000 },
    });
  });

  const makeReq = (bodyStr: string) =>
    new NextRequest('http://localhost:3000/api/trade/documents/doc-123/void', {
      method: 'POST',
      body: bodyStr,
      headers: { 'content-type': 'application/json' },
    });

  it('unauthorized returns 401', async () => {
    mocks.verifyUser.mockResolvedValueOnce({ status: 401, error: 'Unauthorized' });
    const res = await POST(makeReq(JSON.stringify({ reason: 'test' })), { params });
    expect(res.status).toBe(401);
  });

  it('normal 200 voids document and passes trimmed reason', async () => {
    const res = await POST(makeReq(JSON.stringify({ reason: 'cancel reason' })), { params });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe('VOID');
    expect(mocks.voidTradeDocument).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      'doc-123',
      { reason: 'cancel reason' }
    );
  });

  it('payload exceeding 1KB returns 413 PAYLOAD_TOO_LARGE', async () => {
    const hugeBody = JSON.stringify({ reason: 'x'.repeat(1025) });
    const res = await POST(makeReq(hugeBody), { params });
    expect(res.status).toBe(413);
    const data = await res.json();
    expect(data.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('service error mapped through tradeErrorResponse', async () => {
    mocks.voidTradeDocument.mockRejectedValueOnce(new TradeDocError('INVALID_STATUS'));
    const res = await POST(makeReq(JSON.stringify({ reason: 'test' })), { params });
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.code).toBe('INVALID_STATUS');
  });
});
