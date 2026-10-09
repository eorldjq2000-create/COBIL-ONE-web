import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { PUT, DELETE } from './route';
import * as authLib from '@/lib/api-auth';
import * as fbAdmin from '@/lib/firebase-admin';
import * as secretService from '@/services/scm/edi/partnerSecretService';

vi.mock('@/lib/api-auth');
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(), adminApp: {} }));
vi.mock('@/services/scm/edi/partnerSecretService', () => ({
  putSecret: vi.fn(),
  deleteSecret: vi.fn(),
}));

describe('PUT, DELETE /api/scm/edi/partners/[id]/secret', () => {
  const adminUser = { uid: 'u1', userData: { company_code: 'COMP_A', role: 'admin' }, status: 200 };
  const viewerUser = { uid: 'u2', userData: { company_code: 'COMP_A', role: 'viewer' }, status: 200 };
  const params = { id: 'p1' };

  beforeEach(() => {
    vi.clearAllMocks();
    (fbAdmin.getAdminDb as any).mockReturnValue({});
  });

  it('PUT enforces authentication and role permissions', async () => {
    (authLib.verifyUser as any).mockResolvedValue({ status: 401, error: 'UNAUTHORIZED' });
    const reqUnauth = new NextRequest('http://localhost/api/scm/edi/partners/p1/secret', {
      method: 'PUT',
      body: JSON.stringify({ kind: 'password', value: 'secret' }),
    });
    const resUnauth = await PUT(reqUnauth, { params });
    expect(resUnauth.status).toBe(401);

    (authLib.verifyUser as any).mockResolvedValue(viewerUser);
    const reqViewer = new NextRequest('http://localhost/api/scm/edi/partners/p1/secret', {
      method: 'PUT',
      body: JSON.stringify({ kind: 'password', value: 'secret' }),
    });
    const resViewer = await PUT(reqViewer, { params });
    expect(resViewer.status).toBe(403);
  });

  it('PUT validates payload size (413) and input shape (400)', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);

    const largePayload = 'a'.repeat(17000);
    const reqLarge = new NextRequest('http://localhost/api/scm/edi/partners/p1/secret', {
      method: 'PUT',
      body: largePayload,
    });
    const resLarge = await PUT(reqLarge, { params });
    expect(resLarge.status).toBe(413);

    const reqBad = new NextRequest('http://localhost/api/scm/edi/partners/p1/secret', {
      method: 'PUT',
      body: JSON.stringify({ kind: 'unknown', value: 'secret' }),
    });
    const resBad = await PUT(reqBad, { params });
    expect(resBad.status).toBe(400);
  });

  it('PUT updates secret and never returns secret value', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (secretService.putSecret as any).mockResolvedValue({ has_secret: true, secret_set_at: 1000 });

    const req = new NextRequest('http://localhost/api/scm/edi/partners/p1/secret', {
      method: 'PUT',
      body: JSON.stringify({ kind: 'password', value: 'mypassword' }),
    });
    const res = await PUT(req, { params });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ has_secret: true, secret_set_at: 1000 });
    expect(body.value).toBeUndefined();
  });

  it('DELETE verifies permissions and returns paused state', async () => {
    (authLib.verifyUser as any).mockResolvedValue(viewerUser);
    const reqViewer = new NextRequest('http://localhost/api/scm/edi/partners/p1/secret', { method: 'DELETE' });
    const resViewer = await DELETE(reqViewer, { params });
    expect(resViewer.status).toBe(403);

    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (secretService.deleteSecret as any).mockResolvedValue({ has_secret: false, paused: true });
    const reqAdmin = new NextRequest('http://localhost/api/scm/edi/partners/p1/secret', { method: 'DELETE' });
    const resAdmin = await DELETE(reqAdmin, { params });
    expect(resAdmin.status).toBe(200);
    expect(await resAdmin.json()).toEqual({ has_secret: false, paused: true });
  });

  it('§8-15 비밀값 부정 시험: secret string does not appear in response, console, or error', async () => {
    const secretStr = `S3CR3T-${Math.random().toString(36).slice(2, 10)}`;
    const logSpy = vi.spyOn(console, 'log');
    const infoSpy = vi.spyOn(console, 'info');
    const warnSpy = vi.spyOn(console, 'warn');
    const errSpy = vi.spyOn(console, 'error');

    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (secretService.putSecret as any).mockResolvedValue({ has_secret: true, secret_set_at: 5000 });

    const req = new NextRequest('http://localhost/api/scm/edi/partners/p1/secret', {
      method: 'PUT',
      body: JSON.stringify({ kind: 'password', value: secretStr }),
    });
    const res = await PUT(req, { params });
    const resText = await res.text();

    expect(resText).not.toContain(secretStr);
    for (const spy of [logSpy, infoSpy, warnSpy, errSpy]) {
      for (const call of spy.mock.calls) {
        expect(JSON.stringify(call)).not.toContain(secretStr);
      }
    }
  });
});
