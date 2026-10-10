import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { TradeAdapterError } from '@/lib/trade/adapters/tradeAdapterTypes';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  createDefaultTradeStore: vi.fn(),
  createTradeDocument: vi.fn(),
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
vi.mock('@/services/trade/tradeDocCreate', () => ({
  createTradeDocument: mocks.createTradeDocument,
}));

import { POST } from './route';

describe('POST /api/trade/documents', () => {
  const validBody = {
    doc_type: 'BL',
    files: [{ name: 'file.pdf', mime: 'application/pdf', size_bytes: 1024, sha256: 'a'.repeat(64) }],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createDefaultTradeStore.mockReturnValue({});
    mocks.getAdminDb.mockReturnValue({});
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-1',
      userData: { company_code: 'COMP01', role: 'admin' },
    });
    mocks.createTradeDocument.mockResolvedValue({
      status: 201,
      body: { doc_id: 'doc-123', uploads: [{ url: 'https://r2/upload/0', headers: {} }] },
    });
  });

  const makeReq = (bodyStr: string, headers: Record<string, string> = {}) =>
    new NextRequest('http://localhost:3000/api/trade/documents', {
      method: 'POST',
      body: bodyStr,
      headers: { 'content-type': 'application/json', ...headers },
    });

  it('unauthorized user returns 401', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(makeReq(JSON.stringify(validBody)));
    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.code).toBe('UNAUTHORIZED');
  });

  it('payload over 32KB returns 413', async () => {
    const big = JSON.stringify({ ...validBody, padding: 'x'.repeat(33000) });
    const res = await POST(makeReq(big));
    expect(res.status).toBe(413);
    const data = await res.json();
    expect(data.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('malformed JSON returns 400 INVALID_JSON', async () => {
    const res = await POST(makeReq('not-json'));
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('INVALID_JSON');
  });

  it('missing R2_TRADE_BUCKET throws 503 before any createTradeDocument call', async () => {
    mocks.createDefaultTradeStore.mockImplementation(() => {
      throw new TradeAdapterError('TRADE_STORAGE_NOT_CONFIGURED');
    });
    const res = await POST(makeReq(JSON.stringify(validBody)));
    expect(res.status).toBe(503);
    const data = await res.json();
    expect(data.code).toBe('TRADE_STORAGE_NOT_CONFIGURED');
    expect(mocks.createTradeDocument).not.toHaveBeenCalled();
  });

  it('valid request returns 201 and excludes sensitive internal fields', async () => {
    const res = await POST(makeReq(JSON.stringify(validBody), { 'idempotency-key': 'k'.repeat(32) }));
    expect(res.status).toBe(201);
    const text = JSON.stringify(await res.json());
    expect(text).not.toContain('request_hash');
    expect(text).not.toContain('charge_key');
    expect(text).not.toContain('upload_key');
    expect(text).not.toContain('r2_key');
  });
});
