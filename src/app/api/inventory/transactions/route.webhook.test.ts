import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  emitWebhook: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));
vi.mock('@/lib/webhooks/emitWebhook', () => ({ emitWebhook: mocks.emitWebhook }));

let mockDbState: { itemData: any; idempExists: boolean; writes: { type: string; data: any }[] };

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {
    collection: vi.fn((colName: string) => ({
      doc: vi.fn((key: string) => ({
        id: key || 'auto-doc-id',
        collection: vi.fn(() => ({
          doc: vi.fn((subKey?: string) => ({
            id: subKey || 'auto-tx-id',
            collection: vi.fn(() => ({ doc: vi.fn((itId: string) => ({ id: itId })) })),
          })),
        })),
      })),
    })),
    runTransaction: vi.fn(async (cb: any) => {
      const tx = {
        get: vi.fn().mockImplementation(async (ref: any) => {
          if (ref.id?.startsWith('idemp-')) return { exists: mockDbState.idempExists, data: () => ({}) };
          return { exists: Boolean(mockDbState.itemData), data: () => mockDbState.itemData };
        }),
        update: vi.fn((ref: any, data: any) => { mockDbState.writes.push({ type: 'update', data }); }),
        set: vi.fn((ref: any, data: any) => { mockDbState.writes.push({ type: 'set', data }); }),
        create: vi.fn((ref: any, data: any) => { mockDbState.writes.push({ type: 'create', data }); }),
      };
      return await cb(tx);
    }),
  },
}));

import { POST } from './route';

describe('POST /api/inventory/transactions - Webhook Emission', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDbState = { itemData: { quantity: 10, safety_stock: 5, item_name: '상품A' }, idempExists: false, writes: [] };
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'COMP-A' } });
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  const baseBody = {
    company_code: 'COMP-A',
    listId: 'LIST-1',
    item: { item_id: 'ITEM-1', item_name: '상품A', sku_code: 'SKU-001' },
    type: 'IN',
    qty: 5,
    idempotencyKey: 'idemp-1',
    reason_code: 'AUDIT_DIFF',
  };

  it('성공(diff > 0) → emitWebhook 1회 (source desktop)', async () => {
    const req = new NextRequest('http://localhost:3000/api/inventory/transactions', {
      method: 'POST',
      body: JSON.stringify(baseBody),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.emitWebhook).toHaveBeenCalledTimes(1);
    expect(mocks.emitWebhook).toHaveBeenCalledWith(
      'COMP-A',
      'inventory.adjusted',
      'auto-tx-id',
      expect.objectContaining({
        id: 'auto-tx-id',
        list_id: 'LIST-1',
        item_id: 'ITEM-1',
        sku_code: 'SKU-001',
        item_name: '상품A',
        type: 'IN',
        quantity: 5,
        previous_quantity: 10,
        new_quantity: 15,
        reason_code: 'AUDIT_DIFF',
        source: 'desktop',
      })
    );
  });

  it('중복 멱등 재생 → emitWebhook 0회', async () => {
    mockDbState.idempExists = true;
    const req = new NextRequest('http://localhost:3000/api/inventory/transactions', {
      method: 'POST',
      body: JSON.stringify(baseBody),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.message).toContain('Idempotent replay');
    expect(mocks.emitWebhook).not.toHaveBeenCalled();
  });

  it('같은 수량 지정 (diff = 0) → emitWebhook 0회', async () => {
    const zeroDiffBody = {
      ...baseBody,
      type: undefined,
      qty: 10, // currentQty is 10, so diff is 0
    };
    const req = new NextRequest('http://localhost:3000/api/inventory/transactions', {
      method: 'POST',
      body: JSON.stringify(zeroDiffBody),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.emitWebhook).not.toHaveBeenCalled();
  });

  it('재고 부족 실패 → emitWebhook 0회 (쓰기 0회)', async () => {
    const outBody = {
      ...baseBody,
      type: 'OUT',
      qty: 50, // exceeds currentQty 10
    };
    const req = new NextRequest('http://localhost:3000/api/inventory/transactions', {
      method: 'POST',
      body: JSON.stringify(outBody),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(mocks.emitWebhook).not.toHaveBeenCalled();
    expect(mockDbState.writes.length).toBe(0);
  });
});
