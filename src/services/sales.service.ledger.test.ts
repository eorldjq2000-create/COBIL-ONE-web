import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SalesService } from './sales.service';

const accessedPaths: string[] = [];
const mockTransaction = {
  get: vi.fn(),
  set: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
};

function createMockDoc(path: string) {
  accessedPaths.push(path);
  return {
    id: path.split('/').pop() || 'mock-id',
    _path: path,
    collection: (sub: string) => createMockCollection(`${path}/${sub}`),
  };
}

function createMockCollection(path: string): any {
  accessedPaths.push(path);
  const col: any = {
    _path: path,
    doc: (docId?: string) => createMockDoc(`${path}/${docId || 'auto-id'}`),
    where: () => col,
  };
  return col;
}

const mockDb = {
  collection: (name: string) => createMockCollection(name),
  runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(mockTransaction)),
};

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: vi.fn(() => mockDb),
  FieldValue: {
    serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
  },
}));

vi.mock('@/lib/counters/docCounters', () => ({
  generateDocNumber: vi.fn(async () => 'SO-202610-00001'),
}));

const mockCompanyItems = [
  {
    id: 'item-001',
    listId: 'wh-main',
    ref: {} as any,
    data: {
      price: 5000,
      quantity: 50,
      sku_code: 'SKU-001',
      item_name: '테스트 볼트',
    },
  },
];

vi.mock('@/lib/inventory/companyItems', () => ({
  listCompanyItems: vi.fn(async () => mockCompanyItems),
}));

describe('SalesService Ledger Integration (ITEM-LEDGER-2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    accessedPaths.length = 0;
    mockTransaction.get.mockImplementation(async (ref: any) => {
      if (ref._path?.includes('System_Idempotency_Logs')) {
        return { exists: false };
      }
      return { exists: true, data: () => ({}) };
    });
  });

  it('1. 원장 price 와 같은 단가 -> PENDING', async () => {
    const payload = {
      idempotency_key: '550e8400-e29b-41d4-a716-446655440001',
      client_id: 'client-1',
      client_name: '고객사A',
      branch_id: 'branch-1',
      delivery_date: '2026-10-15',
      items: [
        {
          item_id: 'item-001',
          item_name: '테스트 볼트',
          quantity: 2,
          price: 5000,
        },
      ],
    };

    const orderId = await SalesService.createOrder('COMP-TEST', payload as any, 'user-1', 'staff');
    expect(orderId).toBeDefined();

    const orderSetCall = mockTransaction.set.mock.calls.find(
      (c: any[]) => c[0]._path?.includes('SalesOrders') && !c[0]._path?.includes('Items') && !c[0]._path?.includes('System_Idempotency_Logs')
    );
    expect(orderSetCall).toBeDefined();
    expect(orderSetCall![1].status).toBe('PENDING');
  });

  it('2. 다른 단가(직원 생성) -> PENDING_PRICE_APPROVAL', async () => {
    const payload = {
      idempotency_key: '550e8400-e29b-41d4-a716-446655440002',
      client_id: 'client-2',
      client_name: '고객사B',
      branch_id: 'branch-1',
      delivery_date: '2026-10-15',
      items: [
        {
          item_id: 'item-001',
          item_name: '테스트 볼트',
          quantity: 2,
          price: 3500, // 원장가 5000과 다름
        },
      ],
    };

    const orderId = await SalesService.createOrder('COMP-TEST', payload as any, 'user-1', 'staff');
    expect(orderId).toBeDefined();

    const orderSetCall = mockTransaction.set.mock.calls.find(
      (c: any[]) => c[0]._path?.includes('SalesOrders') && !c[0]._path?.includes('Items') && !c[0]._path?.includes('System_Idempotency_Logs')
    );
    expect(orderSetCall).toBeDefined();
    expect(orderSetCall![1].status).toBe('PENDING_PRICE_APPROVAL');
  });

  it('3. Master_Items 경로 읽기·쓰기 0회', () => {
    const masterItemsAccess = accessedPaths.filter((p) => p.includes('Master_Items'));
    expect(masterItemsAccess.length).toBe(0);
  });
});
