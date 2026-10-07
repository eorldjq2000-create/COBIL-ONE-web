import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SalesService } from './sales.service';
import { SalesOrderPayload } from '@/validators/scm.schema';

const mockTransaction = {
  get: vi.fn(),
  set: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
};

let mockUserDoc: Record<string, unknown> | null = null;

function createMockDoc(path: string) {
  return {
    id: path.split('/').pop() || 'mock-id',
    _path: path,
    collection: (sub: string) => createMockCollection(`${path}/${sub}`),
    get: vi.fn(async () => ({
      exists: mockUserDoc !== null,
      data: () => mockUserDoc || {},
    })),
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

const basePayload: SalesOrderPayload = {
  idempotency_key: 'idem-1',
  client_id: 'client-1',
  client_name: '거래처A',
  branch_id: '본사',
  delivery_date: '2026-10-15',
  items: [{ item_id: 'item-001', item_name: '볼트', quantity: 2, price: 5000, total_price: 10000 }],
};

describe('SalesService branch_uid recording (BR-D3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockTransaction.get.mockImplementation(async (ref: { _path?: string }) => {
      const p = ref?._path || '';
      if (p.includes('System_Idempotency_Logs')) {
        return { exists: false, data: () => ({}) };
      }
      if (p.includes('Clients')) {
        return { exists: true, data: () => ({ credit_limit: 0 }) };
      }
      return { exists: false, data: () => ({}) };
    });
  });

  it('(a) 작성자 branch_uid B1 -> branch_uid B1', async () => {
    await SalesService.createOrder('COMP-A', basePayload, 'uid-1', 'admin', {
      userData: { role: 'admin', branch_uid: 'B1' },
    });
    const orderData = getOrderSetCall();
    expect(orderData?.branch_uid).toBe('B1');
  });

  it('(b) 작성자 지점 없음 -> HQ', async () => {
    await SalesService.createOrder('COMP-A', basePayload, 'uid-1', 'admin', {
      userData: { role: 'admin' },
    });
    const orderData = getOrderSetCall();
    expect(orderData?.branch_uid).toBe('HQ');
  });

  it('(c) payload branch_uid X -> 무시하고 서버 값 B1 유지', async () => {
    const payloadWithBranch = { ...basePayload, branch_uid: 'ATTACKER' } as any;
    await SalesService.createOrder('COMP-A', payloadWithBranch, 'uid-1', 'admin', {
      userData: { role: 'admin', branch_uid: 'B1' },
    });
    const orderData = getOrderSetCall();
    expect(orderData?.branch_uid).toBe('B1');
  });

  it('(f) 멱등성 충돌 시 거절 -> 쓰기 0', async () => {
    mockTransaction.get.mockImplementation(async (ref: { _path?: string }) => {
      const p = ref?._path || '';
      if (p.includes('System_Idempotency_Logs')) {
        return { exists: true, data: () => ({}) };
      }
      return { exists: false, data: () => ({}) };
    });
    await expect(SalesService.createOrder('COMP-A', basePayload, 'uid-1', 'admin')).rejects.toThrow('Idempotency collision');
    expect(mockTransaction.set).not.toHaveBeenCalled();
  });
});
