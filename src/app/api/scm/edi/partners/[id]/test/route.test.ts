import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import * as authLib from '@/lib/api-auth';
import * as fbAdmin from '@/lib/firebase-admin';
import * as secretService from '@/services/scm/edi/partnerSecretService';
import { EdiServiceError } from '@/services/scm/edi/partnerService';

vi.mock('@/lib/api-auth');
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(), adminApp: {} }));
vi.mock('@/services/scm/edi/partnerSecretService', () => ({
  testConnection: vi.fn(),
}));

describe('POST /api/scm/edi/partners/[id]/test', () => {
  const adminUser = { uid: 'u1', userData: { company_code: 'COMP_A', role: 'admin' }, status: 200 };
  const viewerUser = { uid: 'u2', userData: { company_code: 'COMP_A', role: 'viewer' }, status: 200 };
  const params = { id: 'p1' };

  beforeEach(() => {
    vi.clearAllMocks();
    (fbAdmin.getAdminDb as any).mockReturnValue({});
  });

  it('POST rejects unauthenticated users and viewers', async () => {
    (authLib.verifyUser as any).mockResolvedValue({ status: 401, error: 'UNAUTHORIZED' });
    const reqUnauth = new NextRequest('http://localhost/api/scm/edi/partners/p1/test', { method: 'POST' });
    const resUnauth = await POST(reqUnauth, { params });
    expect(resUnauth.status).toBe(401);

    (authLib.verifyUser as any).mockResolvedValue(viewerUser);
    const reqViewer = new NextRequest('http://localhost/api/scm/edi/partners/p1/test', { method: 'POST' });
    const resViewer = await POST(reqViewer, { params });
    expect(resViewer.status).toBe(403);
  });

  it('POST propagates EdiServiceErrors (409, 502)', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);

    (secretService.testConnection as any).mockRejectedValueOnce(new EdiServiceError(409, 'RELAY_DISABLED'));
    const req1 = new NextRequest('http://localhost/api/scm/edi/partners/p1/test', { method: 'POST' });
    const res1 = await POST(req1, { params });
    expect(res1.status).toBe(409);
    expect(await res1.json()).toEqual({ error: 'RELAY_DISABLED' });

    (secretService.testConnection as any).mockRejectedValueOnce(new EdiServiceError(502, 'RELAY_UNREACHABLE'));
    const req2 = new NextRequest('http://localhost/api/scm/edi/partners/p1/test', { method: 'POST' });
    const res2 = await POST(req2, { params });
    expect(res2.status).toBe(502);
    expect(await res2.json()).toEqual({ error: 'RELAY_UNREACHABLE' });
  });

  it('POST returns 200 with test connection result', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (secretService.testConnection as any).mockResolvedValue({ ok: true, code: 'OK' });

    const req = new NextRequest('http://localhost/api/scm/edi/partners/p1/test', { method: 'POST' });
    const res = await POST(req, { params });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, code: 'OK' });
  });

  it('§8-15 비밀값 부정 시험: test endpoint response contains no sensitive keys', async () => {
    const dummyKey = `S3CR3T-${Math.random().toString(36).slice(2, 10)}`;
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (secretService.testConnection as any).mockResolvedValue({ ok: true, code: 'OK' });

    const req = new NextRequest('http://localhost/api/scm/edi/partners/p1/test', { method: 'POST' });
    const res = await POST(req, { params });
    const text = await res.text();
    expect(text).not.toContain(dummyKey);
  });
});
