import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SalesService } from './sales.service';
import { SalesOrderPayload } from '@/validators/scm.schema';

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
  };
}

function createMockCollection(path: string) {
  const col = {
    _path: path,
    doc: (docId?: string) => createMockDoc(`${path}/${docId || 'auto-id'}`),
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

function getOrderSetCall(): Record<string, unknown> | undefined {
  const calls = mockTransaction.set.mock.calls as Array<[{ _path?: string }, Record<string, unknown>]>;
  for (const call of calls) {
    const p = call[0]?._path;
    if (p && p.includes('SalesOrders') && !p.includes('Items') && !p.includes('System_Idempotency_Logs')) {
      return call[1];
    }
  }
  return undefined;
}

describe('SalesService v2 Unified Order Shape', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockTransaction.get.mockImplementation(async (ref: { _path?: string }) => {
      if (ref._path?.includes('System_Idempotency_Logs')) return { exists: false };
      return { exists: true, data: () => ({}) };
    });
  });

  it('1. 배열 저장 및 하위컬렉션 Items 쓰기 0회', async () => {
    const payload: SalesOrderPayload = {
      idempotency_key: '550e8400-e29b-41d4-a716-446655440010',
      client_id: 'client-1', client_name: '고객사A', branch_id: 'branch-1', delivery_date: '2026-10-15',
      items: [{ item_id: 'item-001', item_name: '볼트', quantity: 2, price: 5000 }],
    };
    await SalesService.createOrder('COMP-TEST', payload, 'user-1', 'master');
    const orderData = getOrderSetCall();
    expect(orderData).toBeDefined();
    expect(Array.isArray(orderData?.items)).toBe(true);
    expect(orderData?.schema_version).toBe(2);

    const calls = mockTransaction.set.mock.calls as Array<[{ _path?: string }]>;
    const subWrite = calls.find(c => c[0]?._path?.includes('SalesOrders') && c[0]?._path?.includes('Items'));
    expect(subWrite).toBeUndefined();
  });

  it('2. order_number "SO-" 접두 채번 확인', async () => {
    const payload: SalesOrderPayload = {
      idempotency_key: '550e8400-e29b-41d4-a716-446655440011',
      client_id: 'client-1', client_name: '고객사A', branch_id: 'branch-1', delivery_date: '2026-10-15',
      items: [{ item_id: 'item-001', item_name: '볼트', quantity: 1, price: 5000 }],
    };
    await SalesService.createOrder('COMP-TEST', payload, 'user-1', 'master');
    const orderData = getOrderSetCall();
    expect(String(orderData?.order_number).startsWith('SO-')).toBe(true);
  });

  it('3. 공급가·부가세·합계 계산 (1,234원 x 3개 -> 3,702 / 370 / 4,072)', async () => {
    const payload: SalesOrderPayload = {
      idempotency_key: '550e8400-e29b-41d4-a716-446655440012',
      client_id: 'client-1', client_name: '고객사A', branch_id: 'branch-1', delivery_date: '2026-10-15',
      items: [{ item_id: null, item_name: '간이 볼트', quantity: 3, price: 1234 }],
    };
    await SalesService.createOrder('COMP-TEST', payload, 'user-1', 'master');
    const orderData = getOrderSetCall();
    expect(orderData?.supply_amount).toBe(3702);
    expect(orderData?.vat).toBe(370);
    expect(orderData?.total_amount).toBe(4072);

    const items = orderData?.items as Array<Record<string, unknown>>;
    expect(items[0].supply_amount).toBe(3702);
    expect(items[0].vat).toBe(370);
    expect(items[0].total_price).toBe(4072);
  });

  it('4. 간이 품목(item_id null) 허용 및 staff 권한 시 PENDING_PRICE_APPROVAL', async () => {
    const payloadStaff: SalesOrderPayload = {
      idempotency_key: '550e8400-e29b-41d4-a716-446655440013',
      client_id: 'client-1', client_name: '고객사A', branch_id: 'branch-1', delivery_date: '2026-10-15',
      items: [{ item_id: null, item_name: '간이 품목', quantity: 2, price: 10000 }],
    };
    await SalesService.createOrder('COMP-TEST', payloadStaff, 'user-1', 'staff');
    const staffCall = getOrderSetCall();
    expect(staffCall?.status).toBe('PENDING_PRICE_APPROVAL');

    vi.clearAllMocks();
    mockTransaction.get.mockImplementation(async (ref: { _path?: string }) => {
      if (ref._path?.includes('System_Idempotency_Logs')) return { exists: false };
      return { exists: true, data: () => ({}) };
    });

    const payloadMaster: SalesOrderPayload = {
      idempotency_key: '550e8400-e29b-41d4-a716-446655440014',
      client_id: 'client-1', client_name: '고객사A', branch_id: 'branch-1', delivery_date: '2026-10-15',
      items: [{ item_id: null, item_name: '간이 품목', quantity: 2, price: 10000 }],
    };
    await SalesService.createOrder('COMP-TEST', payloadMaster, 'user-1', 'master');
    const masterCall = getOrderSetCall();
    expect(masterCall?.status).toBe('PENDING');
  });

  it('5. shipped_qty: 0, remaining_qty: quantity 설정 확인', async () => {
    const payload: SalesOrderPayload = {
      idempotency_key: '550e8400-e29b-41d4-a716-446655440015',
      client_id: 'client-1', client_name: '고객사A', branch_id: 'branch-1', delivery_date: '2026-10-15',
      items: [{ item_id: 'item-001', item_name: '볼트', quantity: 7, price: 5000 }],
    };
    await SalesService.createOrder('COMP-TEST', payload, 'user-1', 'master');
    const orderData = getOrderSetCall();
    const items = orderData?.items as Array<Record<string, unknown>>;
    expect(items[0].shipped_qty).toBe(0);
    expect(items[0].remaining_qty).toBe(7);
  });

  it('6. 멱등성 키 재사용 시 409 예외 발생 유지', async () => {
    mockTransaction.get.mockImplementation(async (ref: { _path?: string }) => {
      if (ref._path?.includes('System_Idempotency_Logs')) return { exists: true };
      return { exists: true, data: () => ({}) };
    });
    const payload: SalesOrderPayload = {
      idempotency_key: '550e8400-e29b-41d4-a716-446655440016',
      client_id: 'client-1', client_name: '고객사A', branch_id: 'branch-1', delivery_date: '2026-10-15',
      items: [{ item_id: 'item-001', item_name: '볼트', quantity: 1, price: 5000 }],
    };
    await expect(SalesService.createOrder('COMP-TEST', payload, 'user-1', 'master')).rejects.toThrow('Idempotency collision');
  });
});
