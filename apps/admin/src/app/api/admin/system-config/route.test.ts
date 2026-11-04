import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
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

const callerSession = {
  uid: 'admin_uid_123',
  email: 'admin@cobil.kr',
  role: 'admin',
  superAdmin: false,
  sessionToken: 'token123',
};

const superAdminSession = {
  ...callerSession,
  uid: 'super_admin_123',
  email: 'super@cobil.kr',
  superAdmin: true,
};

describe('Admin System Config API Route', () => {
  beforeEach(() => {
    _resetRateLimitStore();
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue(callerSession);
  });

  it('1: should return 401 when GET is called without admin authentication', async () => {
    vi.mocked(verifyAdmin).mockRejectedValue(new Error('AUTH_MISSING: Bearer token required'));
    const res = await GET(new NextRequest('http://localhost:3000/api/admin/system-config?docId=global_apis'));
    expect(res.status).toBe(401);
  });

  it('2: should return 400 when docId is outside whitelist', async () => {
    const res = await GET(new NextRequest('http://localhost:3000/api/admin/system-config?docId=unknown_doc'));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('INVALID_DOC_ID');
  });

  it('3: should mask string secret and ensure raw secret is not in GET response', async () => {
    mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ weather_key: 'SECRET_WEATHER_KEY', openai_key: 'SECRET_OPENAI_KEY' }),
    });
    const res = await GET(new NextRequest('http://localhost:3000/api/admin/system-config?docId=global_apis'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(JSON.stringify(body)).not.toContain('SECRET_');
    expect(body.weather_key).toEqual({ __masked: true, hasValue: true });
    expect(body.openai_key).toEqual({ __masked: true, hasValue: true });
  });

  it('4: should mask gemini_api_keys array and contain no raw elements', async () => {
    mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ gemini_api_keys: ['SECRET_KEY_A', 'SECRET_KEY_B'] }),
    });
    const res = await GET(new NextRequest('http://localhost:3000/api/admin/system-config?docId=global_apis'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(JSON.stringify(body)).not.toContain('SECRET_KEY_');
    expect(body.gemini_api_keys).toEqual({ __masked: true, hasValue: true, count: 2 });
  });

  it('5: should return non-secret toggles as raw values', async () => {
    mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ ocr_enabled: true, weather_enabled: false, active_ocr_provider: 'upstage' }),
    });
    const res = await GET(new NextRequest('http://localhost:3000/api/admin/system-config?docId=global_apis'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ocr_enabled).toBe(true);
    expect(body.weather_enabled).toBe(false);
    expect(body.active_ocr_provider).toBe('upstage');
  });

  it('6: should skip empty secrets on POST to retain existing DB values', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      body: JSON.stringify({ docId: 'global_apis', weather_key: '   ', gemini_api_keys: [] }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockDocSet).not.toHaveBeenCalled();
    const data = await res.json();
    expect(data.skippedFields).toContain('weather_key');
    expect(data.skippedFields).toContain('gemini_api_keys');
  });

  it('7: should save non-secret toggles even when false on POST', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      body: JSON.stringify({ docId: 'global_apis', card_enabled: false }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockDocSet).toHaveBeenCalledWith({ card_enabled: false }, { merge: true });
  });

  it('8: should skip __masked objects on POST without damaging stored keys', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      body: JSON.stringify({ docId: 'global_apis', weather_key: { __masked: true, hasValue: true } }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockDocSet).not.toHaveBeenCalled();
    const data = await res.json();
    expect(data.skippedFields).toContain('weather_key');
  });

  it('9: should return 200 and empty object when document does not exist', async () => {
    mockDocGet.mockResolvedValue({ exists: false });
    const res = await GET(new NextRequest('http://localhost:3000/api/admin/system-config?docId=dashboard_apis'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({});
  });

  it('10: should log audit event with field names only and never secret values', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      body: JSON.stringify({ docId: 'global_apis', weather_key: 'SECRET_WEATHER_VAL' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(logAuditEvent).toHaveBeenCalledTimes(1);
    const auditCall = vi.mocked(logAuditEvent).mock.calls[0];
    expect(auditCall[0]).toBe('SYSTEM_CONFIG_UPDATED');
    const auditDetails = auditCall[2];
    expect(JSON.stringify(auditDetails)).not.toContain('SECRET_WEATHER_VAL');
    expect(auditDetails.updatedFields).toContain('weather_key');
  });

  it('11: should mask gemini_keys array in dashboard_apis without exposing values', async () => {
    mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ gemini_keys: ['SECRET_DASH_1', 'SECRET_DASH_2'] }),
    });
    const res = await GET(new NextRequest('http://localhost:3000/api/admin/system-config?docId=dashboard_apis'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(JSON.stringify(body)).not.toContain('SECRET_DASH_');
    expect(body.gemini_keys).toEqual({ __masked: true, hasValue: true, count: 2 });
  });

  it('12: should retain boolean false for unknown fields in payload', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      body: JSON.stringify({ docId: 'global_apis', custom_external_flag: false }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockDocSet).toHaveBeenCalledWith({ custom_external_flag: false }, { merge: true });
  });

  it('13: should return 400 when invalid type is provided without echoing user input', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      body: JSON.stringify({ docId: 'global_apis', weather_key: { unallowedNestedKey: 'UNALLOWED_VALUE' } }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(JSON.stringify(body)).not.toContain('UNALLOWED_VALUE');
    expect(body.error).toContain('INVALID_FIELD_TYPE');
  });

  it('14: should set FieldValue.delete() when clearFields contains gemini_keys', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      body: JSON.stringify({ docId: 'dashboard_apis', clearFields: ['gemini_keys'] }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockDocSet).toHaveBeenCalledWith(
      expect.objectContaining({ gemini_keys: FieldValue.delete() }),
      { merge: true }
    );
    const data = await res.json();
    expect(data.clearedFields).toEqual(['gemini_keys']);
  });

  it('15: should return 400 when clearFields attempts to clear non-secret toggles', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      body: JSON.stringify({ docId: 'global_apis', clearFields: ['ocr_enabled'] }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain('CANNOT_CLEAR_NON_SECRET');
  });

  it('16: should return 400 when clearFields is not an array of strings', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      body: JSON.stringify({ docId: 'dashboard_apis', clearFields: 'gemini_keys' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain('INVALID_CLEAR_FIELDS');
  });

  it('17: should ensure clearFields is not mixed into saved rawPayload fields', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      body: JSON.stringify({
        docId: 'dashboard_apis',
        clearFields: ['gemini_keys'],
        weather_key: 'VALID_WEATHER_KEY',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const setCallArg = vi.mocked(mockDocSet).mock.calls[0][0];
    expect(setCallArg).not.toHaveProperty('clearFields');
    expect(setCallArg.gemini_keys).toEqual(FieldValue.delete());
    expect(setCallArg.weather_key).toBe('VALID_WEATHER_KEY');
    const data = await res.json();
    expect(data.clearedFields).toEqual(['gemini_keys']);
    expect(data.updatedFields).toEqual(['weather_key']);
  });

  it('18: should include clearedFields in audit log without secret values', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      body: JSON.stringify({ docId: 'dashboard_apis', clearFields: ['gemini_keys'] }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(logAuditEvent).toHaveBeenCalledTimes(1);
    const auditCall = vi.mocked(logAuditEvent).mock.calls[0];
    expect(auditCall[0]).toBe('SYSTEM_CONFIG_UPDATED');
    const auditDetails = auditCall[2];
    expect(auditDetails.clearedFields).toEqual(['gemini_keys']);
    expect(JSON.stringify(auditDetails)).not.toContain('SECRET_');
  });

  it('19: should return 400 when codef_env is "prod" (outside sandbox|demo|production)', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(superAdminSession as any);
    const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      body: JSON.stringify({ docId: 'global_apis', codef_env: 'prod' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain('INVALID_CODEF_ENV');
  });

  it('20: should return 400 when limit is 0, 101, or 1.5', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(superAdminSession as any);
    for (const invalidLimit of [0, 101, 1.5]) {
      const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
        method: 'POST',
        body: JSON.stringify({ docId: 'global_apis', codef_card_daily_sync_limit: invalidLimit }),
      });
      const res = await POST(req);
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toContain('INVALID_CODEF_DAILY_LIMIT');
    }
  });

  it('21: should save limit 10 and return codef_env without masking on GET', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(superAdminSession as any);
    const postReq = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      body: JSON.stringify({
        docId: 'global_apis',
        codef_card_daily_sync_limit: 10,
        codef_env: 'sandbox',
      }),
    });
    const postRes = await POST(postReq);
    expect(postRes.status).toBe(200);
    expect(mockDocSet).toHaveBeenCalledWith(
      { codef_card_daily_sync_limit: 10, codef_env: 'sandbox' },
      { merge: true }
    );

    mockDocGet.mockResolvedValue({
      exists: true,
      data: () => ({
        codef_env: 'sandbox',
        codef_card_daily_sync_limit: 10,
        codef_public_key: 'MOCK_PUBLIC_KEY',
      }),
    });
    const getRes = await GET(new NextRequest('http://localhost:3000/api/admin/system-config?docId=global_apis'));
    expect(getRes.status).toBe(200);
    const body = await getRes.json();
    expect(body.codef_env).toBe('sandbox');
    expect(body.codef_card_daily_sync_limit).toBe(10);
    expect(body.codef_public_key).toEqual({ __masked: true, hasValue: true });
  });

  it('22: should return 403 and perform 0 writes when normal admin attempts to save codef_env', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(callerSession as any);
    const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      body: JSON.stringify({ docId: 'global_apis', codef_env: 'sandbox' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mockDocSet).not.toHaveBeenCalled();
    const data = await res.json();
    expect(data.error).toContain('AUTH_FORBIDDEN');
  });

  it('23: should return 403 and perform 0 writes when normal admin attempts to clear codef fields', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(callerSession as any);
    const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      body: JSON.stringify({ docId: 'global_apis', clearFields: ['codef_client_secret'] }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mockDocSet).not.toHaveBeenCalled();
    const data = await res.json();
    expect(data.error).toContain('AUTH_FORBIDDEN');
  });

  it('24: should allow normal admin to save non-codef fields such as weather settings', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(callerSession as any);
    const req = new NextRequest('http://localhost:3000/api/admin/system-config', {
      method: 'POST',
      body: JSON.stringify({ docId: 'global_apis', weather_key: 'NEW_WEATHER_KEY' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockDocSet).toHaveBeenCalledWith(
      expect.objectContaining({ weather_key: 'NEW_WEATHER_KEY' }),
      { merge: true }
    );
  });
});
