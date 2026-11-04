import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';
import { verifyAdmin } from '@/lib/auth/verifyAdmin';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
}));

const mockDocGet = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({ get: mockDocGet })),
    })),
  },
}));

const normalAdminSession = {
  uid: 'admin_123',
  email: 'admin@cobil.kr',
  role: 'admin',
  superAdmin: false,
  sessionToken: 'token123',
  authTime: Math.floor(Date.now() / 1000),
  mfa: { outcome: 'ok' as const },
};

describe('GET /api/admin/popbill/status', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('allows normal admin and returns 200', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(normalAdminSession);
    mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({
        popbill_id: 'link123',
        popbill_auth_key_enc: 'v1.enc',
        popbill_mode: 'test',
        popbill_webhook_enabled: true,
      }),
    });

    const req = new NextRequest('http://localhost:3000/api/admin/popbill/status');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toEqual({
      has_link_id: true,
      has_secret: true,
      mode: 'test',
      webhook_enabled: true,
    });
  });

  it('returns 401 when there is no session / auth fails', async () => {
    vi.mocked(verifyAdmin).mockRejectedValue(new Error('AUTH_MISSING: Token required'));

    const req = new NextRequest('http://localhost:3000/api/admin/popbill/status');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('proves that raw secret values, hashes, and keys never leak in response string', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(normalAdminSession);
    const fakeLinkId = 'SECRET_LINK_ID_ABC';
    const fakeSecretEnc = 'SECRET_ENC_ENVELOPE_XYZ';
    const fakeHash = 'SECRET_TOKEN_HASH_123';
    const fakeKeyVersion = 99999;
    const fakeLegacySecret = 'SECRET_PLAIN_KEY_LEGACY';

    mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({
        popbill_id: fakeLinkId,
        popbill_auth_key_enc: fakeSecretEnc,
        popbill_webhook_token_hash: fakeHash,
        popbill_key_version: fakeKeyVersion,
        popbill_auth_key: fakeLegacySecret,
        popbill_mode: 'live',
        popbill_webhook_enabled: true,
      }),
    });

    const req = new NextRequest('http://localhost:3000/api/admin/popbill/status');
    const res = await GET(req);
    expect(res.status).toBe(200);

    const bodyText = await res.text();
    expect(bodyText).not.toContain(fakeLinkId);
    expect(bodyText).not.toContain(fakeSecretEnc);
    expect(bodyText).not.toContain(fakeHash);
    expect(bodyText).not.toContain(String(fakeKeyVersion));
    expect(bodyText).not.toContain(fakeLegacySecret);

    const parsed = JSON.parse(bodyText);
    const keys = Object.keys(parsed);
    expect(keys.sort()).toEqual(['has_link_id', 'has_secret', 'mode', 'webhook_enabled'].sort());
    expect(parsed.mode).toBe('live');
  });

  it('returns default view when document does not exist', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(normalAdminSession);
    mockDocGet.mockResolvedValue({
      exists: false,
      data: () => undefined,
    });

    const req = new NextRequest('http://localhost:3000/api/admin/popbill/status');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toEqual({
      has_link_id: false,
      has_secret: false,
      mode: 'test',
      webhook_enabled: false,
    });
  });

  it('reflects live mode when popbill_mode is live', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(normalAdminSession);
    mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ popbill_mode: 'live' }),
    });

    const req = new NextRequest('http://localhost:3000/api/admin/popbill/status');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.mode).toBe('live');
  });
});
