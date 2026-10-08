import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PurchaseService } from './purchase.service';
import { POST as tradePurchaseOrdersPOST } from '@/app/api/trade/purchase-orders/route';
import { NextRequest } from 'next/server';
import { verifyUser } from '@/lib/api-auth';

let hasWritten = false;
const mocks = vi.hoisted(() => {
  const transaction = { get: vi.fn(), set: vi.fn(), update: vi.fn(), delete: vi.fn() };
  const runTransaction = vi.fn(async (cb: (tx: any) => Promise<any>) => cb(transaction));
  const doc = vi.fn();
  const collection = vi.fn();
  const getFirestore = vi.fn(() => ({ collection, runTransaction }));
  const generateDocNumber = vi.fn();
  return { transaction, runTransaction, doc, collection, getFirestore, generateDocNumber };
});

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: mocks.getFirestore,
  FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP') },
}));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: mocks.generateDocNumber }));
vi.mock('@/lib/scm/supplierCreditGuard', () => ({ evaluateSupplierCreditRisk: vi.fn(() => ({ isAllowed: true })) }));
vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn(async () => ({ uid: 'uid-tester', status: 200, userData: { company_code: 'COMP-A', role: 'user' } })),
}));

describe('PurchaseService.createOrder', () => {
  const mockOrderRef = { id: 'PO-NEW-123', collection: vi.fn() };
  const mockItemDocRef = { id: 'ITEM-REAL-99' };
  const mockIdempRef = { id: 'idemp-doc' };
  const mockMasterItemRef = { id: 'ITEM-REAL-99' };

  beforeEach(() => {
    vi.clearAllMocks();
    hasWritten = false;
    mocks.transaction.get.mockImplementation(async (ref: any) => {
      if (hasWritten) throw new Error('Firestore transactions require all reads to be executed before all writes.');
      if (ref === mockMasterItemRef || ref?.id === 'ITEM-REAL-99') {
        return { id: 'ITEM-REAL-99', exists: true, data: () => ({ cost: 2000, price: 2000 }) };
      }
      return { exists: false, forEach: vi.fn(), docs: [] };
    });
    mocks.transaction.set.mockImplementation(() => { hasWritten = true; });
    mocks.transaction.update.mockImplementation(() => { hasWritten = true; });
    mocks.transaction.delete.mockImplementation(() => { hasWritten = true; });

    mocks.generateDocNumber.mockImplementation(async ({ transaction }: any) => {
      if (transaction) {
        await transaction.get({ id: 'counter-doc' });
        transaction.set({ id: 'counter-doc' }, { current_seq: 1 });
      }
      return 'PO-20260925-0001';
    });
    mockOrderRef.collection.mockReturnValue({ doc: vi.fn(() => mockItemDocRef) });
    mocks.collection.mockImplementation(() => ({
      doc: vi.fn((docId?: string) => ({
        id: docId || 'doc-id',
        collection: vi.fn((subColl: string) => {
          if (subColl === 'PurchaseOrders') return { doc: vi.fn(() => mockOrderRef) };
          if (subColl === 'System_Idempotency_Logs') return { doc: vi.fn(() => mockIdempRef) };
          if (subColl === 'Clients') return { doc: vi.fn(() => ({ id: 'client-1' })) };
          if (subColl === 'Master_Items') return { doc: vi.fn((id: string) => ({ id, isMasterItem: true })) };
          if (subColl === 'PriceContracts') return { where: vi.fn(() => ({ limit: vi.fn(() => ({ id: 'mock-price-query' })) })) };
          return { doc: vi.fn() };
        }),
      })),
    }));
  });

  it('rejects missing item_id with status 400 and 0 writes', async () => {
    const payload = { idempotency_key: 'idemp-1', vendor_id: 'V-100', vendor_name: 'Vendor', branch_id: 'HQ', expected_date: '2026-10-01', items: [{ item_id: '', quantity: 1, price: 1000 }] };
    await expect(PurchaseService.createOrder('COMP-A', payload as any, 'user-1')).rejects.toMatchObject({ status: 400 });
    expect(mocks.transaction.set).not.toHaveBeenCalled();
    expect(mocks.transaction.update).not.toHaveBeenCalled();
  });

  it('rejects duplicate item_id in items with status 400 and 0 writes', async () => {
    const payload = {
      idempotency_key: 'idemp-dup', vendor_id: 'V-100', vendor_name: 'Vendor', branch_id: 'HQ', expected_date: '2026-10-01',
      items: [{ item_id: 'ITEM-1', quantity: 1, price: 1000 }, { item_id: 'ITEM-1', quantity: 2, price: 1000 }],
    };
    await expect(PurchaseService.createOrder('COMP-A', payload as any, 'user-1')).rejects.toMatchObject({ status: 400 });
    expect(mocks.transaction.set).not.toHaveBeenCalled();
    expect(mocks.transaction.update).not.toHaveBeenCalled();
  });

  it('rejects item_id that exceeds 100 characters with status 400 and 0 writes', async () => {
    const longId = 'A'.repeat(101);
    const payload = {
      idempotency_key: 'idemp-long', vendor_id: 'V-100', vendor_name: 'Vendor', branch_id: 'HQ', expected_date: '2026-10-01',
      items: [{ item_id: longId, item_name: 'Item', quantity: 1, price: 1000 }],
    };
    await expect(PurchaseService.createOrder('COMP-A', payload as any, 'user-1')).rejects.toMatchObject({ status: 400 });
    expect(mocks.transaction.set).not.toHaveBeenCalled();
    expect(mocks.transaction.update).not.toHaveBeenCalled();
  });

  it('trade purchase-orders route returns 500 when error.status is not an integer in 400..599 (e.g. "abc")', async () => {
    vi.mocked(verifyUser).mockResolvedValueOnce({
      status: 200,
      uid: 'uid-tester',
      userData: { uid: 'uid-tester', company_code: 'COMP-A', role: 'master' },
    });
    vi.spyOn(PurchaseService, 'createOrder').mockRejectedValueOnce(Object.assign(new Error('Internal boom'), { status: 'abc' }));
    const payload = {
      idempotency_key: '11111111-1111-4111-8111-111111111111', vendor_id: 'V-100', vendor_name: 'Vendor', branch_id: 'HQ', expected_date: '2026-10-01',
      items: [{ item_id: 'VALID-ITEM', item_name: 'Item', quantity: 1, price: 1000 }],
    };
    const req = new NextRequest('http://localhost:3000/api/trade/purchase-orders', { method: 'POST', body: JSON.stringify(payload) });
    const routeRes = await tradePurchaseOrdersPOST(req);
    expect(routeRes.status).toBe(500);
    const body = await routeRes.json();
    expect(body.error).toBe('발주서 등록 중 서버 오류가 발생했습니다.');
  });

  it('successfully creates PO with PENDING_APPROVAL, supplier_id, and real item_id with no read-after-write', async () => {
    const payload = {
      idempotency_key: 'idemp-success', vendor_id: 'V-200', vendor_name: 'Supplier ABC', branch_id: 'BRANCH-SEOUL', expected_date: '2026-10-15',
      items: [{ item_id: 'ITEM-REAL-99', item_name: 'Part', quantity: 5, price: 2000 }],
    };
    const result = await PurchaseService.createOrder('COMP-A', payload as any, 'uid-tester');
    expect(result).toBe('PO-NEW-123');

    const poSetCall = mocks.transaction.set.mock.calls.find((call: any[]) => call[0] === mockOrderRef);
    expect(poSetCall![1]).toMatchObject({ po_number: 'PO-20260925-0001', supplier_id: 'V-200', branch_id: 'BRANCH-SEOUL', status: 'PENDING_APPROVAL' });

    const itemSetCall = mocks.transaction.set.mock.calls.find((call: any[]) => call[0] === mockItemDocRef);
    expect(itemSetCall![1]).toMatchObject({ item_id: 'ITEM-REAL-99', quantity: 5, price: 2000, total_price: 10000 });
  });
});
