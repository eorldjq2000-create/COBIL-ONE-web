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
  FieldValue: {
    serverTimestamp: vi.fn(() => 'server-timestamp'),
  },
}));

import { POST } from './route';

interface MockDocType {
  id: string;
  get: () => Promise<{ exists: boolean; data: () => Record<string, unknown> }>;
  collection: (subCol: string) => {
    doc: (subId?: string) => MockDocType;
  };
}

describe('POST /api/production/complete yield handling', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'worker-1',
      userData: { company_code: 'COMP-A' },
    });
  });

  const setupMockDb = (
    orderData: Record<string, unknown>,
    inventoryItems: Array<{ id: string; item_name: string; quantity: number }>
  ) => {
    const writtenUpdates: Record<string, unknown>[] = [];
    const writtenSets: Record<string, unknown>[] = [];

    const createDocMock = (id: string): MockDocType => ({
      id,
      get: vi.fn().mockResolvedValue({ exists: true, data: () => orderData }),
      collection: vi.fn((_subCol: string) => ({
        doc: vi.fn((subId?: string) => createDocMock(subId || 'sub-id')),
      })),
    });

    const runTransaction = vi.fn(async (cb) => {
      const transaction = {
        get: vi.fn().mockImplementation(async (ref: { id?: string }) => {
          if (ref.id === 'key-yield-1') return { exists: false };
          if (ref.id === 'ORD-01') return { exists: true, data: () => orderData };
          // inventory collection
          return {
            docs: inventoryItems.map(item => ({
              id: item.id,
              ref: createDocMock(item.id),
              data: () => item,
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
      collection: vi.fn(() => ({
        doc: vi.fn((id: string) => createDocMock(id)),
      })),
      runTransaction,
    });

    return { writtenUpdates, writtenSets };
  };

  it('stocks in only good_qty when both good and defect are provided', async () => {
    const orderData = {
      product_name: 'Widget X',
      planned_qty: 10,
      warehouse_id: 'WH-01',
      required_materials: [{ name: 'Steel', required_qty: 10 }],
    };
    const invItems = [
      { id: 'item-steel', item_name: 'Steel', quantity: 50 },
      { id: 'item-widget', item_name: 'Widget X', quantity: 5 },
    ];

    const { writtenUpdates } = setupMockDb(orderData, invItems);

    const res = await POST(
      new NextRequest('http://localhost:3000/api/production/complete', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'key-yield-1' },
        body: JSON.stringify({
          orderId: 'ORD-01',
          good_qty: 8,
          defect_qty: 2,
        }),
      })
    );

    expect(res.status).toBe(200);

    const steelUpdate = writtenUpdates.find(u => u.quantity === 40);
    expect(steelUpdate).toBeDefined();

    const widgetUpdate = writtenUpdates.find(u => u.quantity === 13);
    expect(widgetUpdate).toBeDefined();

    const orderUpdate = writtenUpdates.find(u => u.status === 'COMPLETED');
    expect(orderUpdate).toBeDefined();
    expect(orderUpdate?.good_qty).toBe(8);
    expect(orderUpdate?.defect_qty).toBe(2);
  });

  it('defaults to full planned quantity as good when good_qty/defect_qty are omitted', async () => {
    const orderData = {
      product_name: 'Widget X',
      planned_qty: 10,
      warehouse_id: 'WH-01',
      required_materials: [{ name: 'Steel', required_qty: 10 }],
    };
    const invItems = [
      { id: 'item-steel', item_name: 'Steel', quantity: 50 },
      { id: 'item-widget', item_name: 'Widget X', quantity: 5 },
    ];

    const { writtenUpdates } = setupMockDb(orderData, invItems);

    const res = await POST(
      new NextRequest('http://localhost:3000/api/production/complete', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'key-yield-1' },
        body: JSON.stringify({
          orderId: 'ORD-01',
        }),
      })
    );

    expect(res.status).toBe(200);

    const widgetUpdate = writtenUpdates.find(u => u.quantity === 15);
    expect(widgetUpdate).toBeDefined();

    const orderUpdate = writtenUpdates.find(u => u.status === 'COMPLETED');
    expect(orderUpdate?.good_qty).toBe(10);
    expect(orderUpdate?.defect_qty).toBe(0);
  });

  it('rejects with 400 when good_qty is negative', async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/production/complete', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'key-yield-1' },
        body: JSON.stringify({
          orderId: 'ORD-01',
          good_qty: -5,
        }),
      })
    );

    expect(res.status).toBe(400);
  });
});
