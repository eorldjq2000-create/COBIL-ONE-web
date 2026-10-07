import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ScmPipelineService } from './scm-pipeline.service';

const mockTransaction = {
  get: vi.fn(),
  set: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
};

function createMockDoc(path: string) {
  return {
    _path: path,
    collection: (subName: string) => createMockCollection(`${path}/${subName}`),
    get: vi.fn(async () => ({ exists: false, data: () => ({}) })),
  };
}

function createMockCollection(path: string): any {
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

vi.mock('./notification-trigger.service', () => ({
  NotificationTriggerService: {
    sendNotification: vi.fn(),
  },
}));

let mockCompanyItemsList: any[] = [];
vi.mock('@/lib/inventory/companyItems', () => ({
  listCompanyItems: vi.fn(async () => mockCompanyItemsList),
}));

describe('ScmPipelineService branch_uid recording (BR-D3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCompanyItemsList = [
      { id: 'i1', data: { quantity: 0, price: 1000, preferred_vendor_id: 'v1', name: '품목1' } },
    ];
  });

  function getPoSetCall(): Record<string, unknown> | undefined {
    const calls = mockTransaction.set.mock.calls as Array<[{ _path?: string }, Record<string, unknown>]>;
    for (const call of calls) {
      const p = call[0]?._path;
      if (p && p.includes('PurchaseOrders') && !p.includes('Items')) {
        return call[1];
      }
    }
    return undefined;
  }

  it('(d) 원천 수주(SalesOrders)의 branch_uid B1 -> 자동 생성된 PurchaseOrder branch_uid B1', async () => {
    mockTransaction.get.mockImplementation(async (ref: { _path?: string }) => {
      const p = ref?._path || '';
      if (p.includes('System_Idempotency_Logs')) return { exists: false };
      if (p.includes('SalesOrders')) {
        if (p.endsWith('Items')) return { docs: [] };
        return {
          exists: true,
          data: () => ({
            status: 'PENDING',
            branch_uid: 'B1',
            items: [{ item_id: 'i1', quantity: 10, price: 1000, total_price: 10000 }],
          }),
        };
      }
      return { exists: false };
    });

    const res = await ScmPipelineService.approveSalesOrder('COMP-A', 'so-1', 'admin-1');
    expect(res.status).toBe('WAITING_PURCHASE');
    const poData = getPoSetCall();
    expect(poData?.branch_uid).toBe('B1');
  });

  it('(b) 원천 수주에 branch_uid 없고 작성자 Users 문서에도 없으면 -> HQ', async () => {
    mockTransaction.get.mockImplementation(async (ref: { _path?: string }) => {
      const p = ref?._path || '';
      if (p.includes('System_Idempotency_Logs')) return { exists: false };
      if (p.includes('SalesOrders')) {
        if (p.endsWith('Items')) return { docs: [] };
        return {
          exists: true,
          data: () => ({
            status: 'PENDING',
            items: [{ item_id: 'i1', quantity: 10, price: 1000, total_price: 10000 }],
          }),
        };
      }
      return { exists: false };
    });

    const res = await ScmPipelineService.approveSalesOrder('COMP-A', 'so-1', 'admin-1');
    expect(res.status).toBe('WAITING_PURCHASE');
    const poData = getPoSetCall();
    expect(poData?.branch_uid).toBe('HQ');
  });

  it('(f) 이미 취소된 수주 거절(409) -> PO 쓰기 0', async () => {
    mockTransaction.get.mockImplementation(async (ref: { _path?: string }) => {
      const p = ref?._path || '';
      if (p.includes('System_Idempotency_Logs')) return { exists: false };
      if (p.includes('SalesOrders')) {
        return {
          exists: true,
          data: () => ({ status: 'CANCELLED' }),
        };
      }
      return { exists: false };
    });

    await expect(ScmPipelineService.approveSalesOrder('COMP-A', 'so-1', 'admin-1')).rejects.toThrow();
    expect(getPoSetCall()).toBeUndefined();
  });
});
