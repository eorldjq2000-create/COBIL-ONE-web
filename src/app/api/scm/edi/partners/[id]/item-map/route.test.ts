import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';
import * as authLib from '@/lib/api-auth';
import * as fbAdmin from '@/lib/firebase-admin';
import * as itemMapService from '@/services/scm/edi/itemMapService';
import { EdiServiceError } from '@/services/scm/edi/partnerService';

vi.mock('@/lib/api-auth');
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(), adminApp: {} }));
vi.mock('@/services/scm/edi/itemMapService');

describe('GET /api/scm/edi/partners/[id]/item-map', () => {
  const adminUser = { uid: 'u1', userData: { company_code: 'COMP_A', role: 'admin' }, status: 200 };
  const viewerUser = { uid: 'u2', userData: { company_code: 'COMP_A', role: 'viewer' }, status: 200 };

  beforeEach(() => {
    vi.clearAllMocks();
    (fbAdmin.getAdminDb as any).mockReturnValue({});
  });

  it('rejects unauthenticated request with 401', async () => {
    (authLib.verifyUser as any).mockResolvedValue({ status: 401, error: 'UNAUTHORIZED' });
    const req = new NextRequest('http://localhost/api/scm/edi/partners/p1/item-map');
    const res = await GET(req, { params: { id: 'p1' } });
    expect(res.status).toBe(401);
  });

  it('rejects viewer role with 403 EDI_FORBIDDEN', async () => {
    (authLib.verifyUser as any).mockResolvedValue(viewerUser);
    const req = new NextRequest('http://localhost/api/scm/edi/partners/p1/item-map');
    const res = await GET(req, { params: { id: 'p1' } });
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toBe('EDI_FORBIDDEN');
  });

  it('returns 404 when partner is not found or isolated', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (itemMapService.listItemMap as any).mockRejectedValue(new EdiServiceError(404, 'PARTNER_NOT_FOUND'));
    const req = new NextRequest('http://localhost/api/scm/edi/partners/p_none/item-map');
    const res = await GET(req, { params: { id: 'p_none' } });
    expect(res.status).toBe(404);
    const data = await res.json();
    expect(data.error).toBe('PARTNER_NOT_FOUND');
  });

  it('returns 200 with item_map on success', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (itemMapService.listItemMap as any).mockResolvedValue({
      item_map: [{ partner_sku: 'SKU1', item_id: 'it1', sku_code: 'S1', uom: 'EA', active: true }],
    });
    const req = new NextRequest('http://localhost/api/scm/edi/partners/p1/item-map');
    const res = await GET(req, { params: Promise.resolve({ id: 'p1' }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.item_map.length).toBe(1);
    expect(data.item_map[0].partner_sku).toBe('SKU1');
  });
});
