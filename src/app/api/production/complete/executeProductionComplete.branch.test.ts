import { describe, it, expect, vi, beforeEach } from 'vitest';
import { executeProductionComplete } from './executeProductionComplete';

describe('executeProductionComplete branch isolation (BR-D6)', () => {
  let txSetCalls: Array<{ ref: any; data: any }>;
  let txUpdateCalls: Array<{ ref: any; data: any }>;
  let mockDb: any;

  beforeEach(() => {
    vi.clearAllMocks();
    txSetCalls = [];
    txUpdateCalls = [];
  });

  const setupMockDb = ({
    userBranch,
    orderBranch,
    orderStatus = 'IN_PROGRESS',
  }: {
    userBranch?: string;
    orderBranch?: string;
    orderStatus?: string;
  }) => {
    const orderData = {
      product_name: '테스트 완제품',
      status: orderStatus,
      planned_qty: 10,
      warehouse_id: 'wh-1',
      warehouse_name: '메인창고',
      required_materials: [
        { name: '원자재 A', required_qty: 5, sku_code: 'MAT-A' },
      ],
      ...(orderBranch ? { branch_uid: orderBranch } : {}),
    };

    const invDoc = {
      id: 'inv-mat-a',
      data: () => ({ item_name: '원자재 A', sku_code: 'MAT-A', quantity: 100 }),
    };
    const productInvDoc = {
      id: 'inv-product',
      data: () => ({ item_name: '테스트 완제품', quantity: 20 }),
    };

    const transaction = {
      get: vi.fn(async (ref: any) => {
        if (ref.path?.includes('IdempotentKeys')) return { exists: false };
        if (ref.path?.includes('ProductionOrders')) return { exists: true, data: () => orderData };
        if (ref.path?.includes('Lists/wh-1/Items')) return { docs: [invDoc, productInvDoc] };
        return { exists: false, data: () => ({}) };
      }),
      set: vi.fn((ref: any, data: any) => {
        txSetCalls.push({ ref, data });
      }),
      update: vi.fn((ref: any, data: any) => {
        txUpdateCalls.push({ ref, data });
      }),
    };

    const makeDocRef = (path: string): any => ({
      id: path.split('/').pop() || 'mock-id',
      path,
      collection: vi.fn((subCol: string) => makeColRef(`${path}/${subCol}`)),
      get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }),
    });

    const makeColRef = (path: string): any => ({
      path,
      doc: vi.fn((docId?: string) => makeDocRef(`${path}/${docId || 'mock-auto-id'}`)),
    });

    mockDb = {
      collection: vi.fn((col: string) => {
        if (col === 'Users') {
          return {
            doc: vi.fn((uid: string) => ({
              get: vi.fn().mockResolvedValue({
                exists: userBranch !== undefined,
                data: () => ({ branch_uid: userBranch }),
              }),
            })),
          };
        }
        return makeColRef(col);
      }),
      runTransaction: vi.fn(async (cb: any) => cb(transaction)),
    };
  };

  it('(a) 작성자 branch_uid B1, 원천 지점 없음 → Inventory_Transactions에 B1 기록', async () => {
    setupMockDb({ userBranch: 'B1' });
    await executeProductionComplete({
      db: mockDb,
      targetCompanyCode: 'COMP_A',
      orderId: 'ORD_1',
      idempotencyKey: 'IDEM_1',
      orderData: {} as any,
      whId: 'wh-1',
      verifiedUid: 'u_b1',
    });

    const txCalls = txSetCalls.filter((c) => c.ref.path?.includes('Inventory_Transactions'));
    expect(txCalls.length).toBeGreaterThan(0);
    for (const call of txCalls) {
      expect(call.data.branch_uid).toBe('B1');
      const keys = Object.keys(call.data);
      expect(keys[keys.length - 1]).toBe('branch_uid');
    }
  });

  it('(b) 작성자 지점 없음 → Inventory_Transactions에 HQ 기록', async () => {
    setupMockDb({});
    await executeProductionComplete({
      db: mockDb,
      targetCompanyCode: 'COMP_A',
      orderId: 'ORD_1',
      idempotencyKey: 'IDEM_1',
      orderData: {} as any,
      whId: 'wh-1',
      verifiedUid: 'u_nohq',
    });

    const txCalls = txSetCalls.filter((c) => c.ref.path?.includes('Inventory_Transactions'));
    expect(txCalls.length).toBeGreaterThan(0);
    for (const call of txCalls) {
      expect(call.data.branch_uid).toBe('HQ');
    }
  });

  it('(c) payload branch_uid X 무시 & (d) 원천 있는 파생 → 원천 값 SRC_BRANCH', async () => {
    setupMockDb({ userBranch: 'B1', orderBranch: 'SRC_BRANCH' });
    await executeProductionComplete({
      db: mockDb,
      targetCompanyCode: 'COMP_A',
      orderId: 'ORD_1',
      idempotencyKey: 'IDEM_1',
      orderData: { branch_uid: 'PAYLOAD_X' } as any,
      whId: 'wh-1',
      verifiedUid: 'u_b1',
    });

    const txCalls = txSetCalls.filter((c) => c.ref.path?.includes('Inventory_Transactions'));
    expect(txCalls.length).toBeGreaterThan(0);
    for (const call of txCalls) {
      expect(call.data.branch_uid).toBe('SRC_BRANCH');
    }
  });

  it('(f) 기존 거절 (이미 완료된 주문) → 쓰기 0', async () => {
    setupMockDb({ userBranch: 'B1', orderStatus: 'COMPLETED' });
    await expect(
      executeProductionComplete({
        db: mockDb,
        targetCompanyCode: 'COMP_A',
        orderId: 'ORD_1',
        idempotencyKey: 'IDEM_1',
        orderData: {} as any,
        whId: 'wh-1',
        verifiedUid: 'u_b1',
      })
    ).rejects.toThrow('ALREADY_COMPLETED');

    const txCalls = txSetCalls.filter((c) => c.ref.path?.includes('Inventory_Transactions'));
    expect(txCalls.length).toBe(0);
  });
});
