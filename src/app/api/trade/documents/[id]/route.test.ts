import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { TradeDocError } from '@/lib/trade/tradeDocModel';
import { TradeAdapterError } from '@/lib/trade/adapters/tradeAdapterTypes';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  createDefaultTradeStore: vi.fn(),
  getTradeDocument: vi.fn(),
  deleteTradeDocument: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));
vi.mock('@/lib/trade/adapters/tradeObjectStore', () => ({
  createDefaultTradeStore: mocks.createDefaultTradeStore,
}));
vi.mock('@/services/trade/tradeDocQuery', () => ({
  getTradeDocument: mocks.getTradeDocument,
}));
vi.mock('@/services/trade/tradeDocDelete', () => ({
  deleteTradeDocument: mocks.deleteTradeDocument,
}));

import { GET, DELETE } from './route';

describe('/api/trade/documents/[id] routes', () => {
  const params = Promise.resolve({ id: 'doc-123' });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAdminDb.mockReturnValue({});
    mocks.createDefaultTradeStore.mockReturnValue({ fakeStore: true });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-1',
      userData: { company_code: 'COMP01', role: 'admin' },
    });
    mocks.getTradeDocument.mockResolvedValue({
      status: 200,
      body: { id: 'doc-123', doc_type: 'BL' },
    });
    mocks.deleteTradeDocument.mockResolvedValue({
      status: 200,
      body: { deleted: true, id: 'doc-123' },
    });
  });

  const makeReq = (method: string) =>
    new NextRequest('http://localhost:3000/api/trade/documents/doc-123', {
      method,
    });

  it('GET 401 when unauthorized, 200 on success, 404 on not found', async () => {
    mocks.verifyUser.mockResolvedValueOnce({ status: 401, error: 'Unauthorized' });
    const res401 = await GET(makeReq('GET'), { params });
    expect(res401.status).toBe(401);

    const res200 = await GET(makeReq('GET'), { params });
    expect(res200.status).toBe(200);
    const data200 = await res200.json();
    expect(data200.id).toBe('doc-123');

    mocks.getTradeDocument.mockRejectedValueOnce(new TradeDocError('DOC_NOT_FOUND'));
    const res404 = await GET(makeReq('GET'), { params });
    expect(res404.status).toBe(404);
  });

  it('DELETE 200 on success with store passed', async () => {
    const res = await DELETE(makeReq('DELETE'), { params });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.deleted).toBe(true);
    expect(mocks.deleteTradeDocument).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      'doc-123',
      { store: { fakeStore: true } }
    );
  });

  it('DELETE without storage configured returns 503 and does not call service', async () => {
    mocks.createDefaultTradeStore.mockImplementationOnce(() => {
      throw new TradeAdapterError('TRADE_STORAGE_NOT_CONFIGURED');
    });
    const res = await DELETE(makeReq('DELETE'), { params });
    expect(res.status).toBe(503);
    const data = await res.json();
    expect(data.code).toBe('TRADE_STORAGE_NOT_CONFIGURED');
    expect(mocks.deleteTradeDocument).not.toHaveBeenCalled();
  });
});
