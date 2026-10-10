import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

let hasWritten = false;
const writtenSets: any[] = [];

const mocks = vi.hoisted(() => {
  const transaction = { get: vi.fn(), set: vi.fn(), update: vi.fn(), delete: vi.fn() };
  const runTransaction = vi.fn(async (cb: (tx: any) => Promise<any>) => cb(transaction));
  const doc = vi.fn(), collection = vi.fn(), verifyUser = vi.fn(), checkWritePermission = vi.fn();
  return { transaction, runTransaction, doc, collection, verifyUser, checkWritePermission, db: { collection, runTransaction } };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.db }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));

import { POST } from './route';

describe('POST /api/logistics/shipments/instruct - lot2 tests', () => {
  const salesOrderRef = { id: 'SO-1', collection: vi.fn(() => ({ empty: true, docs: [] })) };
  const shipmentRef = { id: 'INS_IDEM_KEY_1' };
  const whItemsCol = {
    doc: vi.fn((id?: string) => ({ id: id || 'ITEM-1', _col: 'Lists' })),
    where: vi.fn(() => ({ limit: vi.fn(() => ({ empty: true, docs: [] })) })),
  };

  const createReq = (body: any, key = 'IDEM_KEY_LOT2_1') => {
    return new NextRequest('http://localhost:3000/api/logistics/shipments/instruct', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': key,
      },
      body: JSON.stringify(body),
    });
  };

  const defaultSo = {
    status: 'APPROVED',
    branch_id: 'HQ',
    sales_order_no: 'SO-202610-001',
    items: [
      { item_id: 'ITEM-1', item_name: '상품A', quantity: 10, shipped_qty: 0, remaining_qty: 10 },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    hasWritten = false;
    writtenSets.length = 0;
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-wh-1',
      userData: { company_code: 'COMP-A', branch: 'HQ', role: 'admin', rank: '과장' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.transaction.set.mockImplementation((ref: any, data: any) => {
      hasWritten = true;
      writtenSets.push({ ref, data });
    });

    mocks.collection.mockImplementation(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn((sub: string) => {
          if (sub === 'SalesOrders') return { doc: vi.fn(() => salesOrderRef) };
          if (sub === 'Shipments') return { doc: vi.fn(() => shipmentRef) };
          if (sub === 'Inventory_Lists') {
            return {
              doc: vi.fn((whId?: string) => ({
                get: vi.fn(async () => ({ exists: whId === 'WH-1', data: () => ({ is_deleted: false }) })),
              })),
            };
          }
          if (sub === 'Lists') {
            return { doc: vi.fn(() => ({ collection: vi.fn(() => whItemsCol) })) };
          }
          return { doc: vi.fn() };
        }),
      })),
    }));

    mocks.transaction.get.mockImplementation(async (ref: any) => {
      if (ref === shipmentRef) return { exists: false, data: () => null };
      if (ref === salesOrderRef) return { exists: true, data: () => defaultSo };
      if (ref?.id === 'ITEM-1') {
        return { exists: true, id: ref.id, data: () => ({ quantity: 50, item_name: '상품A' }) };
      }
      return { exists: false, empty: true, docs: [] };
    });
  });

  it('instruct lots가 문자열 등 배열이 아닌 경우 400 LOT_LINES_INVALID 및 쓰기 0', async () => {
    const res = await POST(createReq({
      salesOrderId: 'SO-1',
      warehouseId: 'WH-1',
      lines: [{ item_key: 'ITEM-1', qty: 3, lots: 'x' }],
    }));

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('LOT_LINES_INVALID');
    expect(hasWritten).toBe(false);
  });

  it('instruct lots: [] 빈 배열인 경우 LOT 없는 줄 모양({ item_key, qty }) 유지', async () => {
    const res = await POST(createReq({
      salesOrderId: 'SO-1',
      warehouseId: 'WH-1',
      lines: [{ item_key: 'ITEM-1', qty: 3, lots: [] }],
    }));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);

    expect(writtenSets.length).toBe(1);
    const savedLines = writtenSets[0].data.lines;
    expect(savedLines).toHaveLength(1);
    expect(savedLines[0]).toEqual({
      item_key: 'ITEM-1',
      qty: 3,
    });
    expect(savedLines[0].lots).toBeUndefined();
    expect(savedLines[0].inventory_item_id).toBeUndefined();
  });
});
