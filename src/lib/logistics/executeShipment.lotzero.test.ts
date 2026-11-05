import { beforeEach, describe, expect, it, vi } from 'vitest';
import { executeShipment } from './executeShipment';

vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'SENTINEL_TS' } }));

interface WriteOp { op: 'update' | 'set'; path: string; data: Record<string, unknown>; }

function assertNoUndefined(obj: unknown, path = ''): void {
  if (obj === undefined) throw new Error(`Found undefined at ${path}`);
  if (obj !== null && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      if (v === undefined) throw new Error(`Found undefined key "${k}" at ${path || 'root'}`);
      assertNoUndefined(v, path ? `${path}.${k}` : k);
    }
  }
}

const DOC_KEYS_NEW = ['branch_id', 'branch_uid', 'carrier_name', 'client_id', 'client_name', 'created_at', 'created_by', 'items', 'memo', 'request_hash', 'sales_order_id', 'sales_order_no', 'shipment_no', 'shipped_at', 'status', 'supply_amount', 'total_amount', 'tracking_number', 'vat', 'warehouse_id'].sort();
const DOC_KEYS_EXISTING = ['branch_id', 'carrier_name', 'client_id', 'client_name', 'items', 'memo', 'request_hash', 'sales_order_id', 'sales_order_no', 'shipment_no', 'shipped_at', 'status', 'status_history', 'supply_amount', 'total_amount', 'tracking_number', 'updated_at', 'updated_by', 'vat', 'warehouse_id'].sort();
const ITEM_KEYS = ['inventory_item_id', 'inventory_list_id', 'item_id', 'item_name', 'qty', 'spec', 'total_price', 'unit_price'].sort();
const RES_KEYS = ['shipmentId', 'shipmentNo'].sort();

