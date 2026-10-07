import { beforeEach, describe, expect, it, vi } from 'vitest';
import { executeShipmentInstruct } from './shipmentInstruct';

describe('executeShipmentInstruct branch_uid (BR-D4)', () => {
  let writes: { ref: any; data: any }[] = [];

  const mockTransaction = {
    get: vi.fn(),
    set: vi.fn((ref, data) => { writes.push({ ref, data }); }),
    update: vi.fn((ref, data) => { writes.push({ ref, data }); }),
  };

  const makeDoc = (id = 'mock-doc'): any => ({
    id,
    ref: { id },
    collection: vi.fn(() => makeCollection()),
    get: vi.fn(async () => ({ exists: true, id, data: () => ({}) })),
  });
  const makeCollection = (): any => ({
    doc: vi.fn((id?: string) => makeDoc(id || 'mock-doc')),
    where: vi.fn(() => ({ limit: vi.fn(() => ({ get: vi.fn(async () => ({ empty: true, docs: [] })) })) })),
  });

  const mockDb = {
    runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(mockTransaction)),
    collection: vi.fn(() => makeCollection()),
  };

  const baseParams = {
    company_code: 'COMP-A',
    salesOrderId: 'SO-1',
    warehouseId: 'WH-1',
    lines: [{ item_key: 'ITEM-1', item_id: 'ITEM-1', item_name: '상품A', qty: 3, quantity: 3, line_no: 1 } as any],
    key: 'KEY-1',
    requestHash: 'hash-1',
    uid: 'user-1',
    userRole: 'master',
    userBranch: 'HQ',
    callerRank: '과장',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
  });

  const setupOrder = (soData: any) => {
    mockTransaction.get.mockImplementation(async (ref: any) => {
      if (ref?.id === 'SO-1') {
        return {
          exists: true,
          data: () => ({
            status: 'APPROVED',
            sales_order_no: 'SO-202610-001',
            branch_id: 'HQ',
            items: [{ item_id: 'ITEM-1', item_name: '상품A', quantity: 10, shipped_qty: 0, remaining_qty: 10 }],
            ...soData,
          }),
        };
      }
      return { exists: false, empty: true, docs: [] };
    });
  };

  it('(a) 작성자 branch_uid B1 (원천 없음) → branch_uid B1', async () => {
    setupOrder({});
    await executeShipmentInstruct(mockDb, {
      ...baseParams,
      userData: { branch_uid: 'B1' },
    });

    expect(writes.length).toBe(1);
    expect(writes[0].data.branch_uid).toBe('B1');
  });

  it('(b) 작성자 지점 없음 → HQ', async () => {
    setupOrder({});
    await executeShipmentInstruct(mockDb, {
      ...baseParams,
      userData: {},
    });

    expect(writes.length).toBe(1);
    expect(writes[0].data.branch_uid).toBe('HQ');
  });

  it('(c) payload branch_uid X → 무시되고 서버 값 반영', async () => {
    setupOrder({});
    await executeShipmentInstruct(mockDb, {
      ...baseParams,
      userData: { branch_uid: 'B1' },
      branch_uid: 'X',
    } as any);

    expect(writes.length).toBe(1);
    expect(writes[0].data.branch_uid).toBe('B1');
  });

  it('(d) 원천 있는 파생 → 원천 값 (SO branch_uid B2)', async () => {
    setupOrder({ branch_uid: 'B2' });
    await executeShipmentInstruct(mockDb, {
      ...baseParams,
      userData: { branch_uid: 'B1' },
    });

    expect(writes.length).toBe(1);
    expect(writes[0].data.branch_uid).toBe('B2');
  });

  it('(f) 기존 거절 (PENDING 수주) → 쓰기 0', async () => {
    setupOrder({ status: 'PENDING' });
    await expect(executeShipmentInstruct(mockDb, {
      ...baseParams,
      userData: { branch_uid: 'B1' },
    })).rejects.toThrow();

    expect(writes).toHaveLength(0);
  });
});
