import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: {} }));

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
  });
});
