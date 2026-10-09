import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as previewRoute } from './preview/route';
import { POST as outboundRoute } from './route';
import * as apiAuth from '@/lib/api-auth';
import * as outboundService from '@/services/scm/edi/outboundService';
import { EdiServiceError } from '@/services/scm/edi/partnerService';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({})),
}));

vi.mock('@/services/scm/edi/ediPermissions', () => ({
  canEdiShip: vi.fn(async (actor: any) => actor?.userData?.role !== 'viewer'),
}));

vi.mock('@/services/scm/edi/outboundService', () => ({
  previewAsn: vi.fn(),
  generateAsn: vi.fn(),
}));

describe('outbound routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const authAdmin = { status: 200, userData: { company_code: 'COMP_A', role: 'admin' }, uid: 'u_admin' };
  const authViewer = { status: 200, userData: { company_code: 'COMP_A', role: 'viewer' }, uid: 'u_viewer' };

  it('preview route rejects 401 on unauthenticated', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValueOnce({ status: 401, error: 'UNAUTHORIZED' } as any);
    const req = new NextRequest('http://localhost/api/scm/edi/outbound/preview', { method: 'POST', body: JSON.stringify({}) });
    const res = await previewRoute(req);
    expect(res.status).toBe(401);
  });

  it('preview route rejects 403 on viewer', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValueOnce(authViewer as any);
    const req = new NextRequest('http://localhost/api/scm/edi/outbound/preview', { method: 'POST', body: JSON.stringify({}) });
    const res = await previewRoute(req);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('EDI_FORBIDDEN');
  });

  it('preview route rejects 400 when shipment_id missing', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValueOnce(authAdmin as any);
    const req = new NextRequest('http://localhost/api/scm/edi/outbound/preview', { method: 'POST', body: JSON.stringify({}) });
    const res = await previewRoute(req);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('SHIPMENT_ID_REQUIRED');
  });

  it('preview route returns 200 with preview result', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValueOnce(authAdmin as any);
    vi.mocked(outboundService.previewAsn).mockResolvedValueOnce({
      shipment_id: 'sh_01', partner_id: 'p1', lines: [], missing: [], can_generate: true, plan_hash: 'hash1',
    } as any);
    const req = new NextRequest('http://localhost/api/scm/edi/outbound/preview', {
      method: 'POST', body: JSON.stringify({ shipment_id: 'sh_01' }),
    });
    const res = await previewRoute(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.can_generate).toBe(true);
    expect(data.plan_hash).toBe('hash1');
  });

  it('outbound route rejects 400 when Idempotency-Key header is missing or invalid', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue(authAdmin as any);
    const req1 = new NextRequest('http://localhost/api/scm/edi/outbound', {
      method: 'POST', body: JSON.stringify({ shipment_id: 'sh_01', plan_hash: 'h1' }),
    });
    const res1 = await outboundRoute(req1);
    expect(res1.status).toBe(400);
    expect((await res1.json()).error).toBe('IDEMPOTENCY_KEY_REQUIRED');

    const req2 = new NextRequest('http://localhost/api/scm/edi/outbound', {
      method: 'POST', headers: { 'Idempotency-Key': 'invalid/key' }, body: JSON.stringify({ shipment_id: 'sh_01', plan_hash: 'h1' }),
    });
    const res2 = await outboundRoute(req2);
    expect(res2.status).toBe(400);
    expect((await res2.json()).error).toBe('INVALID_IDEMPOTENCY_KEY');
  });

  it('outbound route rejects 403 on viewer', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValueOnce(authViewer as any);
    const req = new NextRequest('http://localhost/api/scm/edi/outbound', {
      method: 'POST', headers: { 'Idempotency-Key': 'key_1' }, body: JSON.stringify({ shipment_id: 'sh_01', plan_hash: 'h1' }),
    });
    const res = await outboundRoute(req);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('EDI_FORBIDDEN');
  });

  it('outbound route rejects 400 when shipment_id or plan_hash is missing', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue(authAdmin as any);
    const req1 = new NextRequest('http://localhost/api/scm/edi/outbound', {
      method: 'POST', headers: { 'Idempotency-Key': 'key_1' }, body: JSON.stringify({ plan_hash: 'h1' }),
    });
    const res1 = await outboundRoute(req1);
    expect(res1.status).toBe(400);
    expect((await res1.json()).error).toBe('SHIPMENT_ID_REQUIRED');

    const req2 = new NextRequest('http://localhost/api/scm/edi/outbound', {
      method: 'POST', headers: { 'Idempotency-Key': 'key_1' }, body: JSON.stringify({ shipment_id: 'sh_1' }),
    });
    const res2 = await outboundRoute(req2);
    expect(res2.status).toBe(400);
    expect((await res2.json()).error).toBe('PLAN_HASH_REQUIRED');
  });

  it('outbound route returns 201 on successful ASN generation', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValueOnce(authAdmin as any);
    vi.mocked(outboundService.generateAsn).mockResolvedValueOnce({
      doc_id: 'OUT856_sh_01', control_no: { isa: '000000001', gs: '1', st: '0001' }, preview_text: 'ISA*00...',
    });
    const req = new NextRequest('http://localhost/api/scm/edi/outbound', {
      method: 'POST', headers: { 'Idempotency-Key': 'key_1' }, body: JSON.stringify({ shipment_id: 'sh_01', plan_hash: 'h1' }),
    });
    const res = await outboundRoute(req);
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.doc_id).toBe('OUT856_sh_01');
    expect(data.control_no.isa).toBe('000000001');
  });

  it('outbound route forwards EdiServiceError status and details', async () => {
    vi.spyOn(apiAuth, 'verifyUser').mockResolvedValue(authAdmin as any);

    vi.mocked(outboundService.generateAsn).mockRejectedValueOnce(
      new EdiServiceError(409, 'ASN_BLOCKED', { missing: ['TRACKING_MISSING'] })
    );
    const req1 = new NextRequest('http://localhost/api/scm/edi/outbound', {
      method: 'POST', headers: { 'Idempotency-Key': 'key_1' }, body: JSON.stringify({ shipment_id: 'sh_01', plan_hash: 'h1' }),
    });
    const res1 = await outboundRoute(req1);
    expect(res1.status).toBe(409);
    const d1 = await res1.json();
    expect(d1.error).toBe('ASN_BLOCKED');
    expect(d1.missing).toEqual(['TRACKING_MISSING']);

    vi.mocked(outboundService.generateAsn).mockRejectedValueOnce(
      new EdiServiceError(409, 'PREVIEW_STALE')
    );
    const req2 = new NextRequest('http://localhost/api/scm/edi/outbound', {
      method: 'POST', headers: { 'Idempotency-Key': 'key_2' }, body: JSON.stringify({ shipment_id: 'sh_01', plan_hash: 'h1' }),
    });
    const res2 = await outboundRoute(req2);
    expect(res2.status).toBe(409);
    expect((await res2.json()).error).toBe('PREVIEW_STALE');
  });
});
