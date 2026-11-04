import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { _resetRateLimitStore } from '@/lib/rateLimit';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  logAuditEvent: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
}));

const mockDocGet = vi.fn();
const mockDocSet = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({ get: mockDocGet, set: mockDocSet })),
    })),
  },
}));

const normalAdminSession = {
  uid: 'admin_uid_123',
  email: 'admin@cobil.kr',
  role: 'admin',
  superAdmin: false,
  sessionToken: 'token123',
};

const superAdminSession = {
  ...normalAdminSession,
  uid: 'super_admin_123',
  email: 'super@cobil.kr',
  superAdmin: true,
};

describe('Admin System Config - Parcel Configuration (A-PX / 시험 21)', () => {
  beforeEach(() => {
    _resetRateLimitStore();
    vi.clearAllMocks();
    mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({}),
    });
    mockDocSet.mockResolvedValue(undefined);
  });

  it('1: regular admin editing any of 5 parcel fields returns 403 and writes 0', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(normalAdminSession);

    const parcelFields = [
      { tracking_provider: 'taekbae' },
      { sweettracker_api_key: 'test-value-1' },
      { goodsflow_api_key: 'test-value-1' },
      { epost_service_key: 'test-value-1' },
      { parcel_mode: 'live' },
    ];

    for (const fieldPayload of parcelFields) {
      mockDocSet.mockClear();
      const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docId: 'global_apis', ...fieldPayload }),
      });
      const res = await POST(req);
      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.error).toContain('AUTH_FORBIDDEN');
      expect(mockDocSet).toHaveBeenCalledTimes(0);
    }
  });

  it('2: regular admin clearing parcel secret key via clearFields returns 403 and writes 0', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(normalAdminSession);

    const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        docId: 'global_apis',
        clearFields: ['sweettracker_api_key'],
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mockDocSet).toHaveBeenCalledTimes(0);
  });

  it('3: superAdmin can update parcel fields, logs audit with field names only, no values', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(superAdminSession);

    const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        docId: 'global_apis',
        tracking_provider: 'sweettracker',
        sweettracker_api_key: 'test-value-1',
        parcel_mode: 'live',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockDocSet).toHaveBeenCalledTimes(1);

    expect(logAuditEvent).toHaveBeenCalledTimes(1);
    const [action, actor, details] = vi.mocked(logAuditEvent).mock.calls[0];
    expect(action).toBe('SYSTEM_CONFIG_UPDATED');
    expect(actor.uid).toBe(superAdminSession.uid);
    expect(details.updatedFields).toContain('tracking_provider');
    expect(details.updatedFields).toContain('sweettracker_api_key');
    expect(details.updatedFields).toContain('parcel_mode');

    // Audit details must NOT leak the secret value
    const detailsStr = JSON.stringify(details);
    expect(detailsStr).not.toContain('test-value-1');
  });

  it('4: GET response masks 3 secret keys and returns public fields in plaintext', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(normalAdminSession);
    mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({
        tracking_provider: 'sweettracker',
        parcel_mode: 'live',
        sweettracker_api_key: 'test-value-1',
        goodsflow_api_key: 'test-value-1',
        epost_service_key: 'test-value-1',
      }),
    });

    const req = new NextRequest('http://localhost:3000/api/admin/system-config?docId=global_apis');
    const res = await GET(req);
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.tracking_provider).toBe('sweettracker');
    expect(json.parcel_mode).toBe('live');
    expect(json.sweettracker_api_key).toEqual({ __masked: true, hasValue: true });
    expect(json.goodsflow_api_key).toEqual({ __masked: true, hasValue: true });
    expect(json.epost_service_key).toEqual({ __masked: true, hasValue: true });
  });

  it('5: invalid parcel_mode returns 400 and writes 0', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(superAdminSession);

    const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        docId: 'global_apis',
        parcel_mode: 'staging',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('INVALID_PARCEL_MODE');
    expect(mockDocSet).toHaveBeenCalledTimes(0);
  });

  it('6: existing codef_* 403 check has no regression', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(normalAdminSession);

    const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        docId: 'global_apis',
        codef_env: 'sandbox',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toContain('CODEF configuration');
    expect(mockDocSet).toHaveBeenCalledTimes(0);
  });
});
