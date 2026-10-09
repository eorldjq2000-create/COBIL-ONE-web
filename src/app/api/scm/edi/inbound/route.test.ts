import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import * as authLib from '@/lib/api-auth';
import * as fbAdmin from '@/lib/firebase-admin';
import * as inboundService from '@/services/scm/edi/inboundService';
import { EdiServiceError } from '@/services/scm/edi/partnerService';

vi.mock('@/lib/api-auth');
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(), adminApp: {} }));
vi.mock('@/services/scm/edi/inboundService');

describe('POST /api/scm/edi/inbound', () => {
  const adminUser = { uid: 'u1', userData: { company_code: 'COMP_A', role: 'admin' }, status: 200 };
  const viewerUser = { uid: 'u2', userData: { company_code: 'COMP_A', role: 'viewer' }, status: 200 };

  beforeEach(() => {
    vi.clearAllMocks();
    (fbAdmin.getAdminDb as any).mockReturnValue({});
  });

  it('401 when unauthorized', async () => {
    (authLib.verifyUser as any).mockResolvedValue({ status: 401, error: 'UNAUTHORIZED' });
    const req = new NextRequest('http://localhost/api/scm/edi/inbound', { method: 'POST' });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('403 when viewer lacks W permission', async () => {
    (authLib.verifyUser as any).mockResolvedValue(viewerUser);
    const req = new NextRequest('http://localhost/api/scm/edi/inbound?partner_id=p1', {
      method: 'POST',
      body: Buffer.from('TEST'),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toBe('EDI_FORBIDDEN');
  });

  it('400 when partner_id is missing', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    const req = new NextRequest('http://localhost/api/scm/edi/inbound', {
      method: 'POST',
      body: Buffer.from('TEST'),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe('PARTNER_ID_REQUIRED');
  });

  it('201 on successful upload', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (inboundService.uploadInbound850 as any).mockResolvedValue({
      status: 201,
      documents: [{ doc_id: 'IN850_1', po_number: 'PO-1', status: 'DRAFTED', unmapped_count: 0 }],
    });
    const req = new NextRequest('http://localhost/api/scm/edi/inbound?partner_id=p1', {
      method: 'POST',
      body: Buffer.from('ISA*...'),
    });
    const res = await POST(req);
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.documents[0].status).toBe('DRAFTED');
  });

  it('409 on PO_RESENT_DIFFERENT', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (inboundService.uploadInbound850 as any).mockRejectedValue(
      new EdiServiceError(409, 'PO_RESENT_DIFFERENT', { documents: [] })
    );
    const req = new NextRequest('http://localhost/api/scm/edi/inbound?partner_id=p1', {
      method: 'POST',
      body: Buffer.from('ISA*...'),
    });
    const res = await POST(req);
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.error).toBe('PO_RESENT_DIFFERENT');
  });

  it('422 on PARSE_FAILED', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (inboundService.uploadInbound850 as any).mockRejectedValue(
      new EdiServiceError(422, 'PARSE_FAILED', { errors: [{ code: 'INVALID_DATE' }] })
    );
    const req = new NextRequest('http://localhost/api/scm/edi/inbound?partner_id=p1', {
      method: 'POST',
      body: Buffer.from('ISA*...'),
    });
    const res = await POST(req);
    expect(res.status).toBe(422);
    const data = await res.json();
    expect(data.error).toBe('PARSE_FAILED');
  });
});
