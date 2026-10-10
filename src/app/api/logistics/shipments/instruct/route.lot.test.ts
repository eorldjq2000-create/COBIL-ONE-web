import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { computeShipmentRequestHash } from '@/lib/logistics/shipmentIdempotency';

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

describe('POST /api/logistics/shipments/instruct - lot integration tests', () => {
  const salesOrderRef = { id: 'SO-1', collection: vi.fn(() => ({ empty: true, docs: [] })) };
  const shipmentRef = { id: 'INS_IDEM_KEY_1' };
  const whItemsCol = {
    doc: vi.fn((id?: string) => ({ id: id || 'ITEM-1', _col: 'Lists' })),
    where: vi.fn(() => ({ limit: vi.fn(() => ({ empty: true, docs: [] })) })),
  };

  const createReq = (body: any, key = 'IDEM_KEY_1') => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Idempotency-Key': key,
    };
    return new NextRequest('http://localhost:3000/api/logistics/shipments/instruct', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
  };

  const defaultSo = {
    status: 'APPROVED',
    branch_id: 'HQ',
    sales_order_no: 'SO-202610-001',
    items: [
      { item_id: 'ITEM-1', item_name: '상품A', quantity: 10, shipped_qty: 0, remaining_qty: 10 },
      { item_id: 'ITEM-2', item_name: '상품B', quantity: 10, shipped_qty: 0, remaining_qty: 10 },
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
      if (ref?.id === 'ITEM-1' || ref?.id === 'ITEM-2') {
        return { exists: true, id: ref.id, data: () => ({ quantity: 50, item_name: ref.id === 'ITEM-1' ? '상품A' : '상품B' }) };
      }
      return { exists: false, empty: true, docs: [] };
    });
  });

  it('LOT 붙은 줄은 lots와 inventory_item_id가 저장되고, LOT 없는 줄은 기존 모양 유지', async () => {
    const res = await POST(createReq({
      salesOrderId: 'SO-1',
      warehouseId: 'WH-1',
      lines: [
        { item_key: 'ITEM-1', qty: 3, lots: [{ lot_id: 'L001', qty: 3 }] },
        { item_key: 'ITEM-2', qty: 2 },
      ],
    }));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);

    expect(writtenSets.length).toBe(1);
    const savedLines = writtenSets[0].data.lines;
    expect(savedLines).toHaveLength(2);

    // 1번 줄: LOT 있음 -> lots, inventory_item_id 포함
    expect(savedLines[0]).toEqual({
      item_key: 'ITEM-1',
      qty: 3,
      lots: [{ lot_id: 'L001', qty: 3 }],
      inventory_item_id: 'ITEM-1',
    });

    // 2번 줄: LOT 없음 -> 기존 모양 { item_key, qty } 유지 (lots, inventory_item_id 없음)
    expect(savedLines[1]).toEqual({
      item_key: 'ITEM-2',
      qty: 2,
    });
  });

  it('LOT 없는 요청의 request_hash는 computeShipmentRequestHash와 일치', async () => {
    const lines = [{ item_key: 'ITEM-1', qty: 3 }];
    const res = await POST(createReq({ salesOrderId: 'SO-1', warehouseId: 'WH-1', lines }, 'IDEM_KEY_2'));
    expect(res.status).toBe(200);

    const expectedHash = computeShipmentRequestHash({ salesOrderId: 'SO-1', warehouseId: 'WH-1', lines });
    expect(writtenSets[0].data.request_hash).toBe(expectedHash);
  });

  it('lots 형식 오류 시 400 반환', async () => {
    const res = await POST(createReq({
      salesOrderId: 'SO-1',
      warehouseId: 'WH-1',
      lines: [{ item_key: 'ITEM-1', qty: 3, lots: [{ lot_id: '', qty: -1 }] }],
    }, 'IDEM_KEY_3'));

    expect(res.status).toBe(400);
    expect(hasWritten).toBe(false);
  });
});
