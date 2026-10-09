import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST, GET } from './route';
import * as authLib from '@/lib/api-auth';
import * as fbAdmin from '@/lib/firebase-admin';
import * as partnerService from '@/services/scm/edi/partnerService';

vi.mock('@/lib/api-auth');
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(), adminApp: {} }));
vi.mock('@/services/scm/edi/partnerService');

describe('POST & GET /api/scm/edi/partners', () => {
  const adminUser = { uid: 'u1', userData: { company_code: 'COMP_A', role: 'admin' }, status: 200 };
  const viewerUser = { uid: 'u2', userData: { company_code: 'COMP_A', role: 'viewer' }, status: 200 };

  beforeEach(() => {
    vi.clearAllMocks();
    (fbAdmin.getAdminDb as any).mockReturnValue({});
  });

  it('rejects POST with 403 EDI_FORBIDDEN when user lacks S permission', async () => {
    (authLib.verifyUser as any).mockResolvedValue(viewerUser);
    const req = new NextRequest('http://localhost/api/scm/edi/partners', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'key-1' },
      body: JSON.stringify({ client_id: 'c1' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toBe('EDI_FORBIDDEN');
  });

  it('rejects POST without Idempotency-Key with 400', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    const req = new NextRequest('http://localhost/api/scm/edi/partners', {
      method: 'POST',
      body: JSON.stringify({ client_id: 'c1' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe('IDEMPOTENCY_KEY_REQUIRED');
  });

  it('rejects POST body exceeding 16KB with 413 PAYLOAD_TOO_LARGE', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    const large = 'A'.repeat(17000);
    const req = new NextRequest('http://localhost/api/scm/edi/partners', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'key-1' },
      body: JSON.stringify({ padding: large }),
    });
    const res = await POST(req);
    expect(res.status).toBe(413);
    const data = await res.json();
    expect(data.error).toBe('PAYLOAD_TOO_LARGE');
  });

  it('rejects non-JSON POST body with 400 INVALID_JSON', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    const req = new NextRequest('http://localhost/api/scm/edi/partners', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'key-1' },
      body: '{not_json',
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe('INVALID_JSON');
  });

  it('successfully creates partner with 201 on valid input and S role', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (partnerService.createPartner as any).mockResolvedValue({
      status: 201,
      body: { partner_id: 'part_123' },
    });
    const validBody = {
      client_id: 'c1',
      transport: 'PORTAL',
      sender_id: 'US',
      receiver_id: 'THEM',
      format: 'X12_004010',
    };
    const req = new NextRequest('http://localhost/api/scm/edi/partners', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'key-1' },
      body: JSON.stringify(validBody),
    });
    const res = await POST(req);
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.partner_id).toBe('part_123');
  });

  it('lists partners on GET with V permission and rejects viewer with 403', async () => {
    (authLib.verifyUser as any).mockResolvedValue(viewerUser);
    const reqForbidden = new NextRequest('http://localhost/api/scm/edi/partners', { method: 'GET' });
    const resForbidden = await GET(reqForbidden);
    expect(resForbidden.status).toBe(403);

    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (partnerService.listPartners as any).mockResolvedValue({ partners: [] });
    const reqOk = new NextRequest('http://localhost/api/scm/edi/partners', { method: 'GET' });
    const resOk = await GET(reqOk);
    expect(resOk.status).toBe(200);
  });
});
