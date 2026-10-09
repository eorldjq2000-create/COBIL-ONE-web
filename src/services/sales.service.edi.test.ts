import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SalesService } from './sales.service';
import type { SalesOrderPayload } from '@/validators/scm.schema';

const mockTransaction = {
  get: vi.fn(),
  set: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
};

function createMockDoc(path: string) {
  return {
    id: path.split('/').pop() || 'mock-id',
    _path: path,
    collection: (sub: string) => createMockCollection(`${path}/${sub}`),
    get: vi.fn(async () => ({ exists: false, data: () => ({}) })),
  };
}

function createMockCollection(path: string) {
  const col: any = {
    _path: path,
    doc: (docId?: string) => createMockDoc(`${path}/${docId || 'auto-order-id'}`),
    where: () => col,
  };
  return col;
}

const mockDb = {
  collection: (name: string) => createMockCollection(name),
  runTransaction: vi.fn(async (cb: (tx: typeof mockTransaction) => Promise<unknown>) => cb(mockTransaction)),
};

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: vi.fn(() => mockDb),
  FieldValue: { serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP') },
}));

vi.mock('@/lib/counters/docCounters', () => ({
  generateDocNumber: vi.fn(async () => 'SO-202610-00001'),
}));

vi.mock('@/lib/inventory/companyItems', () => ({
  listCompanyItems: vi.fn(async () => [
    { id: 'item-001', listId: 'wh-main', ref: {}, data: { price: 5000, quantity: 50, sku_code: 'SKU-001', item_name: '볼트' } },
  ]),
}));

const basePayload: SalesOrderPayload = {
  idempotency_key: '550e8400-e29b-41d4-a716-446655440000',
  client_id: 'client-1',
  client_name: '거래처A',
  branch_id: '본사',
  delivery_date: '2026-10-15',
  items: [{ item_id: 'item-001', item_name: '볼트', quantity: 2, price: 5000, total_price: 10000 }],
};

describe('SalesService EDI external_ref & idempotency order_id', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockTransaction.get.mockImplementation(async (ref: { _path?: string }) => {
      const p = ref?._path || '';
      if (p.includes('System_Idempotency_Logs')) {
        return { exists: false, data: () => ({}) };
      }
      if (p.includes('Clients/')) {
        return { exists: true, data: () => ({ status: 'ACTIVE', credit_limit: 0 }) };
      }
      return { exists: false, data: () => ({}) };
    });
  });

  it('includes external_ref in orderData and order_id in idempotency log when external_ref option is given', async () => {
    const extRef = {
      type: 'EDI_850' as const,
      doc_id: 'IN850_PARTNER1_1234',
      partner_id: 'partner-1',
      po_number: 'PO-2026-001',
    };

    const orderId = await SalesService.createOrder(
      'COMP_A',
      basePayload,
      'user-1',
      { role: 'admin', branch_uid: 'HQ' },
      { external_ref: extRef }
    );

    expect(orderId).toBe('auto-order-id');

    const setCalls = mockTransaction.set.mock.calls as Array<[{ _path?: string }, Record<string, unknown>]>;
    const orderSetCall = setCalls.find((c) => c[0]?._path?.includes('SalesOrders'));
    const idemSetCall = setCalls.find((c) => c[0]?._path?.includes('System_Idempotency_Logs'));

    expect(orderSetCall).toBeDefined();
    expect(orderSetCall![1].external_ref).toEqual(extRef);

    expect(idemSetCall).toBeDefined();
    expect(idemSetCall![1].order_id).toBe('auto-order-id');
    expect(idemSetCall![1].action).toBe('CREATE_SALES_ORDER');
  });

  it('omits external_ref from orderData when option is not given, keeping identical key set (regression 0)', async () => {
    await SalesService.createOrder(
      'COMP_A',
      basePayload,
      'user-1',
      { role: 'admin', branch_uid: 'HQ' }
    );

    const setCalls = mockTransaction.set.mock.calls as Array<[{ _path?: string }, Record<string, unknown>]>;
    const orderSetCall = setCalls.find((c) => c[0]?._path?.includes('SalesOrders'));
    const idemSetCall = setCalls.find((c) => c[0]?._path?.includes('System_Idempotency_Logs'));

    expect(orderSetCall).toBeDefined();
    expect('external_ref' in orderSetCall![1]).toBe(false);

    const expectedKeys = [
      'order_number',
      'client_id',
      'client_name',
      'branch_id',
      'delivery_date',
      'items',
      'supply_amount',
      'vat',
      'total_amount',
      'schema_version',
      'status',
      'created_at',
      'created_by',
      'branch_uid',
    ].sort();

    const actualKeys = Object.keys(orderSetCall![1]).sort();
    expect(actualKeys).toEqual(expectedKeys);

    expect(idemSetCall).toBeDefined();
    expect(idemSetCall![1].order_id).toBe('auto-order-id');
  });
});
