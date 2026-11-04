import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { POST } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { _resetRateLimitStore } from '@/lib/rateLimit';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  logAuditEvent: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), { status, headers: { 'Content-Type': 'application/json' } }),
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

describe('Admin System Config API Route (Part 2)', () => {
  beforeEach(() => {
    _resetRateLimitStore();
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue(callerSession);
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
});
