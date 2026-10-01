import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ScmPipelineService } from './scm-pipeline.service';

const accessedPaths: string[] = [];
const writes: { type: string; path: string; data: any }[] = [];

const mockTransaction = {
  get: vi.fn(),
  set: vi.fn((ref: any, data: any) => { writes.push({ type: 'set', path: ref._path || '', data }); }),
  update: vi.fn((ref: any, data: any) => { writes.push({ type: 'update', path: ref._path || '', data }); }),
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
    increment: vi.fn((val: number) => `INCREMENT(${val})`),
  },
}));

vi.mock('./notification-trigger.service', () => ({
  NotificationTriggerService: { sendNotification: vi.fn() },
}));

let mockLedgerItems: any[] = [];
vi.mock('@/lib/inventory/companyItems', () => ({
  listCompanyItems: vi.fn(async () => mockLedgerItems),
}));

function setupMockOrder(orderData: any) {
  mockTransaction.get.mockImplementation(async (ref: any) => {
    if (ref._path?.includes('System_Idempotency_Logs')) return { exists: false };
    if (ref._path?.includes('SalesOrders') && !ref._path?.endsWith('Items')) {
      return { exists: true, data: () => orderData };
    }
    if (ref._path?.endsWith('Items')) return { docs: [] };
    return { exists: false, data: () => ({}) };
  });
}

describe('ScmPipelineService Ledger Integration (ITEM-LEDGER-2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    accessedPaths.length = 0;
    writes.length = 0;
    mockLedgerItems = [];
  });

  it('1. 창고 2곳 합계로 충분 -> WAITING_SHIPMENT, PO 0건, 품목 문서 쓰기 0회', async () => {
    mockLedgerItems = [
      { id: 'item_1', listId: 'wh-1', ref: {} as any, data: { quantity: 4, price: 1000, sku_code: 'SKU-ITEM-1' } },
      { id: 'item_1', listId: 'wh-2', ref: {} as any, data: { quantity: 6, price: 1000, sku_code: 'SKU-ITEM-1' } },
    ];
    setupMockOrder({
      status: 'PENDING', branch_id: '본사', delivery_date: '2026-10-20',
      items: [{ item_id: 'item_1', item_name: '부품1', quantity: 10, price: 1200 }],
    });

    const res = await ScmPipelineService.approveSalesOrder('COMP-TEST', 'order-sufficient', 'user-1');
    expect(res.success).toBe(true);
    expect(res.status).toBe('WAITING_SHIPMENT');
    expect(writes.filter((w) => w.path.includes('PurchaseOrders')).length).toBe(0);
    const itemWrites = writes.filter((w) => w.path.includes('Items') && !w.path.includes('SalesOrders') && !w.path.includes('PurchaseOrders'));
    expect(itemWrites.length).toBe(0);
  });

  it('2. 부족 -> PO 1건, 줄 단가 = 원장 price', async () => {
    mockLedgerItems = [
      { id: 'item_2', listId: 'wh-1', ref: {} as any, data: { quantity: 2, price: 3000, preferred_vendor_id: 'VENDOR-01', sku_code: 'SKU-ITEM-2' } },
    ];
    setupMockOrder({
      status: 'PENDING', branch_id: '본사', delivery_date: '2026-10-20',
      items: [{ item_id: 'item_2', item_name: '부품2', quantity: 5, price: 5000 }],
    });

    const res = await ScmPipelineService.approveSalesOrder('COMP-TEST', 'order-shortage', 'user-1');
    expect(res.success).toBe(true);
    expect(res.status).toBe('WAITING_PURCHASE');

    const poSets = writes.filter((w) => w.type === 'set' && w.path.includes('PurchaseOrders') && !w.path.includes('/Items/'));
    expect(poSets.length).toBe(1);
    expect(poSets[0].data.vendor_id).toBe('VENDOR-01');

    const poItemSets = writes.filter((w) => w.type === 'set' && w.path.includes('PurchaseOrders') && w.path.includes('/Items/'));
    expect(poItemSets.length).toBe(1);
    expect(poItemSets[0].data.quantity).toBe(3);
    expect(poItemSets[0].data.price).toBe(3000);
    expect(poItemSets[0].data.total_price).toBe(9000);
  });

  it('3. 원장에 없는 품목만 -> PO 0건, unmatched_item_ids 기록', async () => {
    mockLedgerItems = [];
    setupMockOrder({
      status: 'PENDING', branch_id: '본사', delivery_date: '2026-10-20',
      items: [
        { item_id: 'ITEM-DEFAULT', item_name: '기본품목', quantity: 3, price: 1000 },
        { item_id: 'item_0', item_name: '가상품목', quantity: 1, price: 2000 },
      ],
    });

    const res = await ScmPipelineService.approveSalesOrder('COMP-TEST', 'order-unmatched', 'user-1');
    expect(res.success).toBe(true);
    expect(res.status).toBe('WAITING_SHIPMENT');
    expect(writes.filter((w) => w.path.includes('PurchaseOrders')).length).toBe(0);

    const orderUpdate = writes.find((w) => w.type === 'update' && w.path.includes('SalesOrders') && !w.path.includes('/Items/'));
    expect(orderUpdate).toBeDefined();
    expect(orderUpdate!.data.status).toBe('WAITING_SHIPMENT');
    expect(orderUpdate!.data.unmatched_item_ids).toEqual(['ITEM-DEFAULT', 'item_0']);
  });

  it('4. Master_Items 경로 읽기·쓰기 0회', () => {
    expect(accessedPaths.filter((p) => p.includes('Master_Items')).length).toBe(0);
    expect(writes.filter((w) => w.path.includes('Master_Items')).length).toBe(0);
  });
});
