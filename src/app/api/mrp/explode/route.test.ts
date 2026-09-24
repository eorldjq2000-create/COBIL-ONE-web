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
    mockDb,
  };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.mockDb }));

import { POST } from './route';

describe('POST /api/mrp/explode', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthorized requests with 401', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const response = await POST(
      new NextRequest('http://localhost:3000/api/mrp/explode', {
        method: 'POST',
        body: JSON.stringify({ targetOrderQty: 10 }),
      })
    );

    expect(response.status).toBe(401);
  });

  it('rejects missing company code with 403', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: '' },
    });

    const response = await POST(
      new NextRequest('http://localhost:3000/api/mrp/explode', {
        method: 'POST',
        body: JSON.stringify({ targetOrderQty: 10 }),
      })
    );

    expect(response.status).toBe(403);
  });

  it('rejects invalid or zero targetOrderQty with 400', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP-A' },
    });

    const response = await POST(
      new NextRequest('http://localhost:3000/api/mrp/explode', {
        method: 'POST',
        body: JSON.stringify({ targetOrderQty: 0 }),
      })
    );

    expect(response.status).toBe(400);
  });

  it('calculates BOM explosion and total estimated cost successfully', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP-A' },
    });

    const customBOM = [
      {
        itemId: 'PARENT-01',
        itemName: 'Main Unit',
        qtyPerParent: 1,
        unitPrice: 10000,
        currentStock: 5,
        children: [
          { itemId: 'CHILD-01', itemName: 'Sub Part', qtyPerParent: 2, unitPrice: 2000, currentStock: 10 },
        ],
      },
    ];

    const response = await POST(
      new NextRequest('http://localhost:3000/api/mrp/explode', {
        method: 'POST',
        body: JSON.stringify({ targetOrderQty: 10, bomTree: customBOM }),
      })
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.success).toBe(true);
    expect(body.targetOrderQty).toBe(10);
    expect(body.materials).toBeDefined();
    expect(body.totalEstimatedCost).toBeGreaterThanOrEqual(0);
    expect(body.hasCircularRef).toBe(false);

    // 데모 하드코딩 품목이 결과에 없어야 함
    const itemNames = body.materials.map((m: any) => m.itemName);
    expect(itemNames).not.toContain('알루미늄 6061 원자재판');
    expect(itemNames).not.toContain('메인 프레임 하우징');
    expect(itemNames).not.toContain('STM32 MCU 칩셋');
  });

  it('rejects with 400 when both bomTree and productId are missing', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP-A' },
    });

    const response = await POST(
      new NextRequest('http://localhost:3000/api/mrp/explode', {
        method: 'POST',
        body: JSON.stringify({ targetOrderQty: 10 }),
      })
    );

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error).toContain('bomTree 또는 제품 ID');
  });

  it('rejects with 400 when product BOM does not exist in DB', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP-A' },
    });

    const response = await POST(
      new NextRequest('http://localhost:3000/api/mrp/explode', {
        method: 'POST',
        body: JSON.stringify({ targetOrderQty: 10, productId: 'NON-EXISTENT-PROD' }),
      })
    );

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error).toContain('BOM');
  });
});
