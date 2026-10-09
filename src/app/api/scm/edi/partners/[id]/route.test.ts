import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, PATCH, DELETE } from './route';
import * as authLib from '@/lib/api-auth';
import * as fbAdmin from '@/lib/firebase-admin';
import * as partnerService from '@/services/scm/edi/partnerService';
import { PartnerStatusTransitionError } from '@/lib/scm/edi/partnerStatus';

vi.mock('@/lib/api-auth');
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(), adminApp: {} }));
vi.mock('@/services/scm/edi/partnerService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/scm/edi/partnerService')>();
  return {
    ...actual,
    getPartner: vi.fn(),
    updatePartner: vi.fn(),
    archivePartner: vi.fn(),
  };
});

describe('GET, PATCH, DELETE /api/scm/edi/partners/[id]', () => {
  const adminUser = { uid: 'u1', userData: { company_code: 'COMP_A', role: 'admin' }, status: 200 };
  const viewerUser = { uid: 'u2', userData: { company_code: 'COMP_A', role: 'viewer' }, status: 200 };
  const params = { id: 'part-1' };

  beforeEach(() => {
    vi.clearAllMocks();
    (fbAdmin.getAdminDb as any).mockReturnValue({});
  });

  it('GET returns 200 on success and 403 for viewer', async () => {
    (authLib.verifyUser as any).mockResolvedValue(viewerUser);
    const reqForbidden = new NextRequest('http://localhost/api/scm/edi/partners/part-1', { method: 'GET' });
    const resForbidden = await GET(reqForbidden, { params });
    expect(resForbidden.status).toBe(403);

    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (partnerService.getPartner as any).mockResolvedValue({ partner: { id: 'part-1' } });
    const reqOk = new NextRequest('http://localhost/api/scm/edi/partners/part-1', { method: 'GET' });
    const resOk = await GET(reqOk, { params });
    expect(resOk.status).toBe(200);
    expect((await resOk.json()).partner.id).toBe('part-1');
  });

  it('PATCH updates partner with 200 on valid input', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (partnerService.updatePartner as any).mockResolvedValue({ rev: 2 });
    const reqOk = new NextRequest('http://localhost/api/scm/edi/partners/part-1', {
      method: 'PATCH',
      body: JSON.stringify({ rev: 1, action: 'TO_TEST' }),
    });
    const resOk = await PATCH(reqOk, { params });
    expect(resOk.status).toBe(200);
    expect((await resOk.json()).rev).toBe(2);
  });

  it('PATCH handles rev conflict with 409', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (partnerService.updatePartner as any).mockRejectedValue(
      new partnerService.EdiServiceError(409, 'REV_CONFLICT', { rev: 3 })
    );
    const reqConflict = new NextRequest('http://localhost/api/scm/edi/partners/part-1', {
      method: 'PATCH',
      body: JSON.stringify({ rev: 1 }),
    });
    const resConflict = await PATCH(reqConflict, { params });
    expect(resConflict.status).toBe(409);
    expect((await resConflict.json()).error).toBe('REV_CONFLICT');
  });

  it('PATCH handles transition error with 409', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (partnerService.updatePartner as any).mockRejectedValue(
      new PartnerStatusTransitionError('TEST_REQUIRED', 'Test needed')
    );
    const reqTrans = new NextRequest('http://localhost/api/scm/edi/partners/part-1', {
      method: 'PATCH',
      body: JSON.stringify({ rev: 1, action: 'TO_TEST' }),
    });
    const resTrans = await PATCH(reqTrans, { params });
    expect(resTrans.status).toBe(409);
    expect((await resTrans.json()).error).toBe('TEST_REQUIRED');
  });

  it('PATCH rejects payload > 16KB with 413 and invalid JSON with 400', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    const reqLarge = new NextRequest('http://localhost/api/scm/edi/partners/part-1', {
      method: 'PATCH',
      body: JSON.stringify({ pad: 'X'.repeat(17000) }),
    });
    expect((await PATCH(reqLarge, { params })).status).toBe(413);

    const reqBad = new NextRequest('http://localhost/api/scm/edi/partners/part-1', {
      method: 'PATCH',
      body: '{bad',
    });
    expect((await PATCH(reqBad, { params })).status).toBe(400);
  });

  it('DELETE archives partner with rev check and rejects missing rev with 400', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    const reqNoRev = new NextRequest('http://localhost/api/scm/edi/partners/part-1', {
      method: 'DELETE',
      body: JSON.stringify({}),
    });
    const resNoRev = await DELETE(reqNoRev, { params });
    expect(resNoRev.status).toBe(400);
  });

  it('DELETE handles LIVE status conflict with 409', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (partnerService.archivePartner as any).mockRejectedValue(
      new partnerService.EdiServiceError(409, 'PARTNER_LIVE')
    );
    const reqLive = new NextRequest('http://localhost/api/scm/edi/partners/part-1', {
      method: 'DELETE',
      body: JSON.stringify({ rev: 1 }),
    });
    const resLive = await DELETE(reqLive, { params });
    expect(resLive.status).toBe(409);
  });

  it('DELETE archives partner successfully returning rev with 200', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (partnerService.archivePartner as any).mockResolvedValue({ rev: 2 });
    const reqOk = new NextRequest('http://localhost/api/scm/edi/partners/part-1', {
      method: 'DELETE',
      body: JSON.stringify({ rev: 1 }),
    });
    const resOk = await DELETE(reqOk, { params });
    expect(resOk.status).toBe(200);
    expect((await resOk.json()).rev).toBe(2);
  });
});
