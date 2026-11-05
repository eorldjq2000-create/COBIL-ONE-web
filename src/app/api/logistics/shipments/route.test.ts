import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

let hasWritten = false;
const mocks = vi.hoisted(() => {
  const transaction = { get: vi.fn(), set: vi.fn(), update: vi.fn(), delete: vi.fn() };
  const runTransaction = vi.fn(async (cb: (tx: any) => Promise<any>) => cb(transaction));
  const doc = vi.fn(), collection = vi.fn(), verifyUser = vi.fn(), checkWritePermission = vi.fn(), checkModuleEntitlement = vi.fn();
  return { transaction, runTransaction, doc, collection, verifyUser, checkWritePermission, checkModuleEntitlement, db: { collection, runTransaction } };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.db }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP') } }));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: vi.fn(async () => 'SH-202610-00001') }));

import { POST } from './route';

describe('POST /api/logistics/shipments', () => {
  const itemsSubcollectionRef = { id: 'Items-ref' };
  const salesOrderRef = { id: 'SO-1', collection: vi.fn((s: string) => (s === 'Items' ? itemsSubcollectionRef : {})) };
  const shipmentRef = { id: 'SH-NEW' }, txRef = { id: 'TX-1' };
  const whDocRef = { id: 'ITEM-1', collection: vi.fn(() => ({ limit: vi.fn(() => ({ empty: true, docs: [] })) })) };
  const postReq = (b: any) => POST(new NextRequest('http://localhost:3000/api/logistics/shipments', { method: 'POST', body: JSON.stringify(b) }));

  const mockTxGet = (soData: any, whQty = 20) => {
    mocks.transaction.get.mockImplementation(async (ref: any) => {
      if (hasWritten) throw new Error('Firestore transactions require all reads to be executed before all writes.');
      if (ref === salesOrderRef) return { exists: !!soData, data: () => soData };
      if (ref === itemsSubcollectionRef) return { empty: true, docs: [] };
      if (ref === whDocRef) return { exists: true, id: 'ITEM-1', ref: whDocRef, data: () => ({ quantity: whQty, item_name: '상품A' }) };
      return { exists: false, empty: true, docs: [] };
    });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: false });
    hasWritten = false;
    process.env.NEXT_PUBLIC_SITE_URL = 'http://localhost:3000';
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-ship-1', userData: { company_code: 'COMP-A', branch: 'HQ', role: 'user', rank: '사원', user_name: '물류' } });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.transaction.get.mockImplementation(async () => {
      if (hasWritten) throw new Error('Firestore transactions require all reads to be executed before all writes.');
      return { exists: false, empty: true, docs: [] };
    });
    mocks.transaction.set.mockImplementation(() => { hasWritten = true; });
    mocks.transaction.update.mockImplementation(() => { hasWritten = true; });
    mocks.transaction.delete.mockImplementation(() => { hasWritten = true; });
    mocks.collection.mockImplementation(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn((sub: string) => {
          if (sub === 'SalesOrders') return { doc: vi.fn(() => salesOrderRef) };
          if (sub === 'Shipments') return { doc: vi.fn(() => shipmentRef) };
          if (sub === 'Inventory_Transactions') return { doc: vi.fn(() => txRef) };
          if (sub === 'Inventory_Lists') return { doc: vi.fn((id?: string) => ({ get: vi.fn(async () => ({ exists: id === 'WH-CENTRAL', data: () => ({ is_deleted: false, list_name: '중앙창고' }) })) })) };
          if (sub === 'Lists') return { doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => whDocRef), where: vi.fn(() => ({ limit: vi.fn(() => ({})) })) })) })) };
          return { doc: vi.fn() };
        }),
      })),
    }));
  });

  it('rejects missing warehouseId with 400 and 0 writes', async () => {
    const res = await postReq({ salesOrderId: 'SO-1', items: [{ item_id: 'ITEM-1', qty: 1 }] });
    expect(res.status).toBe(400);
    expect(mocks.runTransaction).not.toHaveBeenCalled();
    expect(mocks.transaction.set).not.toHaveBeenCalled();
  });

  it('rejects non-existent warehouse in Inventory_Lists with 400 and 0 writes', async () => {
    const res = await postReq({ salesOrderId: 'SO-1', warehouseId: 'NON-EXISTENT', items: [{ item_id: 'ITEM-1', qty: 1 }] });
    expect(res.status).toBe(400);
    expect(mocks.runTransaction).not.toHaveBeenCalled();
  });

  it('rejects user without canManageWarehouse permission with 403 and 0 writes', async () => {
    mocks.checkWritePermission.mockResolvedValue(false);
    const res = await postReq({ salesOrderId: 'SO-1', warehouseId: 'WH-CENTRAL', items: [{ item_id: 'ITEM-1', qty: 1 }] });
    expect(res.status).toBe(403);
    expect(mocks.runTransaction).not.toHaveBeenCalled();
  });

  it('rejects when sales order status is CANCELED, CANCELLED, or REJECTED with 409 and 0 writes', async () => {
    for (const status of ['CANCELED', 'CANCELLED', 'REJECTED']) {
      vi.clearAllMocks(); hasWritten = false;
      mockTxGet({ status, branch_id: 'HQ' });
      const res = await postReq({ salesOrderId: 'SO-1', warehouseId: 'WH-CENTRAL', items: [{ item_id: 'ITEM-1', qty: 1 }] });
      expect(res.status).toBe(409);
      expect(mocks.transaction.set).not.toHaveBeenCalled();
    }
  });

  it('rejects same item requested twice with 400 and 0 writes', async () => {
    const res = await postReq({ salesOrderId: 'SO-1', warehouseId: 'WH-CENTRAL', items: [{ item_id: 'ITEM-1', qty: 1 }, { item_id: 'ITEM-1', qty: 2 }] });
    expect(res.status).toBe(400);
    expect(mocks.runTransaction).not.toHaveBeenCalled();
  });

  it('rejects when sales order has no items with 400 and 0 writes', async () => {
    mockTxGet({ status: 'CONFIRMED', items: [] });
    const res = await postReq({ salesOrderId: 'SO-1', warehouseId: 'WH-CENTRAL', items: [{ item_id: 'ITEM-1', qty: 1 }] });
    expect(res.status).toBe(400);
    expect(mocks.transaction.set).not.toHaveBeenCalled();
  });

  it('rejects when warehouse stock is insufficient with 409 and 0 writes', async () => {
    mockTxGet({ status: 'CONFIRMED', branch_id: 'HQ', items: [{ item_id: 'ITEM-1', item_name: '상품A', quantity: 10, shipped_qty: 0 }] }, 2);
    const res = await postReq({ salesOrderId: 'SO-1', warehouseId: 'WH-CENTRAL', items: [{ item_id: 'ITEM-1', item_name: '상품A', qty: 5, unit_price: 1000 }] });
    expect(res.status).toBe(409);
    expect(mocks.transaction.set).not.toHaveBeenCalled();
  });

  it('deducts warehouse inventory and writes Inventory_Transactions on valid shipment', async () => {
    mockTxGet({ order_number: 'ORD-101', status: 'CONFIRMED', branch_id: 'HQ', items: [{ item_id: 'ITEM-1', item_name: '상품A', quantity: 4, shipped_qty: 0, price: 1000 }] }, 20);
    const res = await postReq({ salesOrderId: 'SO-1', warehouseId: 'WH-CENTRAL' });
    expect(res.status).toBe(200);
    expect(mocks.transaction.update).toHaveBeenCalledWith(whDocRef, expect.objectContaining({ quantity: 16 }));
    expect(mocks.transaction.set).toHaveBeenCalledWith(txRef, expect.objectContaining({ type: 'OUT', quantity: 4, previous_quantity: 20, new_quantity: 16 }));
  });

  it('reshipment: ships only remaining quantity when items already have shipped_qty', async () => {
    mockTxGet({ order_number: 'ORD-102', status: 'PARTIAL_SHIPPED', branch_id: 'HQ', items: [{ item_id: 'ITEM-1', item_name: '상품A', quantity: 10, shipped_qty: 6, price: 1000 }] }, 20);
    const res = await postReq({ salesOrderId: 'SO-1', warehouseId: 'WH-CENTRAL' });
    expect(res.status).toBe(200);
    expect(mocks.transaction.update).toHaveBeenCalledWith(whDocRef, expect.objectContaining({ quantity: 16 }));
  });

  it('rejects order with no branch when accessed by branch user with 403 and 0 writes', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-busan', userData: { company_code: 'COMP-A', branch: 'BRANCH-BUSAN', role: 'user', rank: '과장', user_name: '부산' } });
    mockTxGet({ order_number: 'ORD-HQ-NOBRANCH', status: 'CONFIRMED', branch_id: '', items: [{ item_id: 'ITEM-1', quantity: 5, shipped_qty: 0 }] });
    const res = await postReq({ salesOrderId: 'SO-1', warehouseId: 'WH-CENTRAL' });
    expect(res.status).toBe(403);
    expect(mocks.transaction.set).not.toHaveBeenCalled();
  });

  it('returns 500 when error.status is a non-integer string like "abc"', async () => {
    mocks.transaction.get.mockImplementation(async (ref: any) => {
      if (hasWritten) throw new Error('Firestore transactions require all reads to be executed before all writes.');
      if (ref === salesOrderRef) throw Object.assign(new Error('Crash'), { status: 'abc' });
      return { exists: false, empty: true, docs: [] };
    });
    const res = await postReq({ salesOrderId: 'SO-1', warehouseId: 'WH-CENTRAL' });
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe('출하 처리 중 서버 오류가 발생했습니다.');
  });

  it('partial shipment: ships 4 of 10, sets status to PARTIALLY_SHIPPED, and deducts 4 from warehouse', async () => {
    mockTxGet({ order_number: 'ORD-PARTIAL-1', status: 'CONFIRMED', branch_id: 'HQ', items: [{ item_id: 'ITEM-1', item_name: '상품A', quantity: 10, shipped_qty: 0, price: 1000 }] }, 20);
    const res = await postReq({ salesOrderId: 'SO-1', warehouseId: 'WH-CENTRAL', lines: [{ item_key: 'ITEM-1', qty: 4 }] });
    expect(res.status).toBe(200);
    expect(mocks.transaction.update).toHaveBeenCalledWith(whDocRef, expect.objectContaining({ quantity: 16 }));
    expect(mocks.transaction.set).toHaveBeenCalledWith(txRef, expect.objectContaining({ type: 'OUT', quantity: 4, previous_quantity: 20, new_quantity: 16 }));
    expect(mocks.transaction.update).toHaveBeenCalledWith(salesOrderRef, expect.objectContaining({
      status: 'PARTIALLY_SHIPPED', items: [expect.objectContaining({ item_id: 'ITEM-1', shipped_qty: 4, remaining_qty: 6 })],
    }));
  });

  it('subsequent shipment: ships remaining 6 of 10 and updates status to SHIPPED', async () => {
    mockTxGet({ order_number: 'ORD-PARTIAL-2', status: 'PARTIALLY_SHIPPED', branch_id: 'HQ', items: [{ item_id: 'ITEM-1', item_name: '상품A', quantity: 10, shipped_qty: 4, price: 1000 }] }, 16);
    const res = await postReq({ salesOrderId: 'SO-1', warehouseId: 'WH-CENTRAL', lines: [{ item_key: 'ITEM-1', qty: 6 }] });
    expect(res.status).toBe(200);
    expect(mocks.transaction.update).toHaveBeenCalledWith(whDocRef, expect.objectContaining({ quantity: 10 }));
    expect(mocks.transaction.update).toHaveBeenCalledWith(salesOrderRef, expect.objectContaining({
      status: 'SHIPPED', items: [expect.objectContaining({ item_id: 'ITEM-1', shipped_qty: 10, remaining_qty: 0 })],
    }));
  });

  it('rejects when requested line qty exceeds remaining qty with 400 and 0 writes', async () => {
    mockTxGet({ order_number: 'ORD-EXCEED', status: 'CONFIRMED', branch_id: 'HQ', items: [{ item_id: 'ITEM-1', item_name: '상품A', quantity: 5, shipped_qty: 2, price: 1000 }] }, 20);
    const res = await postReq({ salesOrderId: 'SO-1', warehouseId: 'WH-CENTRAL', lines: [{ item_key: 'ITEM-1', qty: 4 }] });
    expect(res.status).toBe(400);
    expect(mocks.transaction.set).not.toHaveBeenCalled();
  });

  it('rejects partial shipment when warehouse stock is insufficient with 409 and 0 writes', async () => {
    mockTxGet({ order_number: 'ORD-STOCK', status: 'CONFIRMED', branch_id: 'HQ', items: [{ item_id: 'ITEM-1', item_name: '상품A', quantity: 10, shipped_qty: 0, price: 1000 }] }, 2);
    const res = await postReq({ salesOrderId: 'SO-1', warehouseId: 'WH-CENTRAL', lines: [{ item_key: 'ITEM-1', qty: 4 }] });
    expect(res.status).toBe(409);
    expect(mocks.transaction.set).not.toHaveBeenCalled();
  });

  it('rejects duplicate item_key in lines with 400 and 0 writes', async () => {
    const res = await postReq({ salesOrderId: 'SO-1', warehouseId: 'WH-CENTRAL', lines: [{ item_key: 'ITEM-1', qty: 2 }, { item_key: 'ITEM-1', qty: 3 }] });
    expect(res.status).toBe(400);
    expect(mocks.runTransaction).not.toHaveBeenCalled();
  });

  it('allows caller with branch "본사" to ship order with branch "HQ"', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-hq-staff', userData: { company_code: 'COMP-A', branch: '본사', role: 'user', rank: '사원', user_name: '본사' } });
    mockTxGet({ order_number: 'ORD-HQ', status: 'CONFIRMED', branch_id: 'HQ', items: [{ item_id: 'ITEM-1', item_name: '상품A', quantity: 2, shipped_qty: 0, price: 1000 }] }, 10);
    const res = await postReq({ salesOrderId: 'SO-1', warehouseId: 'WH-CENTRAL' });
    expect(res.status).toBe(200);
    expect(mocks.transaction.update).toHaveBeenCalled();
  });
});
