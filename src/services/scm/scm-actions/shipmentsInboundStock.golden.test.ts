import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'SENTINEL_TS', increment: vi.fn((n) => n) },
}));
vi.mock('@/lib/db/processConfirmShipment', () => ({ processConfirmShipment: vi.fn() }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: vi.fn().mockResolvedValue({ allowed: false }) }));
vi.mock('@/lib/finance/postingMode', () => ({
  getPostingMode: vi.fn().mockResolvedValue('AUTO'), resolveEntryStatus: vi.fn().mockReturnValue('POSTED'),
}));
vi.mock('@/lib/finance/monthLock', () => ({
  assertMonthOpen: vi.fn().mockResolvedValue(true), AccountingMonthLockedError: class extends Error {},
}));
vi.mock('./purchaseJournal', () => ({
  preparePurchaseJournal: vi.fn().mockReturnValue({ skipped: 'NO_UNIT_PRICE', missing: [] }), recordPurchaseJournal: vi.fn(),
}));

import { handleInboundCheck } from './shipments';
import { hashRequestBody } from '@/lib/qms/inspectionService';

interface WriteOp { op: 'update' | 'set'; path: string; data: Record<string, unknown>; }

describe('shipmentsInboundStock — Golden Tests', () => {
  let writes: WriteOp[] = [];
  let transaction: any, adminDb: any, companyRef: any;

  const makeDocRef = (path: string, id: string) => ({ id, path, collection: (sub: string) => makeColRef(`${path}/${sub}`) });
  const makeColRef = (path: string) => ({ path, doc: (id = 'mock-id') => makeDocRef(`${path}/${id}`, id), where: () => ({ limit: () => ({ empty: true, docs: [] }) }) });

  const whRef = makeDocRef('Companies/COMP-A/Inventory_Lists/WH-1', 'WH-1');
  const poRef = makeDocRef('Companies/COMP-A/PurchaseOrders/PO-1', 'PO-1');
  const inboundRef = makeDocRef('Companies/COMP-A/InboundOrders/IB_INB-KEY-1', 'IB_INB-KEY-1');
  const whItem1Ref = makeDocRef('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', 'ITEM-1');
  const whItem2Ref = makeDocRef('Companies/COMP-A/Lists/WH-1/Items/ITEM-2', 'ITEM-2');
  const poItem1Ref = makeDocRef('Companies/COMP-A/PurchaseOrders/PO-1/Items/POI-1', 'POI-1');
  const poItem2Ref = makeDocRef('Companies/COMP-A/PurchaseOrders/PO-1/Items/POI-2', 'POI-2');

  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
    transaction = {
      get: vi.fn(),
      set: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'set', path: ref.path, data }); }),
      update: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'update', path: ref.path, data }); }),
      delete: vi.fn(),
    };
    adminDb = {
      runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(transaction)),
      collection: (name: string) => (name === 'Users' ? { doc: () => ({ get: vi.fn(async () => ({ exists: false, data: () => ({}) })) }) } : makeColRef(name)),
    };
    companyRef = {
      collection: (name: string) => {
        if (name === 'PurchaseOrders') return { doc: () => poRef };
        if (name === 'InboundOrders') return { doc: () => inboundRef };
        if (name === 'Inventory_Lists') return { doc: () => whRef };
        if (name === 'Lists') {
          return {
            doc: (whId: string) => ({
              collection: (sub: string) => (sub === 'Items' ? {
                doc: (id: string) => (id === 'ITEM-1' ? whItem1Ref : id === 'ITEM-2' ? whItem2Ref : makeDocRef(`Companies/COMP-A/Lists/${whId}/Items/${id}`, id)),
                where: () => ({ limit: () => ({ empty: true, docs: [] }) }),
              } : makeColRef(`Companies/COMP-A/Lists/${whId}/${sub}`)),
            }),
          };
        }
        return makeColRef(`Companies/COMP-A/${name}`);
      },
    };
  });

  const getCtx = (payloadOverrides: Record<string, unknown> = {}, userData?: Record<string, unknown>) => ({
    payload: {
      order_id: 'PO-1', warehouse_id: 'WH-1', items: [{ item_id: 'ITEM-1', good_qty: 5, defect_qty: 0 }],
      inbound_key: 'INB-KEY-1', ...payloadOverrides,
    },
    companyRef, adminDb, uid: 'user-1', company_code: 'COMP-A', userData,
  });

  it('기존 품목 입고(이동평균 갱신)', async () => {
    (inboundRef as any).get = vi.fn(async () => ({ exists: false }));
    transaction.get.mockImplementation(async (ref: any) => {
      if (ref === inboundRef) return { exists: false };
      if (ref === whRef) return { exists: true, data: () => ({ is_deleted: false, name: '중앙창고' }) };
      if (ref === poRef) return { exists: true, data: () => ({ status: 'APPROVED', supplier_id: 'SUPP-1' }) };
      if (ref.path === 'Companies/COMP-A/PurchaseOrders/PO-1/Items') {
        return { empty: false, docs: [{ id: 'POI-1', ref: poItem1Ref, data: () => ({ item_id: 'ITEM-1', item_name: '부품1', quantity: 10, received_qty: 0, unit_price: 1600 }) }] };
      }
      if (ref.path === whItem1Ref.path) return { exists: true, ref: whItem1Ref, data: () => ({ quantity: 10, safety_stock: 5, moving_average_cost: 1000 }) };
      return { exists: false, empty: true, docs: [] };
    });

    const res = await handleInboundCheck(getCtx({}, { branch_uid: 'B1' }) as any);
    expect(res.status).toBe(200);
    expect(writes).toEqual([
      {
        op: 'set', path: 'Companies/COMP-A/InboundOrders/IB_INB-KEY-1',
        data: {
          order_id: 'PO-1', warehouse_id: 'WH-1', company_code: 'COMP-A', inspected_by: 'user-1',
          status: 'COMPLETED', request_hash: expect.any(String), inbound_key: 'INB-KEY-1',
          created_at: expect.any(String), branch_uid: 'B1', journal_skipped_reason: 'NO_UNIT_PRICE', journal_missing_price_items: [],
        },
      },
      { op: 'set', path: 'Companies/COMP-A/InboundTransactions/mock-id', data: { item_id: 'ITEM-1', qty: 5, type: 'INBOUND', created_at: expect.any(String) } },
      { op: 'update', path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-1', data: { quantity: 15, status: '정상', moving_average_cost: 1200, updated_at: 'SENTINEL_TS' } },
      {
        op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/mock-id',
        data: {
          company_code: 'COMP-A', item_id: 'ITEM-1', item_name: '부품1', list_id: 'WH-1', type: 'IN',
          quantity: 5, previous_quantity: 10, new_quantity: 15, created_at: 'SENTINEL_TS', created_by: 'user-1', memo: '입고 검수 합격 입고 (PO-1)', branch_uid: 'B1',
        },
      },
      { op: 'update', path: 'Companies/COMP-A/PurchaseOrders/PO-1/Items/POI-1', data: { received_qty: 5, updated_at: 'SENTINEL_TS' } },
      { op: 'update', path: 'Companies/COMP-A/PurchaseOrders/PO-1', data: { status: 'PENDING_INBOUND', updated_at: 'SENTINEL_TS' } },
    ]);
  });

  it('신규 품목 생성 입고', async () => {
    (inboundRef as any).get = vi.fn(async () => ({ exists: false }));
    transaction.get.mockImplementation(async (ref: any) => {
      if (ref === inboundRef) return { exists: false };
      if (ref === whRef) return { exists: true, data: () => ({ is_deleted: false, name: '중앙창고' }) };
      if (ref === poRef) return { exists: true, data: () => ({ status: 'APPROVED', supplier_id: 'SUPP-1' }) };
      if (ref.path === 'Companies/COMP-A/PurchaseOrders/PO-1/Items') {
        return { empty: false, docs: [{ id: 'POI-2', ref: poItem2Ref, data: () => ({ item_id: 'ITEM-2', item_name: '신규자재', quantity: 8, received_qty: 0, unit_price: 2000 }) }] };
      }
      return { exists: false, empty: true, docs: [] };
    });

    const res = await handleInboundCheck(getCtx({ items: [{ item_id: 'ITEM-2', good_qty: 8, defect_qty: 0 }] }, { branch_uid: 'B2' }) as any);
    expect(res.status).toBe(200);
    expect(writes).toEqual([
      {
        op: 'set', path: 'Companies/COMP-A/InboundOrders/IB_INB-KEY-1',
        data: {
          order_id: 'PO-1', warehouse_id: 'WH-1', company_code: 'COMP-A', inspected_by: 'user-1',
          status: 'COMPLETED', request_hash: expect.any(String), inbound_key: 'INB-KEY-1',
          created_at: expect.any(String), branch_uid: 'B2', journal_skipped_reason: 'NO_UNIT_PRICE', journal_missing_price_items: [],
        },
      },
      { op: 'set', path: 'Companies/COMP-A/InboundTransactions/mock-id', data: { item_id: 'ITEM-2', qty: 8, type: 'INBOUND', created_at: expect.any(String) } },
      {
        op: 'set', path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-2',
        data: { sku_code: 'ITEM-2', item_name: '신규자재', company_code: 'COMP-A', warehouse_id: 'WH-1', quantity: 8, status: '부족', moving_average_cost: 2000, created_at: 'SENTINEL_TS', updated_at: 'SENTINEL_TS' },
      },
      {
        op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/mock-id',
        data: { company_code: 'COMP-A', item_id: 'ITEM-2', item_name: '신규자재', list_id: 'WH-1', type: 'IN', quantity: 8, previous_quantity: 0, new_quantity: 8, created_at: 'SENTINEL_TS', created_by: 'user-1', memo: '입고 검수 합격 입고 (PO-1)', branch_uid: 'B2' },
      },
      { op: 'update', path: 'Companies/COMP-A/PurchaseOrders/PO-1/Items/POI-2', data: { received_qty: 8, updated_at: 'SENTINEL_TS' } },
      { op: 'update', path: 'Companies/COMP-A/PurchaseOrders/PO-1', data: { received_at: 'SENTINEL_TS', status: 'RECEIVED', updated_at: 'SENTINEL_TS' } },
    ]);
  });

  it('branch_uid 없는 사용자', async () => {
    (inboundRef as any).get = vi.fn(async () => ({ exists: false }));
    transaction.get.mockImplementation(async (ref: any) => {
      if (ref === inboundRef) return { exists: false };
      if (ref === whRef) return { exists: true, data: () => ({ is_deleted: false, name: '중앙창고' }) };
      if (ref === poRef) return { exists: true, data: () => ({ status: 'APPROVED' }) };
      if (ref.path === 'Companies/COMP-A/PurchaseOrders/PO-1/Items') {
        return { empty: false, docs: [{ id: 'POI-1', ref: poItem1Ref, data: () => ({ item_id: 'ITEM-1', item_name: '부품1', quantity: 5, received_qty: 0, unit_price: null }) }] };
      }
      if (ref.path === whItem1Ref.path) return { exists: true, ref: whItem1Ref, data: () => ({ quantity: 5 }) };
      return { exists: false, empty: true, docs: [] };
    });

    const res = await handleInboundCheck(getCtx() as any);
    expect(res.status).toBe(200);
    expect(writes.find(w => w.path === 'Companies/COMP-A/InboundOrders/IB_INB-KEY-1')?.data.branch_uid).toBe('HQ');
    expect(writes.find(w => w.path === 'Companies/COMP-A/Inventory_Transactions/mock-id')?.data.branch_uid).toBe('HQ');
  });

  it('같은 inbound_key 재요청', async () => {
    const ctx = getCtx();
    const reqHash = hashRequestBody({ poId: ctx.payload.order_id, whId: ctx.payload.warehouse_id, items: ctx.payload.items });
    (inboundRef as any).get = vi.fn().mockResolvedValue({
      exists: true, id: 'IB_INB-KEY-1', data: () => ({ request_hash: reqHash, status: 'COMPLETED' }),
    });

    const res = await handleInboundCheck(ctx as any);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.idempotent).toBe(true);
    expect(writes).toEqual([]);
  });
});
