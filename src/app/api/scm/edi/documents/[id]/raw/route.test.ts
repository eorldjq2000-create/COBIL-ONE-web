import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, DELETE } from './route';
import * as apiAuth from '@/lib/api-auth';
import * as ediRawService from '@/services/scm/edi/ediRawService';
import { EdiServiceError } from '@/services/scm/edi/partnerService';
import { isAccessLoggedPath, isServerDownload } from '@/lib/audit/accessLogScope';
import { API_ROUTE_MODULES } from '@/lib/subscription/apiModuleGate';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({})),
}));

vi.mock('@/services/scm/edi/ediPermissions', () => ({
  canEdiConfirm: vi.fn(async (actor: any) => actor?.userData?.role !== 'viewer'),
  canEdiShip: vi.fn(async (actor: any) => actor?.userData?.role !== 'viewer'),
  canEdiSettings: vi.fn((userData: any) => userData?.role === 'master' || userData?.role === 'admin'),
}));

vi.mock('@/services/scm/edi/ediRawService', () => ({
  downloadRaw: vi.fn(),
  deleteRaw: vi.fn(),
}));

describe('documents/[id]/raw route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const authAdmin = { status: 200, userData: { company_code: 'COMP_A', role: 'admin' }, uid: 'u_admin' };
  const authViewer = { status: 200, userData: { company_code: 'COMP_A', role: 'viewer' }, uid: 'u_viewer' };
  const authUser = { status: 200, userData: { company_code: 'COMP_A', role: 'user' }, uid: 'u_user' };

  it('GET returns 401 when unauthorized', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValueOnce({ status: 401, error: 'UNAUTHORIZED' } as any);
    const req = new NextRequest('http://localhost/api/scm/edi/documents/doc_1/raw');
    const res = await GET(req, { params: { id: 'doc_1' } });
    expect(res.status).toBe(401);
  });

  it('GET returns 403 when viewer', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValueOnce(authViewer as any);
    const req = new NextRequest('http://localhost/api/scm/edi/documents/doc_1/raw');
    const res = await GET(req, { params: { id: 'doc_1' } });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('EDI_FORBIDDEN');
  });

  it('GET returns 200 and text/plain with raw content on success', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValueOnce(authAdmin as any);
    vi.mocked(ediRawService.downloadRaw).mockResolvedValueOnce({ text: 'ISA*00*RAW_CONTENT~', filename: 'doc_1.edi' });
    const req = new NextRequest('http://localhost/api/scm/edi/documents/doc_1/raw');
    const res = await GET(req, { params: { id: 'doc_1' } });
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/plain');
    expect(await res.text()).toBe('ISA*00*RAW_CONTENT~');
  });

  it('GET forwards EdiServiceError like 404 or 410', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue(authAdmin as any);
    vi.mocked(ediRawService.downloadRaw).mockRejectedValueOnce(new EdiServiceError(404, 'DOCUMENT_NOT_FOUND'));
    const res1 = await GET(new NextRequest('http://localhost/api/scm/edi/documents/doc_1/raw'), { params: { id: 'doc_1' } });
    expect(res1.status).toBe(404);

    vi.mocked(ediRawService.downloadRaw).mockRejectedValueOnce(new EdiServiceError(410, 'RAW_PURGED'));
    const res2 = await GET(new NextRequest('http://localhost/api/scm/edi/documents/doc_1/raw'), { params: { id: 'doc_1' } });
    expect(res2.status).toBe(410);
  });

  it('DELETE returns 401 when unauthorized and 403 when not settings role', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValueOnce({ status: 401, error: 'UNAUTHORIZED' } as any);
    const res1 = await DELETE(new NextRequest('http://localhost/api/scm/edi/documents/doc_1/raw', { method: 'DELETE' }), { params: { id: 'doc_1' } });
    expect(res1.status).toBe(401);

    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValueOnce(authUser as any);
    const res2 = await DELETE(new NextRequest('http://localhost/api/scm/edi/documents/doc_1/raw', { method: 'DELETE' }), { params: { id: 'doc_1' } });
    expect(res2.status).toBe(403);
    expect((await res2.json()).error).toBe('EDI_FORBIDDEN');
  });

  it('DELETE rejects 400 when reason is missing, empty or >200 chars', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue(authAdmin as any);
    const resEmpty = await DELETE(
      new NextRequest('http://localhost/api/scm/edi/documents/doc_1/raw', { method: 'DELETE', body: JSON.stringify({ reason: '' }) }),
      { params: { id: 'doc_1' } }
    );
    expect(resEmpty.status).toBe(400);
    expect((await resEmpty.json()).error).toBe('INVALID_REASON');

    const resLong = await DELETE(
      new NextRequest('http://localhost/api/scm/edi/documents/doc_1/raw', { method: 'DELETE', body: JSON.stringify({ reason: 'A'.repeat(201) }) }),
      { params: { id: 'doc_1' } }
    );
    expect(resLong.status).toBe(400);
  });

  it('DELETE returns 200 on success and forwards service errors', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue(authAdmin as any);
    vi.mocked(ediRawService.deleteRaw).mockResolvedValueOnce({ success: true, doc_id: 'doc_1' });
    const resOk = await DELETE(
      new NextRequest('http://localhost/api/scm/edi/documents/doc_1/raw', { method: 'DELETE', body: JSON.stringify({ reason: '개인정보 보호' }) }),
      { params: { id: 'doc_1' } }
    );
    expect(resOk.status).toBe(200);
    expect((await resOk.json()).success).toBe(true);

    vi.mocked(ediRawService.deleteRaw).mockRejectedValueOnce(new EdiServiceError(409, 'INVALID_STATUS'));
    const resInvalid = await DELETE(
      new NextRequest('http://localhost/api/scm/edi/documents/doc_1/raw', { method: 'DELETE', body: JSON.stringify({ reason: '개인정보 보호' }) }),
      { params: { id: 'doc_1' } }
    );
    expect(resInvalid.status).toBe(409);
  });

  it('accessLogScope and apiModuleGate register the new routes (§8-15)', () => {
    expect(isAccessLoggedPath('/api/scm/edi/documents')).toBe(true);
    expect(isAccessLoggedPath('/api/scm/edi')).toBe(true);
    expect(isServerDownload('GET', '/api/scm/edi/documents/OUT856_abc/raw')).toBe(true);
    expect(isServerDownload('POST', '/api/scm/edi/documents/OUT856_abc/raw')).toBe(false);

    expect(API_ROUTE_MODULES['/api/scm/edi']).toEqual(['sales', 'scm']);
  });
});
