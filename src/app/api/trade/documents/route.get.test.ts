import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { TradeDocError } from '@/lib/trade/tradeDocModel';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  listTradeDocuments: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));
vi.mock('@/services/trade/tradeDocQuery', () => ({
  listTradeDocuments: mocks.listTradeDocuments,
}));

import { GET } from './route';

describe('GET /api/trade/documents', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAdminDb.mockReturnValue({});
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-1',
      userData: { company_code: 'COMP01', role: 'admin' },
    });
    mocks.listTradeDocuments.mockResolvedValue({
      status: 200,
      body: { docs: [{ id: 'd-1' }], next_cursor: '1000' },
    });
  });

  const makeReq = (query = '') =>
    new NextRequest(`http://localhost:3000/api/trade/documents${query}`, {
      method: 'GET',
    });

  it('unauthorized user returns 401 with standard error format', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await GET(makeReq());
    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.code).toBe('UNAUTHORIZED');
    expect(data.error).toBeDefined();
  });

  it('normal 200 lists docs and passes query parameters', async () => {
    const res = await GET(makeReq('?status=UPLOADED&shipment_id=s1&cursor=123'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.docs).toEqual([{ id: 'd-1' }]);
    expect(data.next_cursor).toBe('1000');

    expect(mocks.listTradeDocuments).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ uid: 'u-1' }),
      {
        status: 'UPLOADED',
        shipment_id: 's1',
        lc_id: null,
        cursor: '123',
      }
    );
  });

  it('service error returns mapped tradeErrorResponse format', async () => {
    mocks.listTradeDocuments.mockRejectedValue(new TradeDocError('INVALID_INPUT'));
    const res = await GET(makeReq());
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('INVALID_INPUT');
    expect(data.error).toBeDefined();
  });
});