describe('executeShipment — LOT 없는 출하 바이트 고정 시험 (L4-z)', () => {
  let writes: WriteOp[] = [];
  let reads: string[] = [];
  let resolver: (ref: any) => Promise<any> = async () => ({ exists: false, empty: true, docs: [] });

  const makeDocRef = (path: string, id: string) => ({ id, path, collection: (sub: string) => makeColRef(`${path}/${sub}`) });
  const makeColRef = (path: string) => ({
    path, doc: (id = 'mock-id') => makeDocRef(`${path}/${id}`, id),
    where: () => ({ limit: () => ({ path }), where: () => { throw new Error('Multi-stage where query not allowed'); } }),
    limit: () => ({ path, empty: true, size: 0, docs: [] }),
  });
  const mockTx = {
    get: vi.fn(async (ref: any) => { reads.push(ref.path); return resolver(ref); }),
    set: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'set', path: ref.path, data }); }),
    update: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'update', path: ref.path, data }); }),
    delete: vi.fn(),
  };
  const mockDb = { runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(mockTx)), collection: (n: string) => makeColRef(n) };

  const soRef = makeDocRef('Companies/COMP-A/SalesOrders/SO-1', 'SO-1');
  const soItemRef = makeDocRef('Companies/COMP-A/SalesOrders/SO-1/Items/SOI-1', 'SOI-1');
  const shRef = makeDocRef('Companies/COMP-A/Shipments/SH-1', 'SH-1');
  const whItem1Ref = makeDocRef('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', 'ITEM-1');
  const whItem2Ref = makeDocRef('Companies/COMP-A/Lists/WH-1/Items/ITEM-2', 'ITEM-2');

  function verifyKeysAndNoUndefined(w: WriteOp[], res: any, docKeys: string[]) {
    const sh = w.find(x => x.op === 'set' && x.path === shRef.path)!;
    expect(Object.keys(sh.data).sort()).toStrictEqual(docKeys);
    for (const it of sh.data.items as any[]) expect(Object.keys(it).sort()).toStrictEqual(ITEM_KEYS);
    expect(Object.keys(res).sort()).toStrictEqual(RES_KEYS);
    w.forEach(x => assertNoUndefined(x.data, x.path));
  }

  beforeEach(() => { vi.clearAllMocks(); writes = []; reads = []; });

  it('1품목 출하(알람 교차) — LOT 없는 출하', async () => {
    resolver = async (ref: any) => {
      if (ref === shRef) return { exists: false };
      if (ref === soRef) return { exists: true, data: () => ({ order_number: 'SO-101', status: 'WAITING_SHIPMENT', branch_id: 'HQ' }) };
      if (ref.path === 'Companies/COMP-A/SalesOrders/SO-1/Items') {
        return { empty: false, docs: [{ id: 'SOI-1', ref: soItemRef, data: () => ({ item_id: 'ITEM-1', item_name: '부품1', quantity: 3, shipped_qty: 0, price: 1000 }) }] };
      }
      if (ref.path === whItem1Ref.path) return { exists: true, id: 'ITEM-1', ref: whItem1Ref, data: () => ({ item_name: '부품1', quantity: 10, safety_stock: 8, moving_average_cost: 500 }) };
      return { exists: false, empty: true, size: 0, docs: [] };
    };

    const res = await executeShipment(mockDb, {
      company_code: 'COMP-A', salesOrderId: 'SO-1', warehouseId: 'WH-1', requestHash: 'hash-1',
      shipmentRef: shRef, salesOrderRef: soRef, shipmentNo: 'SH-001', uid: 'user-1', userRole: 'master', userBranch: 'HQ', userName: '관리자',
    });

    expect(reads).toStrictEqual([
      'Companies/COMP-A/SalesOrders/SO-1', 'Companies/COMP-A/SalesOrders/SO-1/Items',
      'Companies/COMP-A/Lists/WH-1/Items/ITEM-1', 'Companies/COMP-A/Lists/WH-1/Items/ITEM-1',
      'Companies/COMP-A/Lists/WH-1/Items/ITEM-1/Serials',
    ]);

    expect(writes).toStrictEqual([
      { op: 'update', path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-1', data: { quantity: 7, status: '부족', updated_at: 'SENTINEL_TS' } },
      { op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/mock-id', data: { company_code: 'COMP-A', item_id: 'ITEM-1', item_name: '부품1', list_id: 'WH-1', type: 'OUT', quantity: 3, previous_quantity: 10, new_quantity: 7, created_at: 'SENTINEL_TS', created_by: 'user-1', user_name: '관리자', memo: '수주 출하 (SO-101)', branch_uid: 'HQ', is_alarm: true, alarm_type: 'LOW_STOCK', is_read: false, alarm_message: '부품1 재고 부족: 7개 (안전재고 8개)' } },
      { op: 'update', path: 'Companies/COMP-A/SalesOrders/SO-1/Items/SOI-1', data: { shipped_qty: 3, remaining_qty: 0, updated_at: expect.any(Date) } },
      {
        op: 'set', path: 'Companies/COMP-A/Shipments/SH-1',
        data: {
          shipment_no: 'SH-001', sales_order_id: 'SO-1', sales_order_no: 'SO-101', client_name: '기타', branch_id: 'HQ', warehouse_id: 'WH-1', carrier_name: '', tracking_number: '',
          items: [{ item_id: 'ITEM-1', item_name: '부품1', spec: '', qty: 3, unit_price: 1000, total_price: 3000, inventory_item_id: 'ITEM-1', inventory_list_id: 'WH-1' }],
          total_amount: 3000, status: 'SHIPPED', memo: '', client_id: null, supply_amount: 3000, vat: 300, shipped_at: expect.any(Date), request_hash: 'hash-1', created_at: expect.any(Date), created_by: 'user-1', branch_uid: 'HQ',
        },
      },
      { op: 'set', path: 'Companies/COMP-A/clientReceivables/SALE_SH-1', data: { type: 'SALE', ref_id: 'SH-1', ref_type: 'SHIPMENT', sales_order_id: 'SO-1', client_id: null, client_name: '기타', supply_amount: 3000, vat: 300, amount: 3300, branch_id: 'HQ', branch_uid: 'HQ', created_at: expect.any(String), created_by: 'user-1', occurred_at: expect.any(String) } },
      { op: 'update', path: 'Companies/COMP-A/SalesOrders/SO-1', data: { items: [{ item_name: '부품1', item_id: 'ITEM-1', quantity: 3, price: 1000, shipped_qty: 3, remaining_qty: 0 }], status: 'SHIPPED', shipped_at: expect.any(Date), updated_at: expect.any(Date) } },
    ]);

    verifyKeysAndNoUndefined(writes, res, DOC_KEYS_NEW);
  });

  it('2품목 출하 — LOT 없는 출하', async () => {
    resolver = async (ref: any) => {
      if (ref === shRef) return { exists: false };
      if (ref === soRef) return { exists: true, data: () => ({ order_number: 'SO-102', status: 'WAITING_SHIPMENT', branch_id: 'HQ' }) };
      if (ref.path === 'Companies/COMP-A/SalesOrders/SO-1/Items') {
        return {
          empty: false,
          docs: [
            { id: 'SOI-1', ref: soItemRef, data: () => ({ item_id: 'ITEM-1', item_name: '부품1', quantity: 2, shipped_qty: 0, price: 1000 }) },
            { id: 'SOI-2', ref: makeDocRef('Companies/COMP-A/SalesOrders/SO-1/Items/SOI-2', 'SOI-2'), data: () => ({ item_id: 'ITEM-2', item_name: '부품2', quantity: 4, shipped_qty: 0, price: 2000 }) },
          ],
        };
      }
      if (ref.path === whItem1Ref.path) return { exists: true, id: 'ITEM-1', ref: whItem1Ref, data: () => ({ item_name: '부품1', quantity: 10, safety_stock: 5 }) };
      if (ref.path === whItem2Ref.path) return { exists: true, id: 'ITEM-2', ref: whItem2Ref, data: () => ({ item_name: '부품2', quantity: 10, safety_stock: 5 }) };
      return { exists: false, empty: true, size: 0, docs: [] };
    };

    const res = await executeShipment(mockDb, {
      company_code: 'COMP-A', salesOrderId: 'SO-1', warehouseId: 'WH-1', requestHash: 'hash-2',
      shipmentRef: shRef, salesOrderRef: soRef, shipmentNo: 'SH-002', uid: 'user-1', userRole: 'master', userBranch: 'HQ', userName: '관리자',
    });

    expect(reads).toStrictEqual([
      'Companies/COMP-A/SalesOrders/SO-1', 'Companies/COMP-A/SalesOrders/SO-1/Items',
      'Companies/COMP-A/Lists/WH-1/Items/ITEM-1', 'Companies/COMP-A/Lists/WH-1/Items/ITEM-2',
      'Companies/COMP-A/Lists/WH-1/Items/ITEM-1', 'Companies/COMP-A/Lists/WH-1/Items/ITEM-1/Serials', 'Companies/COMP-A/Lists/WH-1/Items/ITEM-2', 'Companies/COMP-A/Lists/WH-1/Items/ITEM-2/Serials',
    ]);

    expect(writes).toStrictEqual([
      { op: 'update', path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-1', data: { quantity: 8, status: '정상', updated_at: 'SENTINEL_TS' } },
      { op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/mock-id', data: { company_code: 'COMP-A', item_id: 'ITEM-1', item_name: '부품1', list_id: 'WH-1', type: 'OUT', quantity: 2, previous_quantity: 10, new_quantity: 8, created_at: 'SENTINEL_TS', created_by: 'user-1', user_name: '관리자', memo: '수주 출하 (SO-102)', branch_uid: 'HQ' } },
      { op: 'update', path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-2', data: { quantity: 6, status: '정상', updated_at: 'SENTINEL_TS' } },
      { op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/mock-id', data: { company_code: 'COMP-A', item_id: 'ITEM-2', item_name: '부품2', list_id: 'WH-1', type: 'OUT', quantity: 4, previous_quantity: 10, new_quantity: 6, created_at: 'SENTINEL_TS', created_by: 'user-1', user_name: '관리자', memo: '수주 출하 (SO-102)', branch_uid: 'HQ' } },
      { op: 'update', path: 'Companies/COMP-A/SalesOrders/SO-1/Items/SOI-1', data: { shipped_qty: 2, remaining_qty: 0, updated_at: expect.any(Date) } },
      { op: 'update', path: 'Companies/COMP-A/SalesOrders/SO-1/Items/SOI-2', data: { shipped_qty: 4, remaining_qty: 0, updated_at: expect.any(Date) } },
      {
        op: 'set', path: 'Companies/COMP-A/Shipments/SH-1',
        data: {
          shipment_no: 'SH-002', sales_order_id: 'SO-1', sales_order_no: 'SO-102', client_name: '기타', branch_id: 'HQ', warehouse_id: 'WH-1', carrier_name: '', tracking_number: '',
          items: [
            { item_id: 'ITEM-1', item_name: '부품1', spec: '', qty: 2, unit_price: 1000, total_price: 2000, inventory_item_id: 'ITEM-1', inventory_list_id: 'WH-1' },
            { item_id: 'ITEM-2', item_name: '부품2', spec: '', qty: 4, unit_price: 2000, total_price: 8000, inventory_item_id: 'ITEM-2', inventory_list_id: 'WH-1' },
          ],
          total_amount: 10000, status: 'SHIPPED', memo: '', client_id: null, supply_amount: 10000, vat: 1000, shipped_at: expect.any(Date), request_hash: 'hash-2', created_at: expect.any(Date), created_by: 'user-1', branch_uid: 'HQ',
        },
      },
      { op: 'set', path: 'Companies/COMP-A/clientReceivables/SALE_SH-1', data: { type: 'SALE', ref_id: 'SH-1', ref_type: 'SHIPMENT', sales_order_id: 'SO-1', client_id: null, client_name: '기타', supply_amount: 10000, vat: 1000, amount: 11000, branch_id: 'HQ', branch_uid: 'HQ', created_at: expect.any(String), created_by: 'user-1', occurred_at: expect.any(String) } },
      { op: 'update', path: 'Companies/COMP-A/SalesOrders/SO-1', data: { items: [{ item_name: '부품1', item_id: 'ITEM-1', quantity: 2, price: 1000, shipped_qty: 2, remaining_qty: 0 }, { item_name: '부품2', item_id: 'ITEM-2', quantity: 4, price: 2000, shipped_qty: 4, remaining_qty: 0 }], status: 'SHIPPED', shipped_at: expect.any(Date), updated_at: expect.any(Date) } },
    ]);

    verifyKeysAndNoUndefined(writes, res, DOC_KEYS_NEW);
  });

  it('확정 경로(READY 출하 지시 확정) — LOT 없는 출하', async () => {
    resolver = async (ref: any) => {
      if (ref.path === shRef.path) {
        return { exists: true, data: () => ({ shipment_no: 'SH-001', status: 'READY', status_history: [{ status: 'READY', at: new Date('2026-10-10T00:00:00Z'), by: 'user-0' }] }) };
      }
      if (ref === soRef) return { exists: true, data: () => ({ order_number: 'SO-101', status: 'WAITING_SHIPMENT', branch_id: 'HQ' }) };
      if (ref.path === 'Companies/COMP-A/SalesOrders/SO-1/Items') {
        return { empty: false, docs: [{ id: 'SOI-1', ref: soItemRef, data: () => ({ item_id: 'ITEM-1', item_name: '부품1', quantity: 3, shipped_qty: 0, price: 1000 }) }] };
      }
      if (ref.path === whItem1Ref.path) return { exists: true, id: 'ITEM-1', ref: whItem1Ref, data: () => ({ item_name: '부품1', quantity: 10, safety_stock: 8, moving_average_cost: 500 }) };
      return { exists: false, empty: true, size: 0, docs: [] };
    };

    const res = await executeShipment(mockDb, {
      company_code: 'COMP-A', salesOrderId: 'SO-1', warehouseId: 'WH-1', requestHash: 'hash-ready',
      shipmentRef: shRef, salesOrderRef: soRef, shipmentNo: 'SH-001', uid: 'user-1', userRole: 'master', userBranch: 'HQ', userName: '관리자',
      existingShipmentRef: shRef,
    });

    expect(reads).toStrictEqual([
      'Companies/COMP-A/Shipments/SH-1', 'Companies/COMP-A/SalesOrders/SO-1',
      'Companies/COMP-A/SalesOrders/SO-1/Items', 'Companies/COMP-A/Lists/WH-1/Items/ITEM-1',
      'Companies/COMP-A/Lists/WH-1/Items/ITEM-1', 'Companies/COMP-A/Lists/WH-1/Items/ITEM-1/Serials',
    ]);

    expect(writes).toStrictEqual([
      { op: 'update', path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-1', data: { quantity: 7, status: '부족', updated_at: 'SENTINEL_TS' } },
      { op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/mock-id', data: { company_code: 'COMP-A', item_id: 'ITEM-1', item_name: '부품1', list_id: 'WH-1', type: 'OUT', quantity: 3, previous_quantity: 10, new_quantity: 7, created_at: 'SENTINEL_TS', created_by: 'user-1', user_name: '관리자', memo: '수주 출하 (SO-101)', branch_uid: 'HQ', is_alarm: true, alarm_type: 'LOW_STOCK', is_read: false, alarm_message: '부품1 재고 부족: 7개 (안전재고 8개)' } },
      { op: 'update', path: 'Companies/COMP-A/SalesOrders/SO-1/Items/SOI-1', data: { shipped_qty: 3, remaining_qty: 0, updated_at: expect.any(Date) } },
      {
        op: 'set', path: 'Companies/COMP-A/Shipments/SH-1',
        data: {
          shipment_no: 'SH-001', sales_order_id: 'SO-1', sales_order_no: 'SO-101', client_name: '기타', branch_id: 'HQ', warehouse_id: 'WH-1', carrier_name: '', tracking_number: '',
          items: [{ item_id: 'ITEM-1', item_name: '부품1', spec: '', qty: 3, unit_price: 1000, total_price: 3000, inventory_item_id: 'ITEM-1', inventory_list_id: 'WH-1' }],
          total_amount: 3000, status: 'SHIPPED', memo: '', client_id: null, supply_amount: 3000, vat: 300, shipped_at: expect.any(Date), request_hash: 'hash-ready',
          status_history: [{ status: 'READY', at: expect.any(Date), by: 'user-0' }, { status: 'SHIPPED', at: expect.any(Date), by: 'user-1' }],
          updated_at: expect.any(Date), updated_by: 'user-1',
        },
      },
      { op: 'set', path: 'Companies/COMP-A/clientReceivables/SALE_SH-1', data: { type: 'SALE', ref_id: 'SH-1', ref_type: 'SHIPMENT', sales_order_id: 'SO-1', client_id: null, client_name: '기타', supply_amount: 3000, vat: 300, amount: 3300, branch_id: 'HQ', branch_uid: 'HQ', created_at: expect.any(String), created_by: 'user-1', occurred_at: expect.any(String) } },
      { op: 'update', path: 'Companies/COMP-A/SalesOrders/SO-1', data: { items: [{ item_name: '부품1', item_id: 'ITEM-1', quantity: 3, price: 1000, shipped_qty: 3, remaining_qty: 0 }], status: 'SHIPPED', shipped_at: expect.any(Date), updated_at: expect.any(Date) } },
    ]);

    verifyKeysAndNoUndefined(writes, res, DOC_KEYS_EXISTING);
  });
});
