import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { TradeDocError } from '@/lib/trade/tradeDocModel';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  confirmTradeDocument: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));
vi.mock('@/services/trade/tradeConfirm', () => ({
  confirmTradeDocument: mocks.confirmTradeDocument,
}));

import { POST } from './route';

describe('POST /api/trade/documents/[id]/confirm', () => {
  const docId = 'doc-confirm-123';
  const params = Promise.resolve({ id: docId });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAdminDb.mockReturnValue({ fakeDb: true });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-1',
      userData: { company_code: 'COMP01', role: 'admin' },
    });
    mocks.confirmTradeDocument.mockResolvedValue({
      status: 200,
      body: {
        id: docId,
        doc_type: 'BL',
        status: 'CONFIRMED',
        rev: 2,
      },
    });
  });

  const makeReq = (body: string, headers: Record<string, string> = {}) =>
    new NextRequest(`http://localhost:3000/api/trade/documents/${docId}/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body,
    });

  it('returns 401 when user verification fails', async () => {
    mocks.verifyUser.mockResolvedValueOnce({ status: 401, error: 'Unauthorized' });
    const res = await POST(makeReq(JSON.stringify({ rev: 1 })), { params });
    expect(res.status).toBe(401);
    expect(mocks.confirmTradeDocument).not.toHaveBeenCalled();
  });

  it('returns 200 on success and passes db, auth, id, and parsed body', async () => {
    const payload = { rev: 1, presentation_date: '2026-10-10' };
    const res = await POST(makeReq(JSON.stringify(payload)), { params });

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe('CONFIRMED');
    expect(data.rev).toBe(2);

    expect(mocks.confirmTradeDocument).toHaveBeenCalledWith(
      { fakeDb: true },
      { uid: 'u-1', userData: { company_code: 'COMP01', role: 'admin' } },
      docId,
      payload
    );
  });

  it('handles TradeDocError status and codes (REV_CONFLICT 409, CONFIRM_BLOCKED 409 with blockers)', async () => {
    mocks.confirmTradeDocument.mockRejectedValueOnce(
      new TradeDocError('REV_CONFLICT')
    );
    const resConflict = await POST(makeReq(JSON.stringify({ rev: 1 })), { params });
    expect(resConflict.status).toBe(409);
    const dataConflict = await resConflict.json();
    expect(dataConflict.code).toBe('REV_CONFLICT');

    const blockers = [{ field: 'bl_number', reason: 'REQUIRED' }];
    mocks.confirmTradeDocument.mockRejectedValueOnce(
      new TradeDocError('CONFIRM_BLOCKED', null, { blockers })
    );
    const resBlocked = await POST(makeReq(JSON.stringify({ rev: 1 })), { params });
    expect(resBlocked.status).toBe(409);
    const dataBlocked = await resBlocked.json();
    expect(dataBlocked.code).toBe('CONFIRM_BLOCKED');
    expect(dataBlocked.blockers).toEqual(blockers);
  });

  it('returns 400 INVALID_JSON when body is not valid JSON', async () => {
    const res = await POST(makeReq('not a json'), { params });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('INVALID_JSON');
    expect(mocks.confirmTradeDocument).not.toHaveBeenCalled();
  });

  it('returns 413 when body exceeds 8192 bytes limit', async () => {
    const huge = 'x'.repeat(8193);
    const res = await POST(makeReq(huge), { params });
    expect(res.status).toBe(413);
    const data = await res.json();
    expect(data.code).toBe('PAYLOAD_TOO_LARGE');
    expect(mocks.confirmTradeDocument).not.toHaveBeenCalled();
  });

  it('returns 500 with generic message on unhandled Error without leaking internal message', async () => {
    mocks.confirmTradeDocument.mockRejectedValueOnce(new Error('Internal raw secret error'));
    const res = await POST(makeReq(JSON.stringify({ rev: 1 })), { params });

    expect(res.status).toBe(500);
    const data = await res.json();
    expect(data.code).toBe('INTERNAL_SERVER_ERROR');
    expect(data.error).toBe('요청 처리 중 오류가 발생했습니다.');
    expect(JSON.stringify(data)).not.toContain('Internal raw secret error');
  });

  it('does not contain sensitive keys in response JSON', async () => {
    const res = await POST(makeReq(JSON.stringify({ rev: 1 })), { params });
    const str = await res.text();
    expect(str).not.toContain('charge_key');
    expect(str).not.toContain('r2_key');
    expect(str).not.toContain('upload_key');
    expect(str).not.toContain('request_hash');
  });
});
