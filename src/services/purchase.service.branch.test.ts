import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PurchaseService } from './purchase.service';
import { PurchaseOrderPayload } from '@/validators/scm.schema';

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

describe('PurchaseService.createOrder branch_uid (BR-D3)', () => {
  const mockOrderRef = { id: 'PO-NEW-1', collection: vi.fn(() => ({ doc: vi.fn(() => ({ id: 'item-1' })) })) };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.generateDocNumber.mockResolvedValue('PO-202610-0001');
    mocks.transaction.get.mockResolvedValue({ exists: false, docs: [] });
    mocks.collection.mockImplementation((name: string) => {
      if (name === 'Users') {
        return {
          doc: vi.fn(() => ({
            get: vi.fn(async () => ({ exists: false, data: () => ({}) })),
          })),
        };
      }
      return {
        doc: vi.fn(() => ({
          collection: vi.fn((sub: string) => {
            if (sub === 'PurchaseOrders') return { doc: vi.fn(() => mockOrderRef) };
            if (sub === 'PriceContracts') return { where: vi.fn(() => ({ limit: vi.fn(() => ({ id: 'mock-price-contracts' })) })) };
            return { doc: vi.fn(() => ({ id: 'doc-id' })) };
          }),
        })),
      };
    });
  });

  const basePayload: PurchaseOrderPayload = {
    idempotency_key: 'idem-po-1',
    vendor_id: 'v1',
    vendor_name: '협력사A',
    branch_id: '본사',
    expected_date: '2026-10-30',
    items: [{ item_id: 'item-1', item_name: '부품A', quantity: 10, price: 500 }],
  };

  function getOrderData(): Record<string, unknown> | undefined {
    const call = mocks.transaction.set.mock.calls.find(c => c[0] === mockOrderRef);
    return call ? call[1] : undefined;
  }

  it('(a) 작성자 branch_uid B1 -> branch_uid B1', async () => {
    await PurchaseService.createOrder('COMP-A', basePayload, 'uid-1', {
      userData: { branch_uid: 'B1' },
    });
    expect(getOrderData()?.branch_uid).toBe('B1');
  });

  it('(b) 작성자 지점 없음 -> HQ', async () => {
    await PurchaseService.createOrder('COMP-A', basePayload, 'uid-1', {
      userData: {},
    });
    expect(getOrderData()?.branch_uid).toBe('HQ');
  });

  it('(c) payload branch_uid X -> 무시하고 서버 값 B1 유지', async () => {
    const payloadWithBranch = { ...basePayload, branch_uid: 'ATTACKER' } as any;
    await PurchaseService.createOrder('COMP-A', payloadWithBranch, 'uid-1', {
      userData: { branch_uid: 'B1' },
    });
    expect(getOrderData()?.branch_uid).toBe('B1');
  });

  it('(d) 원천 branchSource 가 있으면 원천 branch_uid 우선', async () => {
    await PurchaseService.createOrder('COMP-A', basePayload, 'uid-1', {
      userData: { branch_uid: 'B-ACTOR' },
      branchSource: { branch_uid: 'B-SRC' },
    });
    expect(getOrderData()?.branch_uid).toBe('B-SRC');
  });

  it('(f) items 가 비어있으면 거절(400) -> 쓰기 0', async () => {
    const emptyPayload = { ...basePayload, items: [] };
    await expect(PurchaseService.createOrder('COMP-A', emptyPayload, 'uid-1')).rejects.toThrow();
    expect(mocks.transaction.set).not.toHaveBeenCalled();
  });
});
