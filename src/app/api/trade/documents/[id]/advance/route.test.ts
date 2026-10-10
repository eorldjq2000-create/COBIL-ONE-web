import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { TradeDocError } from '@/lib/trade/tradeDocModel';
import { TradeAdapterError } from '@/lib/trade/adapters/tradeAdapterTypes';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  createDefaultTradeStore: vi.fn(),
  createDefaultTradeEngines: vi.fn(),
  advanceDocument: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/trade/adapters/tradeObjectStore', () => ({ createDefaultTradeStore: mocks.createDefaultTradeStore }));
vi.mock('@/services/trade/tradeEngines', () => ({ createDefaultTradeEngines: mocks.createDefaultTradeEngines }));
vi.mock('@/services/trade/tradeAdvance', () => ({ advanceDocument: mocks.advanceDocument }));

import { POST } from './route';

describe('POST /api/trade/documents/[id]/advance', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAdminDb.mockReturnValue({});
    mocks.createDefaultTradeStore.mockReturnValue({});
    mocks.createDefaultTradeEngines.mockReturnValue({ retryer: {} });
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'u-1', userData: { company_code: 'COMP01', role: 'admin' },
    });
    mocks.advanceDocument.mockResolvedValue({
      status: 200,
      body: {
        status: 'EXTRACTED',
        doc_type: 'BL',
        page_count: 5,
        fields: { bl_number: { value: 'BL1', status: 'OK' } },
        summary: { ok: 1, uncertain: 0, failed_check: 0 },
      },
    });
  });

  const makeReq = () =>
    new NextRequest('http://localhost:3000/api/trade/documents/doc-1/advance', { method: 'POST' });

  it('unauthorized user returns 401', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(makeReq(), { params: Promise.resolve({ id: 'doc-1' }) });
    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.code).toBe('UNAUTHORIZED');
  });

  it('successful advance returns 200 shape without prohibited keys', async () => {
    const res = await POST(makeReq(), { params: Promise.resolve({ id: 'doc-1' }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe('EXTRACTED');
    expect(data.doc_type).toBe('BL');
    expect(data.page_count).toBe(5);

    const text = JSON.stringify(data);
    expect(text).not.toContain('charge_key');
    expect(text).not.toContain('r2_key');
    expect(text).not.toContain('upload_key');
    expect(text).not.toContain('request_hash');
  });

  it('R2_TRADE_BUCKET missing throws TRADE_STORAGE_NOT_CONFIGURED resulting in 503', async () => {
    mocks.createDefaultTradeStore.mockImplementation(() => {
      throw new TradeAdapterError('TRADE_STORAGE_NOT_CONFIGURED');
    });
    const res = await POST(makeReq(), { params: Promise.resolve({ id: 'doc-1' }) });
    expect(res.status).toBe(503);
    const data = await res.json();
    expect(data.code).toBe('TRADE_STORAGE_NOT_CONFIGURED');
    expect(mocks.advanceDocument).not.toHaveBeenCalled();
  });

  it('insufficient tokens returns 402 with INSUFFICIENT_TOKENS', async () => {
    mocks.advanceDocument.mockRejectedValue(new TradeDocError('INSUFFICIENT_TOKENS'));
    const res = await POST(makeReq(), { params: Promise.resolve({ id: 'doc-1' }) });
    expect(res.status).toBe(402);
    const data = await res.json();
    expect(data.code).toBe('INSUFFICIENT_TOKENS');
  });
});
