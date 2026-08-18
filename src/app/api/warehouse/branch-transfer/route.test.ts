import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

describe('POST /api/warehouse/branch-transfer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthenticated requests with 401', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/warehouse/branch-transfer', {
        method: 'POST',
        body: JSON.stringify({}),
      })
    );
    expect(res.status).toBe(401);
  });

  it('rejects when source and destination warehouse are identical with 400', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/warehouse/branch-transfer', {
        method: 'POST',
        body: JSON.stringify({
          fromListId: 'WH-SEOUL',
          toListId: 'WH-SEOUL',
          itemId: 'ITEM-1',
          sku_code: 'SKU-001',
          amount: 5,
        }),
      })
    );

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('출발 지점과 도착 지점은 같을 수 없습니다');
  });

  it('executes atomic transfer when source has sufficient stock', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A', user_name: 'Transfer Agent' },
    });

    const updateMock = vi.fn();
    const setMock = vi.fn();

    const runTransaction = vi.fn(async (cb) => {
      const transaction = {
        get: vi.fn().mockImplementation(async (ref: any) => {
          return {
            exists: true,
            data: () => ({ quantity: 20 }),
          };
        }),
        update: updateMock,
        set: setMock,
      };
      return await cb(transaction);
    });

    const docMock: any = vi.fn(() => ({
      collection: vi.fn(() => ({
        doc: docMock,
        where: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({
            empty: false,
            docs: [{ ref: { id: 'dest-item-1' } }],
          }),
        })),
      })),
    }));

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({ doc: docMock })),
      runTransaction,
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/warehouse/branch-transfer', {
        method: 'POST',
        body: JSON.stringify({
          fromListId: 'WH-SEOUL',
          toListId: 'WH-BUSAN',
          itemId: 'ITEM-1',
          sku_code: 'SKU-001',
          item_name: 'Widget',
          price: 5000,
          amount: 5,
        }),
      })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(updateMock).toHaveBeenCalled();
  });
});
