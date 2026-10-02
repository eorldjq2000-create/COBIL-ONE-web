import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  bomSet: vi.fn(),
  bomUpdate: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST, PUT } from './route';

describe('BOM API /api/production/bom', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
    const bomDoc = { id: 'BOM-123', set: mocks.bomSet, update: mocks.bomUpdate };
    const docMock = vi.fn(() => ({
      collection: vi.fn(() => ({ doc: vi.fn(() => bomDoc) })),
    }));
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({ doc: docMock })),
    });
  });

  const authUser = () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-1', userData: { company_code: 'COMP-A' }
    });
  };

  describe('POST /api/production/bom', () => {
    it('rejects unauthenticated requests with 401', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
      const res = await POST(new NextRequest('http://localhost:3000/api/production/bom', {
        method: 'POST', body: JSON.stringify({ product_name: 'Widget' }),
      }));
      expect(res.status).toBe(401);
    });

    it('rejects with 403 when canWriteProduction is false (0 writes)', async () => {
      authUser();
      mocks.checkWritePermission.mockResolvedValue(false);
      const res = await POST(new NextRequest('http://localhost:3000/api/production/bom', {
        method: 'POST',
        body: JSON.stringify({
          product_name: 'Widget', materials: [{ name: 'Bolt', qty: 2, unit: 'EA' }],
          warehouse_ids: ['WH-01'],
        }),
      }));
      expect(res.status).toBe(403);
      expect((await res.json()).error).toContain('canWriteProduction');
      expect(mocks.bomSet).not.toHaveBeenCalled();
    });

    it('rejects with 400 when product_name or materials missing', async () => {
      authUser();
      const res = await POST(new NextRequest('http://localhost:3000/api/production/bom', {
        method: 'POST', body: JSON.stringify({ product_name: '', materials: [] }),
      }));
      expect(res.status).toBe(400);
      expect(mocks.bomSet).not.toHaveBeenCalled();
    });

    it('creates BOM successfully when authorized', async () => {
      authUser();
      const res = await POST(new NextRequest('http://localhost:3000/api/production/bom', {
        method: 'POST',
        body: JSON.stringify({
          product_name: 'Super Widget',
          materials: [{ name: 'Bolt', qty: 2, unit: 'EA' }],
          warehouse_ids: ['WH-01'],
        }),
      }));
      expect(res.status).toBe(200);
      expect((await res.json()).success).toBe(true);
      expect(mocks.bomSet).toHaveBeenCalled();
    });
  });

  describe('PUT /api/production/bom', () => {
    it('rejects unauthenticated requests with 401', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
      const res = await PUT(new NextRequest('http://localhost:3000/api/production/bom', {
        method: 'PUT', body: JSON.stringify({ bomId: 'BOM-1' }),
      }));
      expect(res.status).toBe(401);
    });

    it('rejects with 403 when canWriteProduction is false (0 writes)', async () => {
      authUser();
      mocks.checkWritePermission.mockResolvedValue(false);
      const res = await PUT(new NextRequest('http://localhost:3000/api/production/bom', {
        method: 'PUT',
        body: JSON.stringify({ bomId: 'BOM-123', warehouse_ids: ['WH-02'] }),
      }));
      expect(res.status).toBe(403);
      expect((await res.json()).error).toContain('canWriteProduction');
      expect(mocks.bomUpdate).not.toHaveBeenCalled();
    });

    it('rejects with 400 when bomId is missing', async () => {
      authUser();
      const res = await PUT(new NextRequest('http://localhost:3000/api/production/bom', {
        method: 'PUT', body: JSON.stringify({ bomId: '', warehouse_ids: ['WH-01'] }),
      }));
      expect(res.status).toBe(400);
      expect(mocks.bomUpdate).not.toHaveBeenCalled();
    });

    it('updates BOM warehouse settings successfully when authorized', async () => {
      authUser();
      const res = await PUT(new NextRequest('http://localhost:3000/api/production/bom', {
        method: 'PUT',
        body: JSON.stringify({
          bomId: 'BOM-123', warehouse_ids: ['WH-02'], warehouse_name: 'Second Warehouse',
        }),
      }));
      expect(res.status).toBe(200);
      expect((await res.json()).success).toBe(true);
      expect(mocks.bomUpdate).toHaveBeenCalled();
    });
  });
});
