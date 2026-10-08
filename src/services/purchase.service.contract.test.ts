import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PurchaseService } from './purchase.service';
import { PurchaseOrderPayload } from '@/validators/scm.schema';
import { VendorItemPriceContract } from '@/types/priceMaster';

let hasWritten = false;
let contractsInDb: VendorItemPriceContract[] = [];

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

describe('PurchaseService contract pricing (strict transaction)', () => {
  const mockOrderRef = { id: 'PO-NEW-123', collection: vi.fn() };
  const mockItemDocRef = { id: 'item-doc' };
  const mockIdempRef = { id: 'idemp-doc' };

  beforeEach(() => {
    vi.clearAllMocks();
    hasWritten = false;
    contractsInDb = [];

    mocks.transaction.get.mockImplementation(async (target: any) => {
      if (hasWritten) {
        throw new Error('Firestore transactions require all reads to be executed before all writes.');
      }
      if (target?.__isPriceQuery) {
        return { docs: contractsInDb.map((c) => ({ id: c.id || 'c-id', data: () => c })) };
      }
      return { exists: false, data: () => ({}) };
    });

    mocks.transaction.set.mockImplementation(() => { hasWritten = true; });
    mocks.transaction.update.mockImplementation(() => { hasWritten = true; });
    mocks.transaction.delete.mockImplementation(() => { hasWritten = true; });

    mocks.generateDocNumber.mockImplementation(async ({ transaction }: any) => {
      if (transaction) {
        await transaction.get({ id: 'counter-doc' });
        transaction.set({ id: 'counter-doc' }, { current_seq: 1 });
      }
      return 'PO-202610-0001';
    });

    mockOrderRef.collection.mockReturnValue({ doc: vi.fn(() => mockItemDocRef) });
    mocks.collection.mockImplementation(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn((subColl: string) => {
          if (subColl === 'PurchaseOrders') return { doc: vi.fn(() => mockOrderRef) };
          if (subColl === 'System_Idempotency_Logs') return { doc: vi.fn(() => mockIdempRef) };
          if (subColl === 'Clients') return { doc: vi.fn(() => ({ id: 'client-1' })) };
          if (subColl === 'PriceContracts') {
            return { where: vi.fn(() => ({ limit: vi.fn(() => ({ __isPriceQuery: true })) })) };
          }
          return { doc: vi.fn() };
        }),
      })),
    }));
  });

  const getSavedOrder = () => mocks.transaction.set.mock.calls.find((c: any[]) => c[0] === mockOrderRef)?.[1];
  const getSavedItem = () => mocks.transaction.set.mock.calls.find((c: any[]) => c[0] === mockItemDocRef)?.[1];

  const makeItem = (overrides?: Partial<PurchaseOrderPayload['items'][number]>): PurchaseOrderPayload['items'][number] => ({
    item_id: 'ITEM-1',
    item_name: '부품1',
    quantity: 1,
    price: 0,
    ...overrides,
  });

  const makePayload = (overrides?: Partial<PurchaseOrderPayload>): PurchaseOrderPayload => ({
    idempotency_key: 'idem-1',
    vendor_id: 'V-100',
    vendor_name: '협력사 A',
    branch_id: 'HQ',
    expected_date: '2026-10-15',
    items: [makeItem({ quantity: 10, price: 0 })],
    ...overrides,
  });

  const makeContract = (overrides?: Partial<VendorItemPriceContract>): VendorItemPriceContract => ({
    id: 'c-1',
    item_id: 'ITEM-1',
    item_name: '부품1',
    vendor_id: 'V-100',
    vendor_name: '협력사 A',
    contract_unit_price: 1500,
    currency: 'KRW',
    moq: 1,
    lead_time_days: 2,
    valid_from: '2026-01-01',
    valid_to: '2026-12-31',
    is_active: true,
    ...overrides,
  });

  it('단가 0 → 계약가 적용 및 합계 반영', async () => {
    contractsInDb = [makeContract({ contract_unit_price: 1500 })];
    await PurchaseService.createOrder('COMP', makePayload({ items: [makeItem({ quantity: 10, price: 0 })] }), 'u1');

    expect(getSavedItem()).toMatchObject({ price: 1500, total_price: 15000, price_source: 'CONTRACT' });
    expect(getSavedOrder()?.total_amount).toBe(15000);
  });

  it('단가 다름 → 화면 단가 유지 + contract_price 및 price_deviation: true', async () => {
    contractsInDb = [makeContract({ contract_unit_price: 1500 })];
    await PurchaseService.createOrder('COMP', makePayload({ items: [makeItem({ quantity: 2, price: 1800 })] }), 'u1');

    expect(getSavedItem()).toMatchObject({
      price: 1800,
      total_price: 3600,
      price_source: 'MANUAL',
      contract_price: 1500,
      price_deviation: true,
    });
    expect(getSavedOrder()?.total_amount).toBe(3600);
  });

  it('단가 같음 → price_source: CONTRACT', async () => {
    contractsInDb = [makeContract({ contract_unit_price: 1500 })];
    await PurchaseService.createOrder('COMP', makePayload({ items: [makeItem({ quantity: 3, price: 1500 })] }), 'u1');

    const item = getSavedItem();
    expect(item).toMatchObject({ price: 1500, total_price: 4500, price_source: 'CONTRACT' });
    expect(item.contract_price).toBeUndefined();
    expect(item.price_deviation).toBeUndefined();
  });

  it('계약 없음 → price_source: MANUAL', async () => {
    contractsInDb = [];
    await PurchaseService.createOrder('COMP', makePayload({ items: [makeItem({ quantity: 4, price: 2000 })] }), 'u1');

    const item = getSavedItem();
    expect(item).toMatchObject({ price: 2000, total_price: 8000, price_source: 'MANUAL' });
    expect(item.contract_price).toBeUndefined();
    expect(item.price_deviation).toBeUndefined();
  });

  it('vendor_id 없음 → 계약 조회 0회 및 MANUAL', async () => {
    contractsInDb = [makeContract()];
    await PurchaseService.createOrder('COMP', makePayload({ vendor_id: '', items: [makeItem({ quantity: 1, price: 500 })] }), 'u1');

    expect(mocks.transaction.get.mock.calls.some((c: any[]) => c[0]?.__isPriceQuery)).toBe(false);
    expect(getSavedItem()).toMatchObject({ price: 500, price_source: 'MANUAL' });
  });

  it('expected_date 2026-12-01 기준 계약 적용 (당일 시작 계약 적용, 전일 만료 계약 무시)', async () => {
    contractsInDb = [
      makeContract({ id: 'c-valid', valid_from: '2026-12-01', valid_to: '2026-12-31', contract_unit_price: 1200 }),
      makeContract({ id: 'c-expired', valid_from: '2026-01-01', valid_to: '2026-11-30', contract_unit_price: 800 }),
    ];
    await PurchaseService.createOrder('COMP', makePayload({ expected_date: '2026-12-01', items: [makeItem({ quantity: 2, price: 0 })] }), 'u1');

    expect(getSavedItem()).toMatchObject({ price: 1200, total_price: 2400, price_source: 'CONTRACT' });
  });

  it('외화 계약 무시 (KRW 아닌 계약은 적용되지 않고 MANUAL 유지)', async () => {
    contractsInDb = [makeContract({ currency: 'USD', contract_unit_price: 100 })];
    await PurchaseService.createOrder('COMP', makePayload({ items: [makeItem({ quantity: 1, price: 0 })] }), 'u1');

    expect(getSavedItem()).toMatchObject({ price: 0, total_price: 0, price_source: 'MANUAL' });
  });
});
