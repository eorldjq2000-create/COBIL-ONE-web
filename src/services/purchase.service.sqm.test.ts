import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PurchaseService } from './purchase.service';
import type { PurchaseOrderPayload } from '@/validators/scm.schema';

const mocks = vi.hoisted(() => {
  const transaction = { get: vi.fn(), set: vi.fn(), update: vi.fn(), delete: vi.fn() };
  const runTransaction = vi.fn(async (cb: (tx: any) => Promise<any>) => cb(transaction));
  const doc = vi.fn();
  const collection = vi.fn();
  const getFirestore = vi.fn(() => ({ collection, runTransaction }));
  const generateDocNumber = vi.fn();
  const getSqmPoPolicy = vi.fn();
  const evaluateSupplierQuality = vi.fn();
  return { transaction, runTransaction, doc, collection, getFirestore, generateDocNumber, getSqmPoPolicy, evaluateSupplierQuality };
});

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: mocks.getFirestore,
  FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP') },
}));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: mocks.generateDocNumber.mockResolvedValue('PO-20261009-001') }));
vi.mock('@/lib/scm/supplierCreditGuard', () => ({ evaluateSupplierCreditRisk: vi.fn(() => ({ isAllowed: true })) }));
vi.mock('@/lib/scm/procurementPolicy', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    getSqmPoPolicy: mocks.getSqmPoPolicy,
  };
});
vi.mock('@/lib/qms/supplierQualityEngine', () => ({
  evaluateSupplierQuality: mocks.evaluateSupplierQuality,
}));

