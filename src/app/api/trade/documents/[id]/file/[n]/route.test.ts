import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { TradeDocError } from '@/lib/trade/tradeDocModel';
import { TradeAdapterError } from '@/lib/trade/adapters/tradeAdapterTypes';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  createDefaultTradeStore: vi.fn(),
  getTradeFileUrl: vi.fn(),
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
  getTradeFileUrl: mocks.getTradeFileUrl,
}));

import { GET } from './route';

describe('GET /api/trade/documents/[id]/file/[n]', () => {
  const params = Promise.resolve({ id: 'doc-123', n: '0' });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAdminDb.mockReturnValue({});
    mocks.createDefaultTradeStore.mockReturnValue({ storeInstance: true });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-1',
      userData: { company_code: 'COMP01', role: 'admin' },
    });
    mocks.getTradeFileUrl.mockResolvedValue({
      status: 200,
      body: { url: 'https://r2/download', expires_in: 300, mime: 'application/pdf' },
    });
  });

  const makeReq = () =>
    new NextRequest('http://localhost:3000/api/trade/documents/doc-123/file/0', {
      method: 'GET',
    });

  it('unauthorized returns 401', async () => {
    mocks.verifyUser.mockResolvedValueOnce({ status: 401, error: 'Unauthorized' });
    const res = await GET(makeReq(), { params });
    expect(res.status).toBe(401);
  });

  it('normal 200 returns signed url and Cache-Control: no-store header', async () => {
    const res = await GET(makeReq(), { params });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const data = await res.json();
    expect(data.url).toBe('https://r2/download');
    expect(data.expires_in).toBe(300);
    expect(mocks.getTradeFileUrl).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      'doc-123',
      '0',
      { store: { storeInstance: true } }
    );
  });

  it('bad n or not found returns 404', async () => {
    mocks.getTradeFileUrl.mockRejectedValueOnce(new TradeDocError('DOC_NOT_FOUND'));
    const res = await GET(makeReq(), { params: Promise.resolve({ id: 'doc-123', n: '99' }) });
    expect(res.status).toBe(404);
  });

  it('missing storage returns 503 TRADE_STORAGE_NOT_CONFIGURED', async () => {
    mocks.createDefaultTradeStore.mockImplementationOnce(() => {
      throw new TradeAdapterError('TRADE_STORAGE_NOT_CONFIGURED');
    });
    const res = await GET(makeReq(), { params });
    expect(res.status).toBe(503);
    const data = await res.json();
    expect(data.code).toBe('TRADE_STORAGE_NOT_CONFIGURED');
    expect(mocks.getTradeFileUrl).not.toHaveBeenCalled();
  });
});
