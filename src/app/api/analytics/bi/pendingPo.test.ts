import { describe, expect, it, vi } from 'vitest';
import { getPendingPurchaseOrderQtyMap } from './pendingPo';

describe('getPendingPurchaseOrderQtyMap', () => {
  it('aggregates pending PO qty from subcollections and arrays while ignoring closed POs', async () => {
    const mockPo1SubDocs = [
      { id: 'sub-1', data: () => ({ item_id: 'ITEM-A', order_qty: 100, received_qty: 40 }) },
      { id: 'sub-2', data: () => ({ item_id: 'ITEM-B', quantity: 50, received_qty: 50 }) }, // fully received
    ];
    const mockPo1 = {
      id: 'po-1',
      data: () => ({ status: 'APPROVED' }),
      ref: {
        collection: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({
            empty: false,
            forEach: (cb: any) => mockPo1SubDocs.forEach(cb),
          }),
        })),
      },
    };

    const mockPo2 = {
      id: 'po-2',
      data: () => ({
        status: 'PENDING_INBOUND',
        items: [
          { item_id: 'ITEM-A', qty: 30, received_qty: 0 },
          { item_id: 'ITEM-C', qty: 20, received_qty: 5 },
        ],
      }),
      ref: {
        collection: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({ empty: true }),
        })),
      },
    };

    const mockPo3Received = {
      id: 'po-3',
      data: () => ({
        status: 'RECEIVED',
        items: [{ item_id: 'ITEM-A', qty: 200, received_qty: 0 }],
      }),
    };

    const mockCompanyRef = {
      collection: vi.fn(() => ({
        limit: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({
            docs: [mockPo1, mockPo2, mockPo3Received],
          }),
        })),
      })),
    };

    const map = await getPendingPurchaseOrderQtyMap(mockCompanyRef);
    expect(map.get('ITEM-A')).toBe(60 + 30); // 90
    expect(map.get('ITEM-B')).toBeUndefined(); // 0 -> not set
    expect(map.get('ITEM-C')).toBe(15);
  });
});
