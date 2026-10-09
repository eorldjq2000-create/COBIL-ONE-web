import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { PUT, DELETE } from './route';
import * as authLib from '@/lib/api-auth';
import * as fbAdmin from '@/lib/firebase-admin';
import * as itemMapService from '@/services/scm/edi/itemMapService';
import { EdiServiceError } from '@/services/scm/edi/partnerService';

vi.mock('@/lib/api-auth');
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(), adminApp: {} }));
vi.mock('@/services/scm/edi/itemMapService');

describe('PUT & DELETE /api/scm/edi/partners/[id]/item-map/[sku]', () => {
  const adminUser = { uid: 'u1', userData: { company_code: 'COMP_A', role: 'admin' }, status: 200 };
  const viewerUser = { uid: 'u2', userData: { company_code: 'COMP_A', role: 'viewer' }, status: 200 };

  beforeEach(() => {
    vi.clearAllMocks();
    (fbAdmin.getAdminDb as any).mockReturnValue({});
  });

  it('rejects PUT from viewer with 403', async () => {
    (authLib.verifyUser as any).mockResolvedValue(viewerUser);
    const req = new NextRequest('http://localhost/api/scm/edi/partners/p1/item-map/SKU-1', {
      method: 'PUT',
      body: JSON.stringify({ item_id: 'it_1' }),
    });
    const res = await PUT(req, { params: { id: 'p1', sku: 'SKU-1' } });
    expect(res.status).toBe(403);
  });

  it('rejects PUT payload >16KB with 413', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    const req = new NextRequest('http://localhost/api/scm/edi/partners/p1/item-map/SKU-1', {
      method: 'PUT',
      body: JSON.stringify({ item_id: 'it_1', pad: 'X'.repeat(17000) }),
    });
    const res = await PUT(req, { params: { id: 'p1', sku: 'SKU-1' } });
    expect(res.status).toBe(413);
  });

  it('rejects PUT invalid JSON with 400', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    const req = new NextRequest('http://localhost/api/scm/edi/partners/p1/item-map/SKU-1', {
      method: 'PUT',
      body: 'invalid-json',
    });
    const res = await PUT(req, { params: { id: 'p1', sku: 'SKU-1' } });
    expect(res.status).toBe(400);
  });

  it('returns 200/201 on valid PUT', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (itemMapService.putItemMapLine as any).mockResolvedValue({
      status: 201,
      body: { partner_sku: 'SKU-1', item_id: 'it_1', sku_code: 'S1', uom: 'EA', active: true },
    });
    const req = new NextRequest('http://localhost/api/scm/edi/partners/p1/item-map/SKU-1', {
      method: 'PUT',
      body: JSON.stringify({ item_id: 'it_1' }),
    });
    const res = await PUT(req, { params: Promise.resolve({ id: 'p1', sku: 'SKU-1' }) });
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.partner_sku).toBe('SKU-1');
  });

  it('rejects DELETE from viewer with 403', async () => {
    (authLib.verifyUser as any).mockResolvedValue(viewerUser);
    const req = new NextRequest('http://localhost/api/scm/edi/partners/p1/item-map/SKU-1', { method: 'DELETE' });
    const res = await DELETE(req, { params: { id: 'p1', sku: 'SKU-1' } });
    expect(res.status).toBe(403);
  });

  it('returns 404 when DELETE target not found', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (itemMapService.deleteItemMapLine as any).mockRejectedValue(new EdiServiceError(404, 'ITEM_NOT_FOUND'));
    const req = new NextRequest('http://localhost/api/scm/edi/partners/p1/item-map/SKU-1', { method: 'DELETE' });
    const res = await DELETE(req, { params: { id: 'p1', sku: 'SKU-1' } });
    expect(res.status).toBe(404);
  });

  it('returns 200 on successful DELETE', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (itemMapService.deleteItemMapLine as any).mockResolvedValue({ ok: true });
    const req = new NextRequest('http://localhost/api/scm/edi/partners/p1/item-map/SKU-1', { method: 'DELETE' });
    const res = await DELETE(req, { params: { id: 'p1', sku: 'SKU-1' } });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
  });
});
