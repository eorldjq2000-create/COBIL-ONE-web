import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { verifyAdmin } from '@/lib/auth/verifyAdmin';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) => {
    return new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  },
}));

describe('Statutory Preview API Route (/api/admin/statutory-rates/preview)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const createReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/admin/statutory-rates/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid_token' },
      body: JSON.stringify(body),
    });

  it('returns 401 when admin verification fails', async () => {
    vi.mocked(verifyAdmin).mockRejectedValueOnce(new Error('AUTH_MISSING'));
    const res = await POST(createReq({ kind: 'nps' }));
    expect(res.status).toBe(401);
  });

  it('returns 400 when kind is missing or invalid', async () => {
    vi.mocked(verifyAdmin).mockResolvedValueOnce({
      uid: 'adm_1',
      email: 'adm@cobil.kr',
      role: 'admin',
      sessionToken: 'token',
    });

    const res = await POST(createReq({ kind: 'invalid_kind' }));
    expect(res.status).toBe(400);
  });

  it('returns 5 sample calculation preview comparison items for valid draft', async () => {
    vi.mocked(verifyAdmin).mockResolvedValueOnce({
      uid: 'adm_1',
      email: 'adm@cobil.kr',
      role: 'admin',
      sessionToken: 'token',
    });

    const res = await POST(
      createReq({
        kind: 'nps',
        payload: {
          pensionRate: 0.05,
          pensionCap: 7000000,
          pensionFloor: 450000,
        },
      })
    );

    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.preview).toHaveLength(5);
    expect(json.preview[0].salary).toBe(2500000);
  });
});
