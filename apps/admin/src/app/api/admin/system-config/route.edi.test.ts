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
  uid: 'admin_1', email: 'admin@cobil.kr', role: 'admin', superAdmin: false,
};
const superAdminSession = {
  uid: 'super_1', email: 'super@cobil.kr', role: 'admin', superAdmin: true,
};

function makeReq(body: any, method = 'POST', docId = 'global_apis') {
  return new NextRequest(`http://localhost:3000/api/admin/system-config?docId=${docId}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  });
}

describe('system-config EDI relay policy (route.edi.test.ts)', () => {
  beforeEach(() => {
    _resetRateLimitStore();
    vi.clearAllMocks();
    mockDocGet.mockResolvedValue({ exists: true, data: () => ({}) });
    mockDocSet.mockResolvedValue(undefined);
  });

  it('normal admin is rejected 403 on touching EDI relay fields', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(normalAdminSession as any);
    const payloads = [
      { edi_relay_enabled: true },
      { data: { edi_relay_url: 'test-value-1' } },
      { docId: 'dashboard_apis', edi_relay_hmac_secret: 'test-value-1' },
      { edi_relay_url: { __masked: true, hasValue: true } },
    ];
    for (const p of payloads) {
      const res = await POST(makeReq(p, 'POST', p.docId || 'global_apis'));
      expect(res.status).toBe(403);
    }
    expect(mockDocSet).toHaveBeenCalledTimes(0);
    expect(logAuditEvent).toHaveBeenCalledTimes(0);
  });

  it('normal admin clearFields behavior', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(normalAdminSession as any);
    const resUrl = await POST(makeReq({ clearFields: ['edi_relay_url'] }));
    expect(resUrl.status).toBe(403);
    const resSec = await POST(makeReq({ clearFields: ['edi_relay_hmac_secret'] }));
    expect(resSec.status).toBe(403);
    const resEnabled = await POST(makeReq({ clearFields: ['edi_relay_enabled'] }));
    expect(resEnabled.status).toBe(400);
    expect(mockDocSet).toHaveBeenCalledTimes(0);
  });

  it('regression: normal admin can edit tracking_enabled, but blocked on codef_', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(normalAdminSession as any);
    const res = await POST(makeReq({ tracking_enabled: true }));
    expect(res.status).toBe(200);
    expect(mockDocSet).toHaveBeenCalledTimes(1);
    const resCodef = await POST(makeReq({ codef_env: 'sandbox' }));
    expect(resCodef.status).toBe(403);
  });

  it('superAdmin edi_relay_enabled validation', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(superAdminSession as any);
    const okRes = await POST(makeReq({ edi_relay_enabled: true }));
    expect(okRes.status).toBe(200);
    expect(mockDocSet).toHaveBeenCalledWith(expect.objectContaining({ edi_relay_enabled: true }), { merge: true });
    expect(logAuditEvent).toHaveBeenCalledWith('SYSTEM_CONFIG_UPDATED', superAdminSession, expect.objectContaining({
      updatedFields: ['edi_relay_enabled'],
    }));

    for (const bad of ['true', 1, null]) {
      const res = await POST(makeReq({ edi_relay_enabled: bad }));
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toContain('INVALID_EDI_RELAY_ENABLED');
    }
  });

  it('superAdmin rejects all disallowed URL variations', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(superAdminSession as any);
    const badUrls = [
      'http://relay.example.com', 'ftp://x.com', 'javascript:alert(1)', '//relay.example.com',
      'https://127.0.0.1', 'https://10.0.0.5', 'https://192.168.1.1', 'https://172.16.0.1',
      'https://169.254.169.254', 'https://[::1]', 'https://[fd00::1]', 'https://localhost',
      'https://a.localhost', 'https://2130706433', 'https://0x7f.1', 'https://0177.0.0.1',
      'https://relay', 'https://relay.local', 'https://relay.internal',
      'https://user:pw@relay.example.com', 'https://relay.example.com/?a=1',
      'https://relay.example.com#x', 'https://x.com/' + 'a'.repeat(2048), 1234,
    ];
    for (const u of badUrls) {
      const res = await POST(makeReq({ edi_relay_url: u }));
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toContain('INVALID_EDI_RELAY_URL');
    }
    expect(mockDocSet).toHaveBeenCalledTimes(0);
  });

  it('superAdmin URL and secret edge cases, masked responses, and audit', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(superAdminSession as any);

    // allowed URLs
    for (const u of ['https://edi-relay.example.com', 'HTTPS://Relay.Example.COM:8443/v1', 'https://relay.example.com.']) {
      const res = await POST(makeReq({ edi_relay_url: u }));
      expect(res.status).toBe(200);
    }

    // secret length 513 -> 400
    const res513 = await POST(makeReq({ edi_relay_hmac_secret: 's'.repeat(513) }));
    expect(res513.status).toBe(400);

    // secret trimmed -> 200
    const resSec = await POST(makeReq({ edi_relay_hmac_secret: '  test-value-1  ' }));
    expect(resSec.status).toBe(200);
    expect(mockDocSet).toHaveBeenLastCalledWith(expect.objectContaining({ edi_relay_hmac_secret: 'test-value-1' }), { merge: true });

    // clearFields edi_relay_url -> 200
    const resClear = await POST(makeReq({ clearFields: ['edi_relay_url'] }));
    expect(resClear.status).toBe(200);

    // whitespace URL and secret -> skipped
    const resWs = await POST(makeReq({ edi_relay_url: '   ', edi_relay_hmac_secret: '   ' }));
    expect(resWs.status).toBe(200);
    const wsData = await resWs.json();
    expect(wsData.skippedFields).toContain('edi_relay_url');
    expect(wsData.skippedFields).toContain('edi_relay_hmac_secret');

    // GET masking check
    mockDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        edi_relay_enabled: true,
        edi_relay_url: 'https://edi-relay.example.com',
        edi_relay_hmac_secret: 'secret-xyz',
      }),
    });
    const getRes = await GET(makeReq(null, 'GET'));
    expect(getRes.status).toBe(200);
    const text = await getRes.text();
    expect(text).not.toContain('https://edi-relay.example.com');
    expect(text).not.toContain('secret-xyz');
    const json = JSON.parse(text);
    expect(json.edi_relay_enabled).toBe(true);
    expect(json.edi_relay_url).toEqual({ __masked: true, hasValue: true });
    expect(json.edi_relay_hmac_secret).toEqual({ __masked: true, hasValue: true });
  });
});
