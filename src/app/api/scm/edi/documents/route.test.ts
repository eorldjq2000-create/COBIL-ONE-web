import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';
import * as authLib from '@/lib/api-auth';
import * as fbAdmin from '@/lib/firebase-admin';
import * as ediDocService from '@/services/scm/edi/ediDocumentService';
import { EdiServiceError } from '@/services/scm/edi/partnerService';

vi.mock('@/lib/api-auth');
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(), adminApp: {} }));
vi.mock('@/services/scm/edi/ediDocumentService');

describe('GET /api/scm/edi/documents', () => {
  const adminUser = { uid: 'u1', userData: { company_code: 'COMP_A', role: 'admin' }, status: 200 };
  const viewerUser = { uid: 'u2', userData: { company_code: 'COMP_A', role: 'viewer' }, status: 200 };

  beforeEach(() => {
    vi.clearAllMocks();
    (fbAdmin.getAdminDb as any).mockReturnValue({});
  });

  it('401 when unauthorized', async () => {
    (authLib.verifyUser as any).mockResolvedValue({ status: 401, error: 'UNAUTHORIZED' });
    const req = new NextRequest('http://localhost/api/scm/edi/documents');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('403 when viewer lacks V permission', async () => {
    (authLib.verifyUser as any).mockResolvedValue(viewerUser);
    const req = new NextRequest('http://localhost/api/scm/edi/documents');
    const res = await GET(req);
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toBe('EDI_FORBIDDEN');
  });

  it('200 list documents with query parameters', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (ediDocService.listDocuments as any).mockResolvedValue({
      documents: [{ doc_id: 'd1', status: 'DRAFTED' }],
      next_cursor: null,
    });
    const req = new NextRequest('http://localhost/api/scm/edi/documents?direction=IN&status=DRAFTED');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.documents.length).toBe(1);
  });

  it('400 on unsupported filter combinations', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (ediDocService.listDocuments as any).mockRejectedValue(
      new EdiServiceError(400, 'FILTER_NOT_SUPPORTED')
    );
    const req = new NextRequest('http://localhost/api/scm/edi/documents?invalid=1');
    const res = await GET(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe('FILTER_NOT_SUPPORTED');
  });
});
