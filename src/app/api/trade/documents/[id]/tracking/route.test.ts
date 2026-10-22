import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { TradeDocError } from '@/lib/trade/tradeDocModel';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  getTradeTracking: vi.fn(),
  createDefaultCustomsFetcher: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/services/trade/tradeTracking', () => ({ getTradeTracking: mocks.getTradeTracking }));
vi.mock('@/lib/trade/customsTracking', () => ({ createDefaultCustomsFetcher: mocks.createDefaultCustomsFetcher }));

import { GET } from './route';

describe('Route /api/trade/documents/[id]/tracking', () => {
  const docId = 'doc-bl-123';
  const params = Promise.resolve({ id: docId });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAdminDb.mockReturnValue({ db: 'mock' });
    mocks.verifyUser.mockResolvedValue({
      uid: 'u-1',
      userData: { company_code: 'COMP_A', role: 'admin' },
    });
    mocks.createDefaultCustomsFetcher.mockReturnValue(vi.fn());
  });

  it('returns 401 if unauthorized', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'No auth' });
    const req = new NextRequest('http://localhost/api/trade/documents/' + docId + '/tracking');
    const res = await GET(req, { params });
    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe('UNAUTHORIZED');
  });

  it('returns 200 with tracking result on success', async () => {
    mocks.getTradeTracking.mockResolvedValue({
      status: 200,
      body: {
        bl_number: 'MSCU1234567',
        tracking: {
          cargMtNo: 'MSCU1234567',
          prcsStts: '수입신고 수리',
          vessel: 'SHIP A',
          carrier: 'CARRIER B',
        },
      },
    });

    const req = new NextRequest('http://localhost/api/trade/documents/' + docId + '/tracking');
    const res = await GET(req, { params });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.bl_number).toBe('MSCU1234567');
    expect(json.tracking.prcsStts).toBe('수입신고 수리');
  });

  it('ignores query parameters and passes only docId and deps to service', async () => {
    mocks.getTradeTracking.mockResolvedValue({
      status: 200,
      body: { bl_number: 'BL1', tracking: { cargMtNo: 'BL1', prcsStts: 'OK', vessel: null, carrier: null } },
    });

    const req = new NextRequest('http://localhost/api/trade/documents/' + docId + '/tracking?cargNo=EVIL1234567&bl_number=EVIL');
    const res = await GET(req, { params });
    expect(res.status).toBe(200);
    expect(mocks.getTradeTracking).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ uid: 'u-1' }),
      docId,
      expect.objectContaining({ fetchTracking: expect.any(Function) })
    );
  });

  it('handles service errors: 404, 409 NOT_CONFIRMED, 429 Retry-After, 502', async () => {
    mocks.getTradeTracking.mockRejectedValue(new TradeDocError('DOC_NOT_FOUND'));
    const req1 = new NextRequest('http://localhost/api/trade/documents/' + docId + '/tracking');
    const res1 = await GET(req1, { params });
    expect(res1.status).toBe(404);
    expect((await res1.json()).code).toBe('DOC_NOT_FOUND');

    mocks.getTradeTracking.mockRejectedValue(new TradeDocError('NOT_CONFIRMED'));
    const res2 = await GET(req1, { params });
    expect(res2.status).toBe(409);
    expect((await res2.json()).code).toBe('NOT_CONFIRMED');

    mocks.getTradeTracking.mockRejectedValue(new TradeDocError('RATE_LIMITED', 45));
    const res3 = await GET(req1, { params });
    expect(res3.status).toBe(429);
    expect(res3.headers.get('Retry-After')).toBe('45');
    expect((await res3.json()).code).toBe('RATE_LIMITED');

    mocks.getTradeTracking.mockRejectedValue(new TradeDocError('TRACKING_UNAVAILABLE'));
    const res4 = await GET(req1, { params });
    expect(res4.status).toBe(502);
    const json4 = await res4.json();
    expect(json4.code).toBe('TRACKING_UNAVAILABLE');
    const json4Str = JSON.stringify(json4);
    expect(json4Str).not.toContain('Mock');
    expect(json4Str).not.toContain('COBIL');
  });
});
