import { describe, it, expect, vi, beforeEach } from 'vitest';
import { executeProductionComplete } from './executeProductionComplete';

describe('executeProductionComplete duplicateRows (STKFIX1)', () => {
  let txSetCalls: Array<{ ref: any; data: any }>;
  let txUpdateCalls: Array<{ ref: any; data: any }>;
  let mockDb: any;

  beforeEach(() => {
    vi.clearAllMocks();
    txSetCalls = [];
    txUpdateCalls = [];
  });

  const setupMockDb = ({ orderData, invDocs }: { orderData: Record<string, unknown>; invDocs: Array<{ id: string; data: () => Record<string, unknown> }> }) => {
    const transaction = {
      get: vi.fn(async (ref: any) => {
        if (ref.path?.includes('IdempotentKeys')) return { exists: false };
        if (ref.path?.includes('ProductionOrders')) return { exists: true, data: () => orderData };
        if (ref.path?.includes('Lists/wh-1/Items')) return { docs: invDocs };
        return { exists: false, data: () => ({}) };
      }),
      set: vi.fn((ref: any, data: any) => { txSetCalls.push({ ref, data }); }),
      update: vi.fn((ref: any, data: any) => { txUpdateCalls.push({ ref, data }); }),
    };

    const makeDocRef = (path: string): any => ({
      id: path.split('/').pop() || 'mock-id', path,
      collection: (sub: string) => makeColRef(`${path}/${sub}`),
      get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }),
    });
    const makeColRef = (path: string): any => ({
      path, doc: (id?: string) => makeDocRef(`${path}/${id || 'mock-auto-id'}`),
    });

    mockDb = {
      collection: (col: string) => col === 'Users' ? { doc: () => ({ get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }) }) } : makeColRef(col),
      runTransaction: vi.fn(async (cb: any) => cb(transaction)),
    };
  };

  const baseOrder = { status: 'IN_PROGRESS', planned_qty: 1, warehouse_id: 'wh-1', warehouse_name: '제1창고', product_name: '완제품 X' };

  const runComplete = (orderData: Record<string, unknown>, invDocs: any[], good_qty = 0) => {
    setupMockDb({ orderData, invDocs });
    return executeProductionComplete({
      db: mockDb, targetCompanyCode: 'COMP_A', orderId: 'ORD_1', idempotencyKey: 'IDEM_1',
      orderData: {} as any, whId: 'wh-1', verifiedUid: 'user-1', good_qty,
    });
  };

  it('1. 같은 자재 2줄(3+4, 재고 10) → update 1회 quantity 3, IT 2건(3·4)', async () => {
    const orderData = { ...baseOrder, required_materials: [{ name: '자재 A', required_qty: 3, sku_code: 'MAT-A' }, { name: '자재 A', required_qty: 4, sku_code: 'MAT-A' }] };
    const invDocs = [{ id: 'inv-a', data: () => ({ item_name: '자재 A', sku_code: 'MAT-A', quantity: 10 }) }];
    await runComplete(orderData, invDocs);

    const itemUpdates = txUpdateCalls.filter((c) => c.ref.path?.includes('Lists/wh-1/Items/inv-a'));
    expect(itemUpdates.length).toBe(1);
    expect(itemUpdates[0].data.quantity).toBe(3);

    const outTxs = txSetCalls.filter((c) => c.data.type === 'OUT');
    expect(outTxs.length).toBe(2);
    expect(outTxs[0].data.quantity).toBe(3);
    expect(outTxs[1].data.quantity).toBe(4);
    expect(outTxs[0].data.item_id).toBe('inv-a');
    expect(outTxs[1].data.item_id).toBe('inv-a');
  });

  it('2. 같은 자재 2줄 합계 부족(6+6, 재고 10) → 오류·쓰기 0', async () => {
    const orderData = { ...baseOrder, required_materials: [{ name: '자재 A', required_qty: 6, sku_code: 'MAT-A' }, { name: '자재 A', required_qty: 6, sku_code: 'MAT-A' }] };
    const invDocs = [{ id: 'inv-a', data: () => ({ item_name: '자재 A', sku_code: 'MAT-A', quantity: 10 }) }];

    await expect(runComplete(orderData, invDocs)).rejects.toThrow('[자재 A] 자재가 부족합니다.');
    expect(txSetCalls.length).toBe(0);
    expect(txUpdateCalls.length).toBe(0);
  });

  it('3. 보류 있는 자재 합계 기준 assertAvailable', async () => {
    const orderData = { ...baseOrder, required_materials: [{ name: '자재 A', required_qty: 4, sku_code: 'MAT-A' }, { name: '자재 A', required_qty: 3, sku_code: 'MAT-A' }] };
    const invDocs = [{ id: 'inv-a', data: () => ({ item_name: '자재 A', sku_code: 'MAT-A', quantity: 10, qc_hold_qty: 4 }) }];

    await expect(runComplete(orderData, invDocs)).rejects.toThrow('재고가 부족합니다');
    expect(txSetCalls.length).toBe(0);
    expect(txUpdateCalls.length).toBe(0);
  });

  it('4. 서로 다른 자재 1줄씩 → 지금과 동일한 쓰기(update 각 1·IT 각 1)', async () => {
    const orderData = { ...baseOrder, required_materials: [{ name: '자재 A', required_qty: 3, sku_code: 'MAT-A' }, { name: '자재 B', required_qty: 4, sku_code: 'MAT-B' }] };
    const invDocs = [
      { id: 'inv-a', data: () => ({ item_name: '자재 A', sku_code: 'MAT-A', quantity: 10 }) },
      { id: 'inv-b', data: () => ({ item_name: '자재 B', sku_code: 'MAT-B', quantity: 20 }) },
    ];
    await runComplete(orderData, invDocs);

    expect(txUpdateCalls.find((c) => c.ref.path?.includes('inv-a'))?.data.quantity).toBe(7);
    expect(txUpdateCalls.find((c) => c.ref.path?.includes('inv-b'))?.data.quantity).toBe(16);
    const outTxs = txSetCalls.filter((c) => c.data.type === 'OUT');
    expect(outTxs.length).toBe(2);
    expect(outTxs.find((tx) => tx.data.item_id === 'inv-a')?.data.quantity).toBe(3);
    expect(outTxs.find((tx) => tx.data.item_id === 'inv-b')?.data.quantity).toBe(4);
  });

  it('5. 완제품=자재 → VALIDATION_ERROR·쓰기 0', async () => {
    const orderData = { ...baseOrder, product_name: '자재 A', required_materials: [{ name: '자재 A', required_qty: 2, sku_code: 'MAT-A' }] };
    const invDocs = [{ id: 'inv-a', data: () => ({ item_name: '자재 A', sku_code: 'MAT-A', quantity: 10 }) }];

    await expect(runComplete(orderData, invDocs, 1)).rejects.toThrow('VALIDATION_ERROR: 완제품과 자재가 같은 품목입니다.');
    expect(txSetCalls.length).toBe(0);
    expect(txUpdateCalls.length).toBe(0);
  });

  it('6. 알람 txPatch 는 마지막 IT 에만', async () => {
    const orderData = { ...baseOrder, required_materials: [{ name: '자재 A', required_qty: 3, sku_code: 'MAT-A' }, { name: '자재 A', required_qty: 4, sku_code: 'MAT-A' }] };
    const invDocs = [{ id: 'inv-a', data: () => ({ item_name: '자재 A', sku_code: 'MAT-A', quantity: 10, safety_stock: 5 }) }];
    await runComplete(orderData, invDocs);

    const outTxs = txSetCalls.filter((c) => c.data.type === 'OUT');
    expect(outTxs.length).toBe(2);
    expect(outTxs[0].data.is_alarm).toBeUndefined();
    expect(outTxs[1].data.is_alarm).toBe(true);
    expect(outTxs[1].data.alarm_type).toBe('LOW_STOCK');
  });
});
