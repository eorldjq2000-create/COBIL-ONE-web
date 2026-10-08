import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: vi.fn(async () => 'SR-001') }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: vi.fn(async () => ({ logId: 'w-1', wormHash: 'h-1' })) }));
vi.mock('@/lib/finance/monthLock', () => ({
  assertMonthOpen: vi.fn().mockResolvedValue(true), AccountingMonthLockedError: class extends Error {},
}));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'SENTINEL_TS' },
}));

let mockDb: any;
vi.mock('@/lib/firebaseAdmin', () => ({
  get db() { return mockDb; },
}));

import { processSalesReturn, computeRequestHash } from './salesReturn';

interface WriteOp { op: 'update' | 'set'; path: string; data: Record<string, unknown>; }

describe('salesReturn — Golden Tests', () => {
  let writes: WriteOp[] = [];
  let transaction: any;

  const makeDocRef = (path: string, id: string) => ({
    id, path, collection: (sub: string) => makeColRef(`${path}/${sub}`),
  });
  const makeColRef = (path: string) => ({
    path, doc: (id = 'mock-id') => makeDocRef(`${path}/${id}`, id),
    where: () => ({ where: () => ({ limit: () => ({ empty: true, docs: [] }) }), limit: () => ({ empty: true, docs: [] }) }),
  });

  const soRef = makeDocRef('Companies/COMP-1/SalesOrders/SO-1', 'SO-1');
  const shipRef = makeDocRef('Companies/COMP-1/Shipments/SH-1', 'SH-1');
  const returnRef = makeDocRef('Companies/COMP-1/SalesReturns/SR_KEY1', 'SR_KEY1');
  const ledgerRef = makeDocRef('Companies/COMP-1/clientReceivables/SALE_SH-1', 'SALE_SH-1');
  const whItemRef = makeDocRef('Companies/COMP-1/Lists/WH-1/Items/WH-ITEM-1', 'WH-ITEM-1');

  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
    transaction = {
      get: vi.fn(),
      set: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'set', path: ref.path, data }); }),
      update: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'update', path: ref.path, data }); }),
      delete: vi.fn(),
    };
    mockDb = {
      runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(transaction)),
      collection: (name: string) => makeColRef(name),
    };
  });

  const setupOrderAndShipment = (restock = true) => {
    transaction.get.mockImplementation(async (ref: any) => {
      if (ref.path === returnRef.path) return { exists: false };
      if (ref.path === shipRef.path) {
        return {
          exists: true,
          data: () => ({
            status: 'SHIPPED', sales_order_id: 'SO-1', shipment_no: 'SH-001', branch_id: 'HQ', warehouse_id: 'WH-1',
            total_amount: 110000, supply_amount: 100000, vat: 10000,
            items: [{ item_id: 'ITEM-1', item_name: '부품A', qty: 10, unit_price: 10000, returned_qty: 0, inventory_item_id: 'WH-ITEM-1', inventory_list_id: 'WH-1' }],
          }),
        };
      }
      if (ref.path === soRef.path) {
        return {
          exists: true,
          data: () => ({ order_number: 'SO-001', branch_id: 'HQ', status: 'SHIPPED', items: [{ item_id: 'ITEM-1', quantity: 10, shipped_qty: 10, remaining_qty: 0 }] }),
        };
      }
      if (ref.path === ledgerRef.path) return { exists: true, data: () => ({ supply_amount: 100000, vat: 10000 }) };
      if (ref.path === whItemRef.path) return { exists: true, data: () => ({ quantity: 50, item_name: '부품A', safety_stock: 10 }) };
      return { exists: false, empty: true, docs: [] };
    });
  };

  it('restock 함', async () => {
    setupOrderAndShipment(true);
    const payload = { shipmentId: 'SH-1', reason_code: 'DAMAGED', memo: '파손', restock: true, items: [{ item_id: 'ITEM-1', qty: 3 }] };
    const hash = computeRequestHash(payload);

    const result = await processSalesReturn({
      company_code: 'COMP-1', uid: 'user-1', userName: '김영업', userRole: 'user', userBranch: 'HQ',
      idempotencyKey: 'KEY1', requestHash: hash, payload,
    });
    expect(result.restocked).toBe(true);

    const whWrite = writes.find(w => w.path === whItemRef.path);
    expect(whWrite).toEqual({
      op: 'update', path: whItemRef.path,
      data: { quantity: 53, status: '정상', updated_at: 'SENTINEL_TS' },
    });

    const itWrite = writes.find(w => w.path.includes('Inventory_Transactions'));
    expect(itWrite).toEqual({
      op: 'set', path: expect.any(String),
      data: {
        company_code: 'COMP-1', item_id: 'WH-ITEM-1', item_name: '부품A', list_id: 'WH-1', type: 'IN',
        reason_code: 'RETURN', sub_type: '판매반품', quantity: 3, created_at: 'SENTINEL_TS', created_by: 'user-1',
        user_name: '김영업', memo: '판매 반품 (SR-001)', branch_uid: 'HQ',
      },
    });
  });

  it('restock 안 함(재고 쓰기 0)', async () => {
    setupOrderAndShipment(false);
    const payload = { shipmentId: 'SH-1', reason_code: 'DEFECT', memo: '폐기', restock: false, items: [{ item_id: 'ITEM-1', qty: 2 }] };
    const hash = computeRequestHash(payload);

    const result = await processSalesReturn({
      company_code: 'COMP-1', uid: 'user-1', userName: '김영업', userRole: 'user', userBranch: 'HQ',
      idempotencyKey: 'KEY1', requestHash: hash, payload,
    });
    expect(result.restocked).toBe(false);

    const stockWrites = writes.filter(w => w.path.includes('Lists') || w.path.includes('Inventory_Transactions'));
    expect(stockWrites).toEqual([]);
  });

  it('같은 키 재요청', async () => {
    const payload = { shipmentId: 'SH-1', reason_code: 'DAMAGED', restock: true, items: [{ item_id: 'ITEM-1', qty: 1 }] };
    const hash = computeRequestHash(payload);

    transaction.get.mockImplementation(async (ref: any) => {
      if (ref.path === returnRef.path) {
        return {
          exists: true,
          data: () => ({ request_hash: hash, return_id: 'SR_KEY1', return_no: 'SR-001', restock: true, branch_id: 'HQ' }),
        };
      }
      return { exists: false, empty: true, docs: [] };
    });

    const result = await processSalesReturn({
      company_code: 'COMP-1', uid: 'user-1', userName: '김영업', userRole: 'user', userBranch: 'HQ',
      idempotencyKey: 'KEY1', requestHash: hash, payload,
    });
    expect(result.idempotent).toBe(true);
    expect(writes).toEqual([]);
  });
});
