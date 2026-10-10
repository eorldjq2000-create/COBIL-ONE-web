import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { TradeDocError } from '@/lib/trade/tradeDocModel';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  lcCheckDocument: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));
vi.mock('@/services/trade/tradeLcCheck', () => ({
  lcCheckDocument: mocks.lcCheckDocument,
}));

import { POST } from './route';

describe('POST /api/trade/documents/[id]/lc-check', () => {
  const docId = 'doc-lccheck-123';
  const params = Promise.resolve({ id: docId });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAdminDb.mockReturnValue({ fakeDb: true });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-1',
      userData: { company_code: 'COMP01', role: 'admin' },
    });
    mocks.lcCheckDocument.mockResolvedValue({
      status: 200,
      body: {
        items: [],
        counts: { match: 0, candidate: 0, unverifiable: 0 },
        uses_unconfirmed: false,
      },
    });
  });

  const makeReq = (url: string, body: string, headers: Record<string, string> = {}) =>
    new NextRequest(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body,
    });

  it('returns 401 when user verification fails', async () => {
    mocks.verifyUser.mockResolvedValueOnce({ status: 401, error: 'Unauthorized' });
    const res = await POST(makeReq(`http://localhost:3000/api/trade/documents/${docId}/lc-check`, JSON.stringify({ lc_id: 'LC1' })), { params });
    expect(res.status).toBe(401);
    expect(mocks.lcCheckDocument).not.toHaveBeenCalled();
  });

  it('calls lcCheckDocument with save=false when save param omitted, and save=true when save=1', async () => {
    const payload = { lc_id: 'LC1' };
    const resPrev = await POST(makeReq(`http://localhost:3000/api/trade/documents/${docId}/lc-check`, JSON.stringify(payload)), { params });
    expect(resPrev.status).toBe(200);
    expect(mocks.lcCheckDocument).toHaveBeenCalledWith(
      { fakeDb: true },
      { uid: 'u-1', userData: { company_code: 'COMP01', role: 'admin' } },
      docId,
      payload,
      false
    );

    const savePayload = { lc_id: 'LC1', doc_rev: 1, expected_lc_rev: 1, request_id: 'req_1234567890123456' };
    const resSave = await POST(makeReq(`http://localhost:3000/api/trade/documents/${docId}/lc-check?save=1`, JSON.stringify(savePayload)), { params });
    expect(resSave.status).toBe(200);
    expect(mocks.lcCheckDocument).toHaveBeenCalledWith(
      { fakeDb: true },
      { uid: 'u-1', userData: { company_code: 'COMP01', role: 'admin' } },
      docId,
      savePayload,
      true
    );
  });

  it('tests 5 variants of save query param (null -> false, 1 -> true, 0 -> 400, true -> 400, empty -> 400)', async () => {
    for (const bad of ['0', 'true', '']) {
      const res = await POST(makeReq(`http://localhost:3000/api/trade/documents/${docId}/lc-check?save=${bad}`, JSON.stringify({ lc_id: 'LC1' })), { params });
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.code).toBe('INVALID_INPUT');
    }
  });

  it('handles TradeDocError status and codes (REV_CONFLICT 409, CONFIRM_BLOCKED 409 with blockers)', async () => {
    mocks.lcCheckDocument.mockRejectedValueOnce(
      new TradeDocError('REV_CONFLICT')
    );
    const resConflict = await POST(makeReq(`http://localhost:3000/api/trade/documents/${docId}/lc-check`, JSON.stringify({ lc_id: 'LC1' })), { params });
    expect(resConflict.status).toBe(409);
    const dataConflict = await resConflict.json();
    expect(dataConflict.code).toBe('REV_CONFLICT');

    mocks.lcCheckDocument.mockRejectedValueOnce(
      new TradeDocError('CONFIRM_BLOCKED', null, { blockers: [{ field: 'vessel', reason: 'REQUIRED' }] })
    );
    const resBlocked = await POST(makeReq(`http://localhost:3000/api/trade/documents/${docId}/lc-check`, JSON.stringify({ lc_id: 'LC1' })), { params });
    expect(resBlocked.status).toBe(409);
    const dataBlocked = await resBlocked.json();
    expect(dataBlocked.code).toBe('CONFIRM_BLOCKED');
    expect(dataBlocked.blockers).toEqual([{ field: 'vessel', reason: 'REQUIRED' }]);
  });

  it('returns 400 INVALID_JSON and 413 on exceeding 16384 bytes', async () => {
    const resJson = await POST(makeReq(`http://localhost:3000/api/trade/documents/${docId}/lc-check`, 'bad json'), { params });
    expect(resJson.status).toBe(400);
    expect((await resJson.json()).code).toBe('INVALID_JSON');

    const huge = 'x'.repeat(16385);
    const resHuge = await POST(makeReq(`http://localhost:3000/api/trade/documents/${docId}/lc-check`, huge), { params });
    expect(resHuge.status).toBe(413);
    expect((await resHuge.json()).code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('returns 500 without leaking raw message and response contains no sensitive keys', async () => {
    mocks.lcCheckDocument.mockRejectedValueOnce(new Error('Sensitive LC credentials leaked'));
    const res = await POST(makeReq(`http://localhost:3000/api/trade/documents/${docId}/lc-check`, JSON.stringify({ lc_id: 'LC1' })), { params });
    expect(res.status).toBe(500);
    const data = await res.json();
    expect(data.code).toBe('INTERNAL_SERVER_ERROR');
    expect(JSON.stringify(data)).not.toContain('Sensitive LC credentials leaked');

    const resOk = await POST(makeReq(`http://localhost:3000/api/trade/documents/${docId}/lc-check`, JSON.stringify({ lc_id: 'LC1' })), { params });
    const str = await resOk.text();
    expect(str).not.toContain('charge_key');
    expect(str).not.toContain('r2_key');
    expect(str).not.toContain('upload_key');
    expect(str).not.toContain('request_hash');
  });
});
