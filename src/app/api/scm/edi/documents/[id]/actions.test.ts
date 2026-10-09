import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as getDocRoute } from './route';
import { POST as relinkRoute } from './relink/route';
import { POST as rejectRoute } from './reject/route';
import { POST as reopenRoute } from './reopen/route';
import * as authLib from '@/lib/api-auth';
import * as fbAdmin from '@/lib/firebase-admin';
import * as ediDocService from '@/services/scm/edi/ediDocumentService';
import { EdiServiceError } from '@/services/scm/edi/partnerService';

vi.mock('@/lib/api-auth');
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(), adminApp: {} }));
vi.mock('@/services/scm/edi/ediDocumentService');

describe('EDI Document Actions ([id] routes)', () => {
  const adminUser = { uid: 'u1', userData: { company_code: 'COMP_A', role: 'admin' }, status: 200 };
  const viewerUser = { uid: 'u2', userData: { company_code: 'COMP_A', role: 'viewer' }, status: 200 };

  beforeEach(() => {
    vi.clearAllMocks();
    (fbAdmin.getAdminDb as any).mockReturnValue({});
  });

  it('GET [id] returns 200 detail without raw payload, or 404', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (ediDocService.getDocument as any).mockResolvedValue({
      document: { doc_id: 'd1', status: 'DRAFTED' },
    });
    const req = new NextRequest('http://localhost/api/scm/edi/documents/d1');
    const res = await getDocRoute(req, { params: { id: 'd1' } });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.document.doc_id).toBe('d1');
    expect(data.document.text).toBeUndefined();

    (ediDocService.getDocument as any).mockRejectedValue(new EdiServiceError(404, 'DOCUMENT_NOT_FOUND'));
    const res404 = await getDocRoute(req, { params: { id: 'none' } });
    expect(res404.status).toBe(404);
  });

  it('POST [id]/relink returns 200 on success, 409 on invalid status', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (ediDocService.relinkDocument as any).mockResolvedValue({
      doc_id: 'd1', status: 'DRAFTED', unmapped_count: 0, lines: [],
    });
    const req = new NextRequest('http://localhost/api/scm/edi/documents/d1/relink', { method: 'POST' });
    const res = await relinkRoute(req, { params: { id: 'd1' } });
    expect(res.status).toBe(200);

    (ediDocService.relinkDocument as any).mockRejectedValue(new EdiServiceError(409, 'INVALID_STATUS'));
    const res409 = await relinkRoute(req, { params: { id: 'd1' } });
    expect(res409.status).toBe(409);
  });

  it('POST [id]/reject validates reason (400) and handles status (200 / 409)', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    const reqBad = new NextRequest('http://localhost/api/scm/edi/documents/d1/reject', {
      method: 'POST',
      body: JSON.stringify({ reason: '' }),
    });
    const resBad = await rejectRoute(reqBad, { params: { id: 'd1' } });
    expect(resBad.status).toBe(400);

    (ediDocService.rejectDocument as any).mockResolvedValue({ doc_id: 'd1', status: 'REJECTED' });
    const reqOk = new NextRequest('http://localhost/api/scm/edi/documents/d1/reject', {
      method: 'POST',
      body: JSON.stringify({ reason: 'duplicate order' }),
    });
    const resOk = await rejectRoute(reqOk, { params: { id: 'd1' } });
    expect(resOk.status).toBe(200);
  });

  it('POST [id]/reopen returns 200 on success, 409 on invalid status', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (ediDocService.reopenDocument as any).mockResolvedValue({ doc_id: 'd1', status: 'DRAFTED' });
    const req = new NextRequest('http://localhost/api/scm/edi/documents/d1/reopen', { method: 'POST' });
    const res = await reopenRoute(req, { params: { id: 'd1' } });
    expect(res.status).toBe(200);

    (ediDocService.reopenDocument as any).mockRejectedValue(new EdiServiceError(409, 'INVALID_STATUS'));
    const res409 = await reopenRoute(req, { params: { id: 'd1' } });
    expect(res409.status).toBe(409);
  });

  it('viewer role is rejected with 403 on all action routes', async () => {
    (authLib.verifyUser as any).mockResolvedValue(viewerUser);
    const reqGet = new NextRequest('http://localhost/api/scm/edi/documents/d1');
    expect((await getDocRoute(reqGet, { params: { id: 'd1' } })).status).toBe(403);

    const reqRelink = new NextRequest('http://localhost/api/scm/edi/documents/d1/relink', { method: 'POST' });
    expect((await relinkRoute(reqRelink, { params: { id: 'd1' } })).status).toBe(403);

    const reqReject = new NextRequest('http://localhost/api/scm/edi/documents/d1/reject', {
      method: 'POST', body: JSON.stringify({ reason: 'why' }),
    });
    expect((await rejectRoute(reqReject, { params: { id: 'd1' } })).status).toBe(403);

    const reqReopen = new NextRequest('http://localhost/api/scm/edi/documents/d1/reopen', { method: 'POST' });
    expect((await reopenRoute(reqReopen, { params: { id: 'd1' } })).status).toBe(403);
  });
});
