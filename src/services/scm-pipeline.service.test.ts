import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ScmPipelineService } from './scm-pipeline.service';
import { NotificationTriggerService } from './notification-trigger.service';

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

let lastWhereSpy = vi.fn();

function createMockCollection(path: string): any {
  const col: any = {
    _path: path,
    doc: (docId?: string) => createMockDoc(`${path}/${docId || 'auto-id'}`),
    where: (...args: any[]) => {
      lastWhereSpy(...args);
      return col;
    },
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
    increment: vi.fn((val: number) => `INCREMENT(${val})`),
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

function mockOrderTransaction(mockOrderDoc: any, mockMasterDoc: any) {
  if (mockMasterDoc) {
    const data = typeof mockMasterDoc.data === 'function' ? mockMasterDoc.data() : mockMasterDoc.data;
    mockCompanyItemsList = [{
      id: mockMasterDoc.id,
      listId: 'wh1',
      ref: {} as any,
      data: {
        quantity: data?.available_stock ?? data?.quantity ?? 0,
        price: data?.purchase_price ?? data?.price ?? 0,
        preferred_vendor_id: data?.preferred_vendor_id,
        vendor_id: data?.vendor_id,
        sku_code: mockMasterDoc.id,
      },
    }];
  } else {
    mockCompanyItemsList = [];
  }

  mockTransaction.get.mockImplementation(async (ref: any) => {
    if (ref._path?.includes('System_Idempotency_Logs')) return { exists: false };
    if (ref._path?.includes('SalesOrders') && !ref._path?.endsWith('Items')) return mockOrderDoc;
    if (ref._path?.endsWith('Items')) return { docs: [] };
    return { exists: false, data: () => ({}) };
  });
}

describe('ScmPipelineService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    lastWhereSpy = vi.fn();
  });

  it('1. 반려건 승인 시 409 예외를 던지고 재고 및 문서 쓰기를 0회 수행한다', async () => {
    const mockOrderDoc = { exists: true, data: () => ({ status: 'REJECTED', client_name: '고객A', total_amount: 100000 }) };
    mockTransaction.get.mockImplementation(async (ref: any) => {
      if (ref._path?.includes('System_Idempotency_Logs')) return { exists: false };
      if (ref._path?.includes('SalesOrders')) return mockOrderDoc;
      return { exists: false };
    });

    await expect(ScmPipelineService.approveSalesOrder('company-test', 'order-rejected-1', 'user-1')).rejects.toMatchObject({ status: 409 });
    expect(mockTransaction.set).not.toHaveBeenCalled();
    expect(mockTransaction.update).not.toHaveBeenCalled();
    expect(mockTransaction.delete).not.toHaveBeenCalled();
  });

  it('2. 견적전환 수주(하위컬렉션 Items 없고 문서의 items 배열 존재) 승인 시 정상 200 처리된다', async () => {
    const mockOrderDoc = {
      exists: true,
      data: () => ({
        status: 'PENDING', branch_id: '본사', delivery_date: '2026-09-30',
        items: [{ item_id: 'mat-001', item_name: '테스트 부품', quantity: 5, price: 2000, total_price: 10000 }],
      }),
    };
    const mockMasterDoc = {
      id: 'mat-001',
      data: () => ({ available_stock: 20, purchase_price: 1500, preferred_vendor_id: 'vendor-01' }),
    };

    mockOrderTransaction(mockOrderDoc, mockMasterDoc);
    const result = await ScmPipelineService.approveSalesOrder('company-test', 'order-converted-from-quote', 'user-1');
    expect(result.success).toBe(true);
    expect(result.status).toBe('WAITING_SHIPMENT');
    expect(mockTransaction.update).toHaveBeenCalled();
  });

  it('3. 품목이 전혀 없는 경우(Items 하위컬렉션과 items 배열 둘 다 비어있음) 빈 in 쿼리 없이 400 반환한다', async () => {
    const mockOrderDoc = { exists: true, data: () => ({ status: 'PENDING', items: [] }) };
    mockTransaction.get.mockImplementation(async (ref: any) => {
      if (ref._path?.includes('System_Idempotency_Logs')) return { exists: false };
      if (ref._path?.includes('Master_Items')) return { forEach: () => {} };
      if (ref._path?.includes('SalesOrders') && !ref._path?.endsWith('Items')) return mockOrderDoc;
      if (ref._path?.endsWith('Items')) return { docs: [] };
      return { forEach: () => {} };
    });

    await expect(ScmPipelineService.approveSalesOrder('company-test', 'order-no-items', 'user-1')).rejects.toMatchObject({ status: 400 });
    expect(lastWhereSpy).not.toHaveBeenCalled();
    expect(mockTransaction.set).not.toHaveBeenCalled();
    expect(mockTransaction.update).not.toHaveBeenCalled();
  });

  it('4. 승인 시 알림 서비스가 await 되어 호출됨', async () => {
    const mockOrderDoc = {
      exists: true,
      data: () => ({
        status: 'PENDING', branch_id: '본사', delivery_date: '2026-09-30',
        items: [{ item_id: 'mat-001', item_name: '부품A', quantity: 2, price: 1000, total_price: 2000 }],
      }),
    };
    const mockMasterDoc = {
      id: 'mat-001',
      data: () => ({ available_stock: 10, purchase_price: 800, preferred_vendor_id: 'v-1' }),
    };

    mockOrderTransaction(mockOrderDoc, mockMasterDoc);
    const result = await ScmPipelineService.approveSalesOrder('company-test', 'order-notify-ok', 'user-1');
    expect(result.success).toBe(true);
    expect(NotificationTriggerService.sendNotification).toHaveBeenCalledWith(
      'company-test',
      expect.objectContaining({ title: '수주 승인 완료', type: 'SUCCESS' }),
      mockTransaction
    );
  });

  it('5. 알림 서비스가 throw 해도 승인 결과 success', async () => {
    const mockOrderDoc = {
      exists: true,
      data: () => ({
        status: 'PENDING', branch_id: '본사', delivery_date: '2026-09-30',
        items: [{ item_id: 'mat-001', item_name: '부품A', quantity: 2, price: 1000, total_price: 2000 }],
      }),
    };
    const mockMasterDoc = {
      id: 'mat-001',
      data: () => ({ available_stock: 10, purchase_price: 800, preferred_vendor_id: 'v-1' }),
    };

    mockOrderTransaction(mockOrderDoc, mockMasterDoc);
    vi.mocked(NotificationTriggerService.sendNotification).mockRejectedValueOnce(
      new Error('Notification server network error')
    );

    const result = await ScmPipelineService.approveSalesOrder('company-test', 'order-notify-throw', 'user-1');
    expect(result.success).toBe(true);
    expect(result.status).toBe('WAITING_SHIPMENT');
  });
});
