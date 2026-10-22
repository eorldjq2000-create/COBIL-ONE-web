import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { TradeDocError } from '@/lib/trade/tradeDocModel';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  listLettersOfCredit: vi.fn(),
  createLetterOfCredit: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/services/trade/lcList', () => ({ listLettersOfCredit: mocks.listLettersOfCredit }));
vi.mock('@/services/trade/lcCreate', () => ({ createLetterOfCredit: mocks.createLetterOfCredit }));

import { GET, POST } from './route';

describe('Route /api/trade/letters-of-credit', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAdminDb.mockReturnValue({ db: 'mock' });
    mocks.verifyUser.mockResolvedValue({
      uid: 'u-1',
      userData: { company_code: 'COMP_A', role: 'admin' },
    });
  });

  describe('GET', () => {
    it('returns 401 if unauthorized', async () => {
      mocks.verifyUser.mockResolvedValue({ error: 'No auth' });
      const req = new NextRequest('http://localhost/api/trade/letters-of-credit');
      const res = await GET(req);
      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.code).toBe('UNAUTHORIZED');
    });

    it('returns 200 with list of LCs and checks no branch_uid', async () => {
      mocks.listLettersOfCredit.mockResolvedValue({
        status: 200,
        body: { lcs: [{ id: 'lc-1', lc_number: 'LC-001' }] },
      });
      const req = new NextRequest('http://localhost/api/trade/letters-of-credit');
      const res = await GET(req);
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.lcs).toHaveLength(1);
      expect(JSON.stringify(json)).not.toContain('branch_uid');
      expect(JSON.stringify(json)).not.toContain('request_hash');
    });

    it('returns 500 on unexpected error without leaking details', async () => {
      mocks.listLettersOfCredit.mockRejectedValue(new Error('Sensitive DB failure string'));
      const req = new NextRequest('http://localhost/api/trade/letters-of-credit');
      const res = await GET(req);
      expect(res.status).toBe(500);
      const json = await res.json();
      expect(json.code).toBe('INTERNAL_SERVER_ERROR');
      expect(JSON.stringify(json)).not.toContain('Sensitive DB failure string');
    });
  });

  describe('POST', () => {
    it('passes body and idempotency header to service and returns 201', async () => {
      const fakeBody = { lc_number: 'LC-001', amount: '500' };
      mocks.createLetterOfCredit.mockResolvedValue({
        status: 201,
        body: { lc: { id: 'lc-1', lc_number: 'LC-001' } },
      });

      const req = new NextRequest('http://localhost/api/trade/letters-of-credit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'idempotency-key': 'key_123456789012' },
        body: JSON.stringify(fakeBody),
      });

      const res = await POST(req);
      expect(res.status).toBe(201);
      expect(mocks.createLetterOfCredit).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ uid: 'u-1' }),
        fakeBody,
        'key_123456789012'
      );
      const json = await res.json();
      expect(JSON.stringify(json)).not.toContain('branch_uid');
      expect(JSON.stringify(json)).not.toContain('request_hash');
    });

    it('handles LC_EXISTS (409) and INVALID_LC with field (400)', async () => {
      mocks.createLetterOfCredit.mockRejectedValue(new TradeDocError('LC_EXISTS'));
      const req1 = new NextRequest('http://localhost/api/trade/letters-of-credit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const res1 = await POST(req1);
      expect(res1.status).toBe(409);
      expect((await res1.json()).code).toBe('LC_EXISTS');

      mocks.createLetterOfCredit.mockRejectedValue(new TradeDocError('INVALID_LC', null, { field: 'amount' }));
      const req2 = new NextRequest('http://localhost/api/trade/letters-of-credit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const res2 = await POST(req2);
      expect(res2.status).toBe(400);
      const json2 = await res2.json();
      expect(json2.code).toBe('INVALID_LC');
      expect(json2.field).toBe('amount');
    });

    it('returns 400 INVALID_JSON on non-JSON body', async () => {
      const req = new NextRequest('http://localhost/api/trade/letters-of-credit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: 'invalid-json{',
      });
      const res = await POST(req);
      expect(res.status).toBe(400);
      expect((await res.json()).code).toBe('INVALID_JSON');
    });

    it('returns 413 PAYLOAD_TOO_LARGE on body over 16384 bytes', async () => {
      const largeBody = 'x'.repeat(16385);
      const req = new NextRequest('http://localhost/api/trade/letters-of-credit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: largeBody,
      });
      const res = await POST(req);
      expect(res.status).toBe(413);
      expect((await res.json()).code).toBe('PAYLOAD_TOO_LARGE');
    });
  });
});
