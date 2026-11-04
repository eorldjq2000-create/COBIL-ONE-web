import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const mockDb = {
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        get: vi.fn().mockResolvedValue({ exists: false }),
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: false }) })),
          where: vi.fn(() => ({ limit: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ empty: true }) })) })),
        })),
      })),
    })),
  };
  return {
    verifyUser: vi.fn(),
    checkViewPermission: vi.fn(),
    checkWritePermission: vi.fn(),
    mockDb,
  };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.mockDb }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mocks.checkViewPermission,
  checkWritePermission: mocks.checkWritePermission,
}));

import { POST } from './route';

describe('POST /api/mrp/explode', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkViewPermission.mockResolvedValue(true);
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  const createReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/mrp/explode', {
      method: 'POST',
      body: JSON.stringify(body),
    });

  it('rejects unauthorized requests with 401', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const response = await POST(createReq({ targetOrderQty: 10 }));
    expect(response.status).toBe(401);
  });

  it('rejects missing company code with 403', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, userData: { company_code: '' } });
    const response = await POST(createReq({ targetOrderQty: 10 }));
    expect(response.status).toBe(403);
  });

  it('rejects invalid or zero targetOrderQty with 400', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, userData: { company_code: 'COMP-A' } });
    const response = await POST(createReq({ targetOrderQty: 0 }));
    expect(response.status).toBe(400);
  });

  it('bomTree 경로: 권한 없는 직원은 403 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, userData: { company_code: 'COMP-A', role: 'staff' } });
    mocks.checkViewPermission.mockResolvedValue(false);
    const res = await POST(createReq({ targetOrderQty: 10, bomTree: [{ itemId: 'P1', itemName: 'Part', qtyPerParent: 1, unitPrice: 100, currentStock: 0 }] }));
    expect(res.status).toBe(403);
  });

  it('productId 경로: 권한 없는 직원은 403 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, userData: { company_code: 'COMP-A', role: 'staff' } });
    mocks.checkWritePermission.mockResolvedValue(false);
    const res = await POST(createReq({ targetOrderQty: 10, productId: 'PROD-01' }));
    expect(res.status).toBe(403);
  });

  it('canViewProduction 만 있는 직원: bomTree는 200, productId 경로는 403', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, userData: { company_code: 'COMP-A', role: 'staff' } });
    mocks.checkViewPermission.mockResolvedValue(true);
    mocks.checkWritePermission.mockResolvedValue(false);

    const viewRes = await POST(createReq({ targetOrderQty: 5, bomTree: [{ itemId: 'P1', itemName: 'Part', qtyPerParent: 1, unitPrice: 100, currentStock: 0 }] }));
    expect(viewRes.status).toBe(200);

    const writeRes = await POST(createReq({ targetOrderQty: 5, productId: 'PROD-01' }));
    expect(writeRes.status).toBe(403);
  });

  it('calculates BOM explosion and total estimated cost successfully', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, userData: { company_code: 'COMP-A', role: 'admin' } });
    const customBOM = [{
      itemId: 'PARENT-01', itemName: 'Main Unit', qtyPerParent: 1, unitPrice: 10000, currentStock: 5,
      children: [{ itemId: 'CHILD-01', itemName: 'Sub Part', qtyPerParent: 2, unitPrice: 2000, currentStock: 10 }],
    }];

    const response = await POST(createReq({ targetOrderQty: 10, bomTree: customBOM }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.success).toBe(true);
    expect(body.targetOrderQty).toBe(10);
    expect(body.totalEstimatedCost).toBeGreaterThanOrEqual(0);
    expect(body.hasCircularRef).toBe(false);
  });

  it('rejects with 400 when both bomTree and productId are missing', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, userData: { company_code: 'COMP-A', role: 'admin' } });
    const response = await POST(createReq({ targetOrderQty: 10 }));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain('bomTree 또는 제품 ID');
  });

  it('rejects with 400 when product BOM does not exist in DB', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, userData: { company_code: 'COMP-A', role: 'admin' } });
    const response = await POST(createReq({ targetOrderQty: 10, productId: 'NON-EXISTENT-PROD' }));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain('BOM');
  });
});
