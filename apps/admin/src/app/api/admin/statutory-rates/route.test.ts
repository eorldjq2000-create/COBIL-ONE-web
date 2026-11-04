import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from './route';
import { verifyAdmin } from '@/lib/auth/verifyAdmin';
import * as service from '@/lib/statutory/service';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) => {
    return new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  },
  logAuditEvent: vi.fn(),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ success: true }),
}));

describe('Statutory Rates API Route (/api/admin/statutory-rates)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const createGetReq = (url: string) =>
    new NextRequest(url, {
      method: 'GET',
      headers: { Authorization: 'Bearer valid_token' },
    });

  const createPostReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/admin/statutory-rates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid_token' },
      body: JSON.stringify(body),
    });

  describe('GET', () => {
    it('returns 401 when admin verification fails', async () => {
      vi.mocked(verifyAdmin).mockRejectedValueOnce(new Error('AUTH_MISSING'));
      const res = await GET(createGetReq('http://localhost:3000/api/admin/statutory-rates'));
      expect(res.status).toBe(401);
    });

    it('returns supported kinds when no kind query param is given', async () => {
      vi.mocked(verifyAdmin).mockResolvedValueOnce({
        uid: 'adm_1',
        email: 'adm@cobil.kr',
        role: 'admin',
        sessionToken: 'token',
      });

      const res = await GET(createGetReq('http://localhost:3000/api/admin/statutory-rates'));
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.supported_kinds).toContain('nps');
      expect(json.supported_kinds).toContain('min_wage');
    });

    it('returns version history when valid kind query param is given', async () => {
      vi.mocked(verifyAdmin).mockResolvedValueOnce({
        uid: 'adm_1',
        email: 'adm@cobil.kr',
        role: 'admin',
        sessionToken: 'token',
      });

      vi.spyOn(service, 'listStatutoryVersions').mockResolvedValueOnce([
        {
          effective_from: '2026-01-01',
          payload: { pensionRate: 0.0475 },
          published_by: 'adm@cobil.kr',
          published_at: '2026-01-01T00:00:00Z',
          sha256: 'mocksha',
        },
      ]);

      const res = await GET(createGetReq('http://localhost:3000/api/admin/statutory-rates?kind=nps'));
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.versions).toHaveLength(1);
    });
  });

  describe('POST', () => {
    it('returns 401 when admin verification fails', async () => {
      vi.mocked(verifyAdmin).mockRejectedValueOnce(new Error('AUTH_FORBIDDEN'));
      const res = await POST(createPostReq({ kind: 'nps' }));
      expect(res.status).toBe(403);
    });

    it('returns 400 on invalid draft body', async () => {
      vi.mocked(verifyAdmin).mockResolvedValueOnce({
        uid: 'adm_1',
        email: 'adm@cobil.kr',
        role: 'admin',
        sessionToken: 'token',
      });

      const res = await POST(createPostReq({ kind: 'invalid_kind' }));
      expect(res.status).toBe(400);
    });

    it('returns 201 when version is successfully published', async () => {
      vi.mocked(verifyAdmin).mockResolvedValueOnce({
        uid: 'adm_1',
        email: 'adm@cobil.kr',
        role: 'admin',
        sessionToken: 'token',
      });

      vi.spyOn(service, 'publishStatutoryVersion').mockResolvedValueOnce({
        success: true,
        version: {
          effective_from: '2027-01-01',
          payload: { hourlyWage: 10500 },
          published_by: 'adm@cobil.kr',
          published_at: '2026-11-04T00:00:00Z',
          sha256: 'sha123',
        },
      });

      const res = await POST(
        createPostReq({
          kind: 'min_wage',
          effective_from: '2027-01-01',
          payload: { hourlyWage: 10500 },
        })
      );

      const json = await res.json();
      expect(res.status).toBe(201);
      expect(json.success).toBe(true);
      expect(json.version.sha256).toBe('sha123');
    });
  });
});
