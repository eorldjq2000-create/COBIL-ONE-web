import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

interface MockDocType {
  id: string;
  ref: { id: string; path: string };
  collection: (col: string) => { doc: (id?: string) => MockDocType };
  data: () => Record<string, unknown>;
}

describe('POST /api/production/return', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });
  });

  const setupReturnDb = (orderData: Record<string, unknown>, invItems: Array<{ id: string; item_name: string; quantity: number }>) => {
    const writtenUpdates: Record<string, unknown>[] = [];
    const writtenSets: Record<string, unknown>[] = [];

    const createDoc = (id: string, dataObj?: Record<string, unknown>): MockDocType => ({
      id,
      ref: { id, path: `doc/${id}` },
      collection: () => ({ doc: (subId?: string) => createDoc(subId || 'sub-id') }),
      data: () => dataObj || {},
    });

    const runTransaction = vi.fn(async (cb) => {
      const transaction = {
        get: vi.fn().mockImplementation(async (ref: { id?: string }) => {
          if (ref.id === 'ORD-01') {
            return { exists: true, data: () => orderData };
          }
          return {
            docs: invItems.map(it => ({
              id: it.id,
              ref: { id: it.id, path: `Items/${it.id}` },
              data: () => it,
            })),
          };
        }),
        set: vi.fn().mockImplementation((_ref, data) => {
          writtenSets.push(data);
        }),
        update: vi.fn().mockImplementation((_ref, data) => {
          writtenUpdates.push(data);
        }),
      };
      return await cb(transaction);
    });

    mocks.getAdminDb.mockReturnValue({
      collection: () => ({ doc: (id: string) => createDoc(id, orderData) }),
      runTransaction,
    });

    return { writtenUpdates, writtenSets, runTransaction };
  };

  it('rejects without canWriteProduction permission with 403 and 0 writes', async () => {
    mocks.checkWritePermission.mockResolvedValue(false);
    const { runTransaction } = setupReturnDb({}, []);

    const res = await POST(
      new NextRequest('http://localhost:3000/api/production/return', {
        method: 'POST',
        body: JSON.stringify({ orderId: 'ORD-01', items: [{ name: 'Bolt', qty: 2 }] }),
      })
    );

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('canWriteProduction');
    expect(runTransaction).not.toHaveBeenCalled();
  });

  it('rejects with 400 when order status is not IN_PROGRESS or COMPLETED', async () => {
    const orderData = {
      status: 'PLANNED',
      warehouse_id: 'WH-01',
      required_materials: [{ name: 'Bolt', required_qty: 10 }],
    };
    setupReturnDb(orderData, []);

    const res = await POST(
      new NextRequest('http://localhost:3000/api/production/return', {
        method: 'POST',
        body: JSON.stringify({ orderId: 'ORD-01', items: [{ name: 'Bolt', qty: 2 }] }),
      })
    );

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('진행중 또는 완료');
  });

  it('rejects with 400 when return quantity exceeds required quantity', async () => {
    const orderData = {
      status: 'IN_PROGRESS',
      warehouse_id: 'WH-01',
      required_materials: [{ name: 'Bolt', required_qty: 5 }],
      returned_materials: [{ name: 'Bolt', qty: 2 }],
    };
    setupReturnDb(orderData, []);

    const res = await POST(
      new NextRequest('http://localhost:3000/api/production/return', {
        method: 'POST',
        body: JSON.stringify({ orderId: 'ORD-01', items: [{ name: 'Bolt', qty: 4 }] }),
      })
    );

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('소요량(5)을 초과');
  });

  it('successfully returns materials and writes inventory and transactions', async () => {
    const orderData = {
      status: 'COMPLETED',
      warehouse_id: 'WH-01',
      warehouse_name: 'Main WH',
      required_materials: [{ name: 'Bolt', required_qty: 10 }],
      returned_materials: [{ name: 'Bolt', qty: 2 }],
    };
    const invItems = [{ id: 'bolt-doc', item_name: 'Bolt', quantity: 20 }];
    const { writtenUpdates, writtenSets } = setupReturnDb(orderData, invItems);

    const res = await POST(
      new NextRequest('http://localhost:3000/api/production/return', {
        method: 'POST',
        body: JSON.stringify({ orderId: 'ORD-01', items: [{ name: 'Bolt', qty: 3 }] }),
      })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);

    // Verify inventory updated (+3)
    const invUpdate = writtenUpdates.find(u => u.quantity === 23);
    expect(invUpdate).toBeDefined();

    // Verify Inventory_Transactions written with reason_code RETURN
    const tx = writtenSets.find(s => s.reason_code === 'RETURN');
    expect(tx).toBeDefined();
    expect(tx?.memo).toBe('생산 자재 반납');
    expect(tx?.order_id).toBe('ORD-01');
    expect(tx?.quantity).toBe(3);

    // Verify order updated with accumulated returned_materials (2 + 3 = 2 records)
    const orderUpdate = writtenUpdates.find(u => Array.isArray(u.returned_materials));
    expect(orderUpdate).toBeDefined();
    expect((orderUpdate?.returned_materials as Array<{ name: string; qty: number }>).length).toBe(2);
  });
});
