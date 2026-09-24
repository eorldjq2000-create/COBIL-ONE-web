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
  };
}

let lastWhereSpy: any = vi.fn();

function createMockCollection(path: string): any {
  return {
    _path: path,
    doc: (docId?: string) => createMockDoc(`${path}/${docId || 'auto-id'}`),
    where: lastWhereSpy.mockReturnThis(),
  };
}

const mockDb = {
  collection: (name: string) => createMockCollection(name),
  runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(mockTransaction)),
};

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: vi.fn(() => mockDb),
  FieldValue: {
    serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
    increment: vi.fn((val: number) => `INCREMENT(${val})`),
  },
}));

vi.mock('./notification-trigger.service', () => ({
  NotificationTriggerService: {
    sendNotification: vi.fn(),
  },
}));

describe('ScmPipelineService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    lastWhereSpy = vi.fn();
  });

  it('1. 반려건 승인 시 409 예외를 던지고 재고 및 문서 쓰기를 0회 수행한다', async () => {
    const orderId = 'order-rejected-1';
    const company_code = 'company-test';

    const mockIdDoc = { exists: false };
    const mockOrderDoc = {
      exists: true,
      data: () => ({
        status: 'REJECTED',
        client_name: '고객A',
        total_amount: 100000,
      }),
    };

    mockTransaction.get.mockImplementation(async (ref: any) => {
      if (ref._path?.includes('System_Idempotency_Logs')) return mockIdDoc;
      if (ref._path?.includes('SalesOrders')) return mockOrderDoc;
      return { exists: false };
    });

    await expect(
      ScmPipelineService.approveSalesOrder(company_code, orderId, 'user-1')
    ).rejects.toMatchObject({
      status: 409,
    });

    // 쓰기 0회 단언
    expect(mockTransaction.set).not.toHaveBeenCalled();
    expect(mockTransaction.update).not.toHaveBeenCalled();
    expect(mockTransaction.delete).not.toHaveBeenCalled();
  });

  it('2. 견적전환 수주(하위컬렉션 Items 없고 문서의 items 배열 존재) 승인 시 정상 200 처리된다', async () => {
    const orderId = 'order-converted-from-quote';
    const company_code = 'company-test';

    const mockIdDoc = { exists: false };
    const mockOrderDoc = {
      exists: true,
      data: () => ({
        status: 'PENDING',
        branch_id: '본사',
        delivery_date: '2026-09-30',
        items: [
          {
            item_id: 'mat-001',
            item_name: '테스트 부품',
            quantity: 5,
            price: 2000,
            total_price: 10000,
          },
        ],
      }),
    };

    // Subcollection Items empty
    const mockItemsSubSnap = {
      docs: [],
    };

    // Master items snapshot with stock
    const mockMasterItemDoc = {
      id: 'mat-001',
      data: () => ({
        available_stock: 20, // 충분한 재고
        purchase_price: 1500,
        preferred_vendor_id: 'vendor-01',
      }),
    };
    const mockMasterItemsSnap = {
      forEach: (cb: any) => cb(mockMasterItemDoc),
    };

    mockTransaction.get.mockImplementation(async (ref: any) => {
      if (ref._path?.includes('System_Idempotency_Logs')) return mockIdDoc;
      if (ref._path?.includes('Master_Items')) return mockMasterItemsSnap;
      if (ref._path?.includes('SalesOrders') && !ref._path?.endsWith('Items')) return mockOrderDoc;
      if (ref._path?.endsWith('Items')) return mockItemsSubSnap;
      return mockMasterItemsSnap;
    });

    const result = await ScmPipelineService.approveSalesOrder(company_code, orderId, 'user-1');

    expect(result.success).toBe(true);
    expect(result.status).toBe('WAITING_SHIPMENT');
    // 재고 차감 update가 호출되어야 함
    expect(mockTransaction.update).toHaveBeenCalled();
  });

  it('3. 품목이 전혀 없는 경우(Items 하위컬렉션과 items 배열 둘 다 비어있음) 빈 in 쿼리 없이 400 반환한다', async () => {
    const orderId = 'order-no-items';
    const company_code = 'company-test';

    const mockIdDoc = { exists: false };
    const mockOrderDoc = {
      exists: true,
      data: () => ({
        status: 'PENDING',
        items: [],
      }),
    };
    const mockItemsSubSnap = { docs: [] };

    mockTransaction.get.mockImplementation(async (ref: any) => {
      if (ref._path?.includes('System_Idempotency_Logs')) return mockIdDoc;
      if (ref._path?.includes('Master_Items')) return { forEach: () => {} };
      if (ref._path?.includes('SalesOrders') && !ref._path?.endsWith('Items')) return mockOrderDoc;
      if (ref._path?.endsWith('Items')) return mockItemsSubSnap;
      return { forEach: () => {} };
    });

    await expect(
      ScmPipelineService.approveSalesOrder(company_code, orderId, 'user-1')
    ).rejects.toMatchObject({
      status: 400,
    });

    // 빈 in 쿼리가 호출되지 않았는지 검증
    expect(lastWhereSpy).not.toHaveBeenCalled();
    // 쓰기 0회 단언
    expect(mockTransaction.set).not.toHaveBeenCalled();
    expect(mockTransaction.update).not.toHaveBeenCalled();
  });
});
