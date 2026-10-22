import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { TradeDocError } from '@/lib/trade/tradeDocModel';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  updateLetterOfCredit: vi.fn(),
  deleteLetterOfCredit: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/services/trade/lcUpdate', () => ({ updateLetterOfCredit: mocks.updateLetterOfCredit }));
vi.mock('@/services/trade/lcDelete', () => ({ deleteLetterOfCredit: mocks.deleteLetterOfCredit }));

import { PATCH, DELETE } from './route';

describe('Route /api/trade/letters-of-credit/[id]', () => {
  const targetId = 'lc-target-123';
  const params = Promise.resolve({ id: targetId });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAdminDb.mockReturnValue({ db: 'mock' });
    mocks.verifyUser.mockResolvedValue({
      uid: 'u-1',
      userData: { company_code: 'COMP_A', role: 'admin' },
    });
  });

  describe('PATCH', () => {
    it('returns 401 if unauthorized', async () => {
      mocks.verifyUser.mockResolvedValue({ error: 'No auth' });
      const req = new NextRequest('http://localhost/api/trade/letters-of-credit/' + targetId, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rev: 1 }),
      });
      const res = await PATCH(req, { params });
      expect(res.status).toBe(401);
      expect((await res.json()).code).toBe('UNAUTHORIZED');
    });

    it('updates LC and returns 200 without leaking branch_uid or request_hash', async () => {
      mocks.updateLetterOfCredit.mockResolvedValue({
        status: 200,
        body: { lc: { id: targetId, amount: '2000', rev: 2 } },
      });
      const req = new NextRequest('http://localhost/api/trade/letters-of-credit/' + targetId, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rev: 1, amount: '2000' }),
      });
      const res = await PATCH(req, { params });
      expect(res.status).toBe(200);
      expect(mocks.updateLetterOfCredit).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ uid: 'u-1' }),
        targetId,
        { rev: 1, amount: '2000' }
      );
      const json = await res.json();
      expect(JSON.stringify(json)).not.toContain('branch_uid');
      expect(JSON.stringify(json)).not.toContain('request_hash');
    });

    it('handles REV_CONFLICT (409) with current_rev and LC_NOT_FOUND (404)', async () => {
      mocks.updateLetterOfCredit.mockRejectedValue(
        new TradeDocError('REV_CONFLICT', null, { current_rev: 5 })
      );
      const req1 = new NextRequest('http://localhost/api/trade/letters-of-credit/' + targetId, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rev: 1 }),
      });
      const res1 = await PATCH(req1, { params });
      expect(res1.status).toBe(409);
      const json1 = await res1.json();
      expect(json1.code).toBe('REV_CONFLICT');
      expect(json1.current_rev).toBe(5);

      mocks.updateLetterOfCredit.mockRejectedValue(new TradeDocError('LC_NOT_FOUND'));
      const req2 = new NextRequest('http://localhost/api/trade/letters-of-credit/' + targetId, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rev: 1 }),
      });
      const res2 = await PATCH(req2, { params });
      expect(res2.status).toBe(404);
      expect((await res2.json()).code).toBe('LC_NOT_FOUND');
    });

    it('returns 400 INVALID_JSON on non-JSON body', async () => {
      const req = new NextRequest('http://localhost/api/trade/letters-of-credit/' + targetId, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: '{bad-json',
      });
      const res = await PATCH(req, { params });
      expect(res.status).toBe(400);
      expect((await res.json()).code).toBe('INVALID_JSON');
    });

    it('returns 413 PAYLOAD_TOO_LARGE on body over 16384 bytes', async () => {
      const req = new NextRequest('http://localhost/api/trade/letters-of-credit/' + targetId, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: 'x'.repeat(16385),
      });
      const res = await PATCH(req, { params });
      expect(res.status).toBe(413);
      expect((await res.json()).code).toBe('PAYLOAD_TOO_LARGE');
    });

    it('returns 500 on unexpected error without leaking details', async () => {
      mocks.updateLetterOfCredit.mockRejectedValue(new Error('Internal raw trace'));
      const req = new NextRequest('http://localhost/api/trade/letters-of-credit/' + targetId, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rev: 1 }),
      });
      const res = await PATCH(req, { params });
      expect(res.status).toBe(500);
      const json = await res.json();
      expect(json.code).toBe('INTERNAL_SERVER_ERROR');
      expect(JSON.stringify(json)).not.toContain('Internal raw trace');
    });
  });

  describe('DELETE', () => {
    it('returns 401 if unauthorized', async () => {
      mocks.verifyUser.mockResolvedValue({ error: 'No auth' });
      const req = new NextRequest('http://localhost/api/trade/letters-of-credit/' + targetId, {
        method: 'DELETE',
      });
      const res = await DELETE(req, { params });
      expect(res.status).toBe(401);
      expect((await res.json()).code).toBe('UNAUTHORIZED');
    });

    it('deletes LC and returns 200 without leaking branch_uid or request_hash', async () => {
      mocks.deleteLetterOfCredit.mockResolvedValue({
        status: 200,
        body: { id: targetId, deleted: true },
      });
      const req = new NextRequest('http://localhost/api/trade/letters-of-credit/' + targetId, {
        method: 'DELETE',
      });
      const res = await DELETE(req, { params });
      expect(res.status).toBe(200);
      expect(mocks.deleteLetterOfCredit).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ uid: 'u-1' }),
        targetId
      );
      const json = await res.json();
      expect(json).toEqual({ id: targetId, deleted: true });
      expect(JSON.stringify(json)).not.toContain('branch_uid');
      expect(JSON.stringify(json)).not.toContain('request_hash');
    });

    it('returns 404 if LC not found', async () => {
      mocks.deleteLetterOfCredit.mockRejectedValue(new TradeDocError('LC_NOT_FOUND'));
      const req = new NextRequest('http://localhost/api/trade/letters-of-credit/' + targetId, {
        method: 'DELETE',
      });
      const res = await DELETE(req, { params });
      expect(res.status).toBe(404);
      expect((await res.json()).code).toBe('LC_NOT_FOUND');
    });

    it('returns 500 on unexpected error without leaking details', async () => {
      mocks.deleteLetterOfCredit.mockRejectedValue(new Error('Internal raw trace'));
      const req = new NextRequest('http://localhost/api/trade/letters-of-credit/' + targetId, {
        method: 'DELETE',
      });
      const res = await DELETE(req, { params });
      expect(res.status).toBe(500);
      const json = await res.json();
      expect(json.code).toBe('INTERNAL_SERVER_ERROR');
      expect(JSON.stringify(json)).not.toContain('Internal raw trace');
    });
  });
});
