import { beforeEach, describe, expect, it, vi } from 'vitest';
import { executeShipment } from './executeShipment';
import { applyWarehouseUpdates } from './executeShipment.parts';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'SENTINEL_TS' },
}));

interface WriteOp { op: 'update' | 'set'; path: string; data: Record<string, unknown>; }

describe('executeShipment — Golden Tests', () => {
  let writes: WriteOp[] = [];

  const mockTx = {
    get: vi.fn(),
    set: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'set', path: ref.path, data }); }),
    update: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'update', path: ref.path, data }); }),
    delete: vi.fn(),
  };

  const makeDocRef = (path: string, id: string) => ({ id, path, collection: (sub: string) => makeColRef(`${path}/${sub}`) });
  const makeColRef = (path: string) => ({
    path,
    doc: (id = 'mock-id') => makeDocRef(`${path}/${id}`, id),
    where: () => ({ limit: () => ({ path, empty: true, size: 0, docs: [] }) }),
    limit: () => ({ path, empty: true, size: 0, docs: [] }),
  });
  const mockDb = {
    runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(mockTx)),
    collection: (name: string) => makeColRef(name),
  };

  const soRef = makeDocRef('Companies/COMP-A/SalesOrders/SO-1', 'SO-1');
  const soItemRef = makeDocRef('Companies/COMP-A/SalesOrders/SO-1/Items/SOI-1', 'SOI-1');
  const shRef = makeDocRef('Companies/COMP-A/Shipments/SH-1', 'SH-1');
  const whItem1Ref = makeDocRef('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', 'ITEM-1');
  const whItem2Ref = makeDocRef('Companies/COMP-A/Lists/WH-1/Items/ITEM-2', 'ITEM-2');

  beforeEach(() => { vi.clearAllMocks(); writes = []; });

  it('1품목 출하(알람 교차)', async () => {
    mockTx.get.mockImplementation(async (ref: any) => {
      if (ref === shRef) return { exists: false };
      if (ref === soRef) return { exists: true, data: () => ({ order_number: 'SO-101', status: 'WAITING_SHIPMENT', branch_id: 'HQ' }) };
      if (ref.path === 'Companies/COMP-A/SalesOrders/SO-1/Items') {
        return { empty: false, docs: [{ id: 'SOI-1', ref: soItemRef, data: () => ({ item_id: 'ITEM-1', item_name: '부품1', quantity: 3, shipped_qty: 0, price: 1000 }) }] };
      }
      if (ref.path === whItem1Ref.path) return { exists: true, id: 'ITEM-1', ref: whItem1Ref, data: () => ({ item_name: '부품1', quantity: 10, safety_stock: 8, moving_average_cost: 500 }) };
      return { exists: false, empty: true, size: 0, docs: [] };
    });

    await executeShipment(mockDb, {
      company_code: 'COMP-A', salesOrderId: 'SO-1', warehouseId: 'WH-1', requestHash: 'hash-1',
      shipmentRef: shRef, salesOrderRef: soRef, shipmentNo: 'SH-001', uid: 'user-1', userRole: 'master', userBranch: 'HQ', userName: '관리자',
    });

    expect(writes).toEqual([
      { op: 'update', path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-1', data: { quantity: 7, status: '부족', updated_at: 'SENTINEL_TS' } },
      {
        op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/mock-id',
        data: {
          company_code: 'COMP-A', item_id: 'ITEM-1', item_name: '부품1', list_id: 'WH-1', type: 'OUT',
          quantity: 3, previous_quantity: 10, new_quantity: 7, created_at: 'SENTINEL_TS', created_by: 'user-1',
          user_name: '관리자', memo: '수주 출하 (SO-101)', branch_uid: 'HQ',
          is_alarm: true, alarm_type: 'LOW_STOCK', is_read: false, alarm_message: '부품1 재고 부족: 7개 (안전재고 8개)',
        },
      },
      { op: 'update', path: 'Companies/COMP-A/SalesOrders/SO-1/Items/SOI-1', data: { shipped_qty: 3, remaining_qty: 0, updated_at: expect.any(Date) } },
      {
        op: 'set', path: 'Companies/COMP-A/Shipments/SH-1',
        data: {
          shipment_no: 'SH-001', sales_order_id: 'SO-1', sales_order_no: 'SO-101', client_name: '기타',
          branch_id: 'HQ', warehouse_id: 'WH-1', carrier_name: '', tracking_number: '',
          items: [{ item_id: 'ITEM-1', item_name: '부품1', spec: '', qty: 3, unit_price: 1000, total_price: 3000, inventory_item_id: 'ITEM-1', inventory_list_id: 'WH-1' }],
          total_amount: 3000, status: 'SHIPPED', memo: '', client_id: null, supply_amount: 3000, vat: 300,
          shipped_at: expect.any(Date), request_hash: 'hash-1', created_at: expect.any(Date), created_by: 'user-1', branch_uid: 'HQ',
        },
      },
      {
        op: 'set', path: 'Companies/COMP-A/clientReceivables/SALE_SH-1',
        data: {
          type: 'SALE', ref_id: 'SH-1', ref_type: 'SHIPMENT', sales_order_id: 'SO-1', client_id: null, client_name: '기타',
          supply_amount: 3000, vat: 300, amount: 3300, branch_id: 'HQ', branch_uid: 'HQ',
          created_at: expect.any(String), created_by: 'user-1', occurred_at: expect.any(String),
        },
      },
      {
        op: 'update', path: 'Companies/COMP-A/SalesOrders/SO-1',
        data: { items: [{ item_name: '부품1', item_id: 'ITEM-1', quantity: 3, price: 1000, shipped_qty: 3, remaining_qty: 0 }], status: 'SHIPPED', shipped_at: expect.any(Date), updated_at: expect.any(Date) },
      },
    ]);
  });

  it('2품목 출하', async () => {
    mockTx.get.mockImplementation(async (ref: any) => {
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
    });

    await executeShipment(mockDb, {
      company_code: 'COMP-A', salesOrderId: 'SO-1', warehouseId: 'WH-1', requestHash: 'hash-2',
      shipmentRef: shRef, salesOrderRef: soRef, shipmentNo: 'SH-002', uid: 'user-1', userRole: 'master', userBranch: 'HQ', userName: '관리자',
    });

    expect(writes).toHaveLength(9);
    expect(writes[0]).toEqual({ op: 'update', path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-1', data: { quantity: 8, status: '정상', updated_at: 'SENTINEL_TS' } });
    expect(writes[1]).toEqual({
      op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/mock-id',
      data: { company_code: 'COMP-A', item_id: 'ITEM-1', item_name: '부품1', list_id: 'WH-1', type: 'OUT', quantity: 2, previous_quantity: 10, new_quantity: 8, created_at: 'SENTINEL_TS', created_by: 'user-1', user_name: '관리자', memo: '수주 출하 (SO-102)', branch_uid: 'HQ' },
    });
    expect(writes[2]).toEqual({ op: 'update', path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-2', data: { quantity: 6, status: '정상', updated_at: 'SENTINEL_TS' } });
    expect(writes[3]).toEqual({
      op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/mock-id',
      data: { company_code: 'COMP-A', item_id: 'ITEM-2', item_name: '부품2', list_id: 'WH-1', type: 'OUT', quantity: 4, previous_quantity: 10, new_quantity: 6, created_at: 'SENTINEL_TS', created_by: 'user-1', user_name: '관리자', memo: '수주 출하 (SO-102)', branch_uid: 'HQ' },
    });
  });

  it('보류 초과 → 거절·쓰기 0', async () => {
    mockTx.get.mockImplementation(async (ref: any) => {
      if (ref === shRef) return { exists: false };
      if (ref === soRef) return { exists: true, data: () => ({ order_number: 'SO-103', status: 'WAITING_SHIPMENT', branch_id: 'HQ' }) };
      if (ref.path === 'Companies/COMP-A/SalesOrders/SO-1/Items') {
        return { empty: false, docs: [{ id: 'SOI-1', ref: soItemRef, data: () => ({ item_id: 'ITEM-1', item_name: '부품1', quantity: 5, shipped_qty: 0, price: 1000 }) }] };
      }
      if (ref.path === whItem1Ref.path) return { exists: true, id: 'ITEM-1', ref: whItem1Ref, data: () => ({ item_name: '부품1', quantity: 10, qc_hold_qty: 8 }) };
      return { exists: false, empty: true, docs: [] };
    });

    await expect(executeShipment(mockDb, {
      company_code: 'COMP-A', salesOrderId: 'SO-1', warehouseId: 'WH-1', requestHash: 'hash-3',
      shipmentRef: shRef, salesOrderRef: soRef, shipmentNo: 'SH-003', uid: 'user-1', userRole: 'master', userBranch: 'HQ',
    })).rejects.toThrow('재고가 부족합니다');
    expect(writes).toEqual([]);
  });

  it('이미 출하된 건 재요청 → 거절·쓰기 0', async () => {
    const existRef = makeDocRef('Companies/COMP-A/Shipments/SH-EXIST', 'SH-EXIST');
    mockTx.get.mockImplementation(async (ref: any) => {
      if (ref === existRef) return { exists: true, data: () => ({ shipment_no: 'SH-EXIST-01', status: 'SHIPPED' }) };
      return { exists: false, empty: true, docs: [] };
    });

    const res = await executeShipment(mockDb, {
      company_code: 'COMP-A', salesOrderId: 'SO-1', warehouseId: 'WH-1', requestHash: 'hash-4',
      shipmentRef: shRef, salesOrderRef: soRef, shipmentNo: 'SH-EXIST-01', uid: 'user-1', userRole: 'master', userBranch: 'HQ', existingShipmentRef: existRef,
    });
    expect(res.idempotent).toBe(true);
    expect(writes).toEqual([]);
  });
});

describe('executeShipment — same doc buffer accumulation', () => {
  it('출하 요청의 두 품목이 같은 창고 문서로 매칭되면 update의 quantity가 두 차감의 누적값', () => {
    const writes: WriteOp[] = [];
    const mockTx = {
      update: vi.fn((ref: { path: string }, data: any) => writes.push({ op: 'update', path: ref.path, data })),
      set: vi.fn((ref: { path: string }, data: any) => writes.push({ op: 'set', path: ref.path, data })),
    };
    const makeDocRef = (path: string, id: string) => ({ id, path, collection: (sub: string) => makeColRef(`${path}/${sub}`) });
    const makeColRef = (path: string) => ({ path, doc: (id = 'mock-id') => makeDocRef(`${path}/${id}`, id) });
    const mockDb = { collection: (name: string) => makeColRef(name) };

    const sharedRef = makeDocRef('Companies/COMP-A/Lists/WH-1/Items/SHARED-ITEM', 'SHARED-ITEM');
    const whUpdates = [
      { ref: sharedRef, currentQty: 10, shipQty: 2, itemId: 'SHARED-ITEM', itemName: '공통품목' },
      { ref: sharedRef, currentQty: 10, shipQty: 3, itemId: 'SHARED-ITEM', itemName: '공통품목' },
    ];

    applyWarehouseUpdates(mockTx, mockDb, 'COMP-A', 'WH-1', whUpdates, 'user-1', '담당', 'SO-SAME');

    const updateOps = writes.filter(w => w.op === 'update' && w.path === sharedRef.path);
    expect(updateOps).toHaveLength(2);
    expect(updateOps[0].data.quantity).toBe(8);
    expect(updateOps[1].data.quantity).toBe(5);

    const itOps = writes.filter(w => w.op === 'set');
    expect(itOps).toHaveLength(2);
    expect(itOps[0].data).toMatchObject({ quantity: 2, previous_quantity: 10, new_quantity: 8 });
    expect(itOps[1].data).toMatchObject({ quantity: 3, previous_quantity: 8, new_quantity: 5 });
  });
});
