import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { TradeDocError } from '@/lib/trade/tradeDocModel';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  createDefaultTradeStore: vi.fn(),
  confirmUploaded: vi.fn(),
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
vi.mock('@/services/trade/tradeDocUploaded', () => ({
  confirmUploaded: mocks.confirmUploaded,
}));

import { POST } from './route';

describe('POST /api/trade/documents/[id]/uploaded', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createDefaultTradeStore.mockReturnValue({});
    mocks.getAdminDb.mockReturnValue({});
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-1',
      userData: { company_code: 'COMP01', role: 'admin' },
    });
    mocks.confirmUploaded.mockResolvedValue({
      status: 200,
      body: {
        status: 'UPLOADED',
        page_count: 5,
        estimated_coins: 0,
        free_trial_left: 3,
      },
    });
  });

  const makeReq = () =>
    new NextRequest('http://localhost:3000/api/trade/documents/doc-1/uploaded', {
      method: 'POST',
    });

  it('unauthorized user returns 401', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(makeReq(), { params: Promise.resolve({ id: 'doc-1' }) });
    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.code).toBe('UNAUTHORIZED');
  });

  it('successful confirmation returns 200 with the 4 exact keys and no storage keys leak', async () => {
    const res = await POST(makeReq(), { params: Promise.resolve({ id: 'doc-1' }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Object.keys(data).sort()).toEqual(['estimated_coins', 'free_trial_left', 'page_count', 'status']);
    expect(data.status).toBe('UPLOADED');
    expect(data.page_count).toBe(5);

    const text = JSON.stringify(data);
    expect(text).not.toContain('trade-docs/');
  });

  it('violating file throws 422 with corresponding code and no storage path leak', async () => {
    mocks.confirmUploaded.mockRejectedValue(new TradeDocError('PDF_UNSAFE'));
    const res = await POST(makeReq(), { params: Promise.resolve({ id: 'doc-1' }) });
    expect(res.status).toBe(422);
    const data = await res.json();
    expect(data.code).toBe('PDF_UNSAFE');
    expect(JSON.stringify(data)).not.toContain('trade-docs/');
  });
});
