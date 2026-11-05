import { beforeEach, describe, expect, it, vi } from 'vitest';
import { executeShipment } from './executeShipment';

describe('executeShipment branch_uid (BR-D4)', () => {
  let writes: { ref: any; data: any }[] = [];

  const mockTransaction = {
    get: vi.fn(),
    set: vi.fn((ref, data) => { writes.push({ ref, data }); }),
    update: vi.fn((ref, data) => { writes.push({ ref, data }); }),
    delete: vi.fn(),
  };

  const makeDoc = (id = 'mock-doc'): any => ({
    id,
    ref: { id },
    collection: vi.fn(() => makeCollection()),
    get: vi.fn(async () => ({ exists: true, id, data: () => ({}) })),
  });
  const makeCollection = (): any => ({
    doc: vi.fn((id?: string) => makeDoc(id || 'mock-doc')),
    where: vi.fn(() => ({ limit: vi.fn(() => ({ get: vi.fn(async () => ({ empty: true, size: 0, docs: [] })) })) })),
    limit: vi.fn((_n?: number) => ({ empty: true, size: 0, docs: [], get: vi.fn(async () => ({ empty: true, size: 0, docs: [] })) })),
  });

  const mockDb = {
    runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(mockTransaction)),
    collection: vi.fn(() => makeCollection()),
  };

  const salesOrderRef = { id: 'SO-BR-1', collection: vi.fn(() => ({ empty: true, docs: [] })) };
  const shipmentRef = { id: 'SH-BR-1' };
  const whItemRef = { id: 'ITEM-1', path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-1', collection: vi.fn(() => makeCollection()) };

  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
  });

  const setupOrder = (orderData: any) => {
    mockTransaction.get.mockImplementation(async (ref: any) => {
      if (ref === salesOrderRef) {
        return {
          exists: true,
          data: () => ({
            order_number: 'SO-NUM-1',
            status: 'WAITING_PURCHASE',
            items: [{ item_id: 'ITEM-1', quantity: 5, shipped_qty: 0, price: 1000 }],
            ...orderData,
          }),
        };
      }
      if ((ref.id === undefined && typeof ref.empty !== 'undefined') || ref?.empty !== undefined || ref?.path?.includes('Serials')) {
        return { empty: true, size: 0, docs: [] };
      }
      return {
        exists: true,
        id: 'ITEM-1',
        ref: whItemRef,
        data: () => ({ quantity: 20, item_name: '상품-1' }),
      };
    });
  };

  it('(a) 작성자 branch_uid B1 (원천 지점 없음) → branch_uid B1', async () => {
    setupOrder({});
    await executeShipment(mockDb, {
      company_code: 'COMP-A',
      salesOrderId: 'SO-BR-1',
      warehouseId: 'WH-1',
      requestHash: 'hash-a',
      shipmentRef,
      salesOrderRef,
      shipmentNo: 'SH-001',
      uid: 'user-1',
      userRole: 'master',
      userData: { branch_uid: 'B1' },
    });

    const shWrite = writes.find(w => w.ref === shipmentRef);
    expect(shWrite).toBeDefined();
    expect(shWrite!.data.branch_uid).toBe('B1');
  });

  it('(b) 작성자 지점 없음 → HQ', async () => {
    setupOrder({});
    await executeShipment(mockDb, {
      company_code: 'COMP-A',
      salesOrderId: 'SO-BR-1',
      warehouseId: 'WH-1',
      requestHash: 'hash-b',
      shipmentRef,
      salesOrderRef,
      shipmentNo: 'SH-002',
      uid: 'user-2',
      userRole: 'master',
      userData: {},
    });

    const shWrite = writes.find(w => w.ref === shipmentRef);
    expect(shWrite).toBeDefined();
    expect(shWrite!.data.branch_uid).toBe('HQ');
  });

  it('(c) payload branch_uid X → 무시되고 서버 값 반영', async () => {
    setupOrder({});
    await executeShipment(mockDb, {
      company_code: 'COMP-A',
      salesOrderId: 'SO-BR-1',
      warehouseId: 'WH-1',
      requestHash: 'hash-c',
      shipmentRef,
      salesOrderRef,
      shipmentNo: 'SH-003',
      uid: 'user-3',
      userRole: 'master',
      userData: { branch_uid: 'B1' },
      branch_uid: 'X',
    } as any);

    const shWrite = writes.find(w => w.ref === shipmentRef);
    expect(shWrite).toBeDefined();
    expect(shWrite!.data.branch_uid).toBe('B1');
  });

  it('(d) 원천 있는 파생 → 원천 값 (SO branch_uid B2 우선)', async () => {
    setupOrder({ branch_uid: 'B2' });
    await executeShipment(mockDb, {
      company_code: 'COMP-A',
      salesOrderId: 'SO-BR-1',
      warehouseId: 'WH-1',
      requestHash: 'hash-d',
      shipmentRef,
      salesOrderRef,
      shipmentNo: 'SH-004',
      uid: 'user-4',
      userRole: 'master',
      userData: { branch_uid: 'B1' },
    });

    const shWrite = writes.find(w => w.ref === shipmentRef);
    expect(shWrite).toBeDefined();
    expect(shWrite!.data.branch_uid).toBe('B2');
  });

  it('(f) 기존 거절 (PENDING 수주) → 쓰기 0', async () => {
    setupOrder({ status: 'PENDING' });
    await expect(executeShipment(mockDb, {
      company_code: 'COMP-A',
      salesOrderId: 'SO-BR-1',
      warehouseId: 'WH-1',
      requestHash: 'hash-f',
      shipmentRef,
      salesOrderRef,
      shipmentNo: 'SH-005',
      uid: 'user-5',
      userRole: 'master',
      userData: { branch_uid: 'B1' },
    })).rejects.toThrow();

    expect(writes).toHaveLength(0);
  });
});
