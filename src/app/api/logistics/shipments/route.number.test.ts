import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const transaction = { get: vi.fn(), set: vi.fn(), update: vi.fn(), delete: vi.fn() };
  const runTransaction = vi.fn(async (cb: (tx: any) => Promise<any>) => cb(transaction));
  const doc = vi.fn(), collection = vi.fn(), verifyUser = vi.fn(), checkWritePermission = vi.fn(), checkModuleEntitlement = vi.fn();
  const generateDocNumber = vi.fn();
  return { transaction, runTransaction, doc, collection, verifyUser, checkWritePermission, checkModuleEntitlement, generateDocNumber, db: { collection, runTransaction } };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.db }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP') } }));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: mocks.generateDocNumber }));

import { POST } from './route';

describe('POST /api/logistics/shipments - doc numbering', () => {
  const itemsSubcollectionRef = { id: 'Items-ref' };
  const salesOrderRef = { id: 'SO-1', collection: vi.fn((s: string) => (s === 'Items' ? itemsSubcollectionRef : {})) };
  const shipmentRef = { id: 'SH-NEW' }, txRef = { id: 'TX-1' };
  const whDocRef = { id: 'ITEM-1', collection: vi.fn(() => ({ limit: vi.fn(() => ({ empty: true, docs: [] })) })) };
  const postReq = (b: any) => POST(new NextRequest('http://localhost:3000/api/logistics/shipments', { method: 'POST', body: JSON.stringify(b) }));

  const mockTxGet = (soData: any, whQty = 20) => {
    mocks.transaction.get.mockImplementation(async (ref: any) => {
      if (ref === salesOrderRef) return { exists: !!soData, data: () => soData };
      if (ref === itemsSubcollectionRef) return { empty: true, docs: [] };
      if (ref === whDocRef) return { exists: true, id: 'ITEM-1', ref: whDocRef, data: () => ({ quantity: whQty, item_name: '상품A' }) };
      return { exists: false, empty: true, docs: [] };
    });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: false });
    process.env.NEXT_PUBLIC_SITE_URL = 'http://localhost:3000';
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-ship-1', userData: { company_code: 'COMP-A', branch: 'HQ', role: 'user', rank: '사원', user_name: '물류' } });
    mocks.checkWritePermission.mockResolvedValue(true);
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

  it('uses generateDocNumber instead of Math.random and sets shipment_no', async () => {
    const mathRandomSpy = vi.spyOn(Math, 'random');
    mocks.generateDocNumber.mockResolvedValue('SH-202610-0001');

    mockTxGet({
      order_number: 'ORD-101',
      status: 'CONFIRMED',
      branch_id: 'HQ',
      items: [{ item_id: 'ITEM-1', item_name: '상품A', quantity: 4, shipped_qty: 0, price: 1000 }],
    });

    const res = await postReq({ salesOrderId: 'SO-1', warehouseId: 'WH-CENTRAL' });
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.shipmentNo).toBe('SH-202610-0001');
    expect(mocks.generateDocNumber).toHaveBeenCalledWith({
      company_code: 'COMP-A',
      prefix: 'SH',
    });

    expect(mocks.transaction.set).toHaveBeenCalledWith(
      shipmentRef,
      expect.objectContaining({
        shipment_no: 'SH-202610-0001',
        sales_order_id: 'SO-1',
      })
    );

    expect(mathRandomSpy).not.toHaveBeenCalled();
    mathRandomSpy.mockRestore();
  });
});