describe('PurchaseService SQM Guard (purchase.service.sqm.test.ts)', () => {
  let hasWritten = false;
  let orderSavedData: any = null;
  const mockOrderRef = { id: 'PO-NEW-1', collection: vi.fn(() => ({ doc: vi.fn(() => ({})) })) };
  const mockIdempRef = { id: 'idemp-sqm-1' };
  const mockClientRef = { id: 'client-1' };

  const basePayload: PurchaseOrderPayload = {
    vendor_id: 'VENDOR-1',
    vendor_name: '테스트공급사',
    branch_id: 'HQ',
    expected_date: '2026-10-15',
    idempotency_key: 'idemp-sqm-1',
    items: [{ item_id: 'ITEM-1', item_name: '테스트품목', quantity: 5, price: 1000 }],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    hasWritten = false;
    orderSavedData = null;
    mockOrderRef.collection.mockReturnValue({ doc: vi.fn(() => ({ id: 'mock-item' })) });
    mocks.collection.mockImplementation(() => ({
      doc: vi.fn((docId?: string) => ({
        id: docId || 'doc-id',
        collection: vi.fn((subColl: string) => {
          if (subColl === 'PurchaseOrders') return { doc: vi.fn(() => mockOrderRef) };
          if (subColl === 'System_Idempotency_Logs') return { doc: vi.fn(() => mockIdempRef) };
          if (subColl === 'Clients') return { doc: vi.fn(() => mockClientRef) };
          if (subColl === 'PriceContracts') return { where: vi.fn(() => ({ limit: vi.fn(() => ({ where: true })) })) };
          return { doc: vi.fn(() => ({})) };
        }),
      })),
    }));
    mocks.transaction.set.mockImplementation((ref: any, data: any) => {
      hasWritten = true;
      if (ref === mockOrderRef) orderSavedData = data;
    });
  });

  const setupClientDoc = (clientData: any) => {
    mocks.transaction.get.mockImplementation(async (ref: any) => {
      if (hasWritten) throw new Error('Strict read-before-write violation');
      if (ref === mockIdempRef || ref?.id === 'idemp-sqm-1') return { exists: false };
      if (ref === mockClientRef || ref?.id === 'client-1') return { exists: true, data: () => clientData };
      if (ref?.where) return { docs: [] };
      return { exists: false };
    });
  };

  it('1. manual block (po_blocked: true) -> throws 409 and 0 order writes', async () => {
    mocks.getSqmPoPolicy.mockResolvedValue('WARN');
    mocks.evaluateSupplierQuality.mockResolvedValue({ orderBlockRecommended: false });
    setupClientDoc({ client_name: '수동차단공급사', po_blocked: true, po_block_reason: '대표 직권 발주 금지' });

    await expect(PurchaseService.createOrder('COMP-A', basePayload, 'user-1'))
      .rejects.toMatchObject({ status: 409, message: expect.stringContaining('대표 직권 발주 금지') });
    expect(orderSavedData).toBeNull();
  });

  it('2. bad supplier quality + policy BLOCK -> throws 409 and 0 order writes', async () => {
    mocks.getSqmPoPolicy.mockResolvedValue('BLOCK');
    mocks.evaluateSupplierQuality.mockResolvedValue({ orderBlockRecommended: true, notes: '합격률 70% 미만' });
    setupClientDoc({ client_name: '불량공급사', po_blocked: false });

    await expect(PurchaseService.createOrder('COMP-A', basePayload, 'user-1'))
      .rejects.toMatchObject({ status: 409, message: expect.stringContaining('합격률 70% 미만') });
    expect(orderSavedData).toBeNull();
  });

  it('3. bad supplier quality + policy APPROVAL -> sets 1 order with sqm_flag and sqm_policy APPROVAL', async () => {
    mocks.getSqmPoPolicy.mockResolvedValue('APPROVAL');
    mocks.evaluateSupplierQuality.mockResolvedValue({ orderBlockRecommended: true, notes: '수입검사 불량률 높음' });
    setupClientDoc({ client_name: '품질주의공급사', po_blocked: false });

    const poId = await PurchaseService.createOrder('COMP-A', basePayload, 'user-1');
    expect(poId).toBe('PO-NEW-1');
    expect(orderSavedData).not.toBeNull();
    expect(orderSavedData.sqm_flag).toBe(true);
    expect(orderSavedData.sqm_policy).toBe('APPROVAL');
    expect(orderSavedData.sqm_reason).toBe('수입검사 불량률 높음');
  });

  it('4. bad supplier quality + policy WARN -> sets 1 order with sqm_flag and sqm_policy WARN', async () => {
    mocks.getSqmPoPolicy.mockResolvedValue('WARN');
    mocks.evaluateSupplierQuality.mockResolvedValue({ orderBlockRecommended: true, notes: '주의 요망' });
    setupClientDoc({ client_name: '품질주의공급사', po_blocked: false });

    await PurchaseService.createOrder('COMP-A', basePayload, 'user-1');
    expect(orderSavedData.sqm_flag).toBe(true);
    expect(orderSavedData.sqm_policy).toBe('WARN');
    expect(orderSavedData.sqm_reason).toBe('주의 요망');
  });

  it('5. normal supplier -> no sqm fields on orderData', async () => {
    mocks.getSqmPoPolicy.mockResolvedValue('APPROVAL');
    mocks.evaluateSupplierQuality.mockResolvedValue({ orderBlockRecommended: false });
    setupClientDoc({ client_name: '우수공급사', po_blocked: false });

    await PurchaseService.createOrder('COMP-A', basePayload, 'user-1');
    expect(orderSavedData).not.toBeNull();
    expect(orderSavedData.sqm_flag).toBeUndefined();
    expect(orderSavedData.sqm_policy).toBeUndefined();
    expect(orderSavedData.sqm_reason).toBeUndefined();
  });

  it('6. quality check throws exception -> catches and continues normally', async () => {
    mocks.getSqmPoPolicy.mockRejectedValue(new Error('policy fetch error'));
    mocks.evaluateSupplierQuality.mockRejectedValue(new Error('qms network error'));
    setupClientDoc({ client_name: '정상공급사', po_blocked: false });

    const poId = await PurchaseService.createOrder('COMP-A', basePayload, 'user-1');
    expect(poId).toBe('PO-NEW-1');
    expect(orderSavedData.sqm_flag).toBeUndefined();
  });
});
