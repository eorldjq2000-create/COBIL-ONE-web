import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'SENTINEL_TS' },
}));

import { toKstDateString } from '@/lib/kst';
import { executeProductionComplete } from './executeProductionComplete';

interface WriteOp { op: 'update' | 'set'; path: string; data: Record<string, unknown>; }

describe('executeProductionComplete — Golden Tests', () => {
  let writes: WriteOp[] = [];
  let docStore: Map<string, any>;
  let transaction: any;
  let mockDb: any;
  const dateStr = toKstDateString();

  const makeDocRef = (path: string, id: string) => ({
    id, path, collection: (sub: string) => makeColRef(`${path}/${sub}`),
  });
  const makeColRef = (path: string) => ({
    path, doc: (id = 'mock-id') => makeDocRef(`${path}/${id}`, id),
  });

  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
    docStore = new Map();
    transaction = {
      get: vi.fn(async (ref: any) => {
        if (ref.path?.endsWith('Lists/WH-1/Items') || ref.path === 'Companies/COMP-A/Lists/WH-1/Items') {
          const docs: any[] = [];
          for (const [k, v] of docStore.entries()) {
            if (k.startsWith('Companies/COMP-A/Lists/WH-1/Items/')) {
              const itemId = k.split('/').pop()!;
              docs.push({ id: itemId, ref: makeDocRef(k, itemId), data: () => v });
            }
          }
          return { docs };
        }
        const stored = docStore.get(ref.path);
        return { exists: stored !== undefined, id: ref.id, data: () => stored };
      }),
      set: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'set', path: ref.path, data }); docStore.set(ref.path, data); }),
      update: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'update', path: ref.path, data }); docStore.set(ref.path, { ...(docStore.get(ref.path) || {}), ...data }); }),
    };
    mockDb = {
      collection: (col: string) => col === 'Users' ? { doc: () => ({ get: vi.fn(async () => ({ exists: false, data: () => ({}) })) }) } : makeColRef(col),
      runTransaction: vi.fn(async (cb: any) => cb(transaction)),
    };
  });

  const baseOrder = {
    status: 'IN_PROGRESS', planned_qty: 10, warehouse_id: 'WH-1', warehouse_name: '본사창고',
    product_name: '완제품 P', product_code: 'PRD-P', branch_uid: 'HQ',
  };

  const runExec = (orderData: any, key = 'KEY-1', good = 10, defect = 0) => {
    docStore.set('Companies/COMP-A/ProductionOrders/ORD-1', orderData);
    return executeProductionComplete({
      db: mockDb, targetCompanyCode: 'COMP-A', orderId: 'ORD-1', idempotencyKey: key,
      orderData: {} as any, whId: 'WH-1', verifiedUid: 'user-1', good_qty: good, defect_qty: defect, actorBranchUid: 'HQ',
    });
  };

  it('자재 2종 + 제품 기존', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/MAT-1', { item_name: '자재1', sku_code: 'MAT-1', quantity: 10, safety_stock: 5 });
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/MAT-2', { item_name: '자재2', sku_code: 'MAT-2', quantity: 20, safety_stock: 5 });
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/PRD-P', { item_name: '완제품 P', sku_code: 'PRD-P', quantity: 5, safety_stock: 5 });
    await runExec({ ...baseOrder, required_materials: [{ name: '자재1', sku_code: 'MAT-1', required_qty: 2 }, { name: '자재2', sku_code: 'MAT-2', required_qty: 3 }] }, 'KEY-1', 4, 0);

    expect(writes).toEqual([
      { op: 'update', path: 'Companies/COMP-A/Lists/WH-1/Items/MAT-1', data: { quantity: 8, status: '정상', updated_at: 'SENTINEL_TS' } },
      { op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/mock-id', data: { company_code: 'COMP-A', type: 'OUT', sub_type: '생산출고', item_id: 'MAT-1', item_name: '자재1', warehouse_id: 'WH-1', warehouse_name: '본사창고', quantity: 2, date: dateStr, created_at: 'SENTINEL_TS', created_by: 'user-1', note: '[완제품 P] 생산 출고', branch_uid: 'HQ' } },
      { op: 'update', path: 'Companies/COMP-A/Lists/WH-1/Items/MAT-2', data: { quantity: 17, status: '정상', updated_at: 'SENTINEL_TS' } },
      { op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/mock-id', data: { company_code: 'COMP-A', type: 'OUT', sub_type: '생산출고', item_id: 'MAT-2', item_name: '자재2', warehouse_id: 'WH-1', warehouse_name: '본사창고', quantity: 3, date: dateStr, created_at: 'SENTINEL_TS', created_by: 'user-1', note: '[완제품 P] 생산 출고', branch_uid: 'HQ' } },
      { op: 'update', path: 'Companies/COMP-A/Lists/WH-1/Items/PRD-P', data: { quantity: 9, status: '정상', updated_at: 'SENTINEL_TS' } },
      { op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/mock-id', data: { company_code: 'COMP-A', type: 'IN', sub_type: '생산입고', item_id: 'PRD-P', item_name: '완제품 P', warehouse_id: 'WH-1', warehouse_name: '본사창고', quantity: 4, date: dateStr, created_at: 'SENTINEL_TS', created_by: 'user-1', note: '생산 완료 입고', branch_uid: 'HQ' } },
      { op: 'update', path: 'Companies/COMP-A/ProductionOrders/ORD-1', data: { status: 'COMPLETED', good_qty: 4, defect_qty: 0, completed_at: 'SENTINEL_TS', completed_by: 'user-1', updated_at: 'SENTINEL_TS' } },
      { op: 'set', path: 'Companies/COMP-A/IdempotentKeys/KEY-1', data: { processedAt: expect.any(String), path: '/api/production/complete', method: 'POST' } },
    ]);
  });

  it('같은 자재 2줄(STKFIX1 합계)', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/MAT-1', { item_name: '자재1', sku_code: 'MAT-1', quantity: 10, safety_stock: 5 });
    await runExec({ ...baseOrder, required_materials: [{ name: '자재1', sku_code: 'MAT-1', required_qty: 3 }, { name: '자재1', sku_code: 'MAT-1', required_qty: 4 }] }, 'KEY-2', 0, 0);

    expect(writes).toEqual([
      { op: 'update', path: 'Companies/COMP-A/Lists/WH-1/Items/MAT-1', data: { quantity: 3, status: '부족', updated_at: 'SENTINEL_TS' } },
      { op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/mock-id', data: { company_code: 'COMP-A', type: 'OUT', sub_type: '생산출고', item_id: 'MAT-1', item_name: '자재1', warehouse_id: 'WH-1', warehouse_name: '본사창고', quantity: 3, date: dateStr, created_at: 'SENTINEL_TS', created_by: 'user-1', note: '[완제품 P] 생산 출고', branch_uid: 'HQ' } },
      { op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/mock-id', data: { company_code: 'COMP-A', type: 'OUT', sub_type: '생산출고', item_id: 'MAT-1', item_name: '자재1', warehouse_id: 'WH-1', warehouse_name: '본사창고', quantity: 4, date: dateStr, created_at: 'SENTINEL_TS', created_by: 'user-1', note: '[완제품 P] 생산 출고', branch_uid: 'HQ', is_alarm: true, alarm_type: 'LOW_STOCK', is_read: false, alarm_message: '자재1 재고 부족: 3개 (안전재고 5개)' } },
      { op: 'update', path: 'Companies/COMP-A/ProductionOrders/ORD-1', data: { status: 'COMPLETED', good_qty: 0, defect_qty: 0, completed_at: 'SENTINEL_TS', completed_by: 'user-1', updated_at: 'SENTINEL_TS' } },
      { op: 'set', path: 'Companies/COMP-A/IdempotentKeys/KEY-2', data: { processedAt: expect.any(String), path: '/api/production/complete', method: 'POST' } },
    ]);
  });

  it('제품 신규', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/MAT-1', { item_name: '자재1', sku_code: 'MAT-1', quantity: 10 });
    await runExec({ ...baseOrder, required_materials: [{ name: '자재1', sku_code: 'MAT-1', required_qty: 2 }] }, 'KEY-3', 5, 0);

    expect(writes).toEqual([
      { op: 'update', path: 'Companies/COMP-A/Lists/WH-1/Items/MAT-1', data: { quantity: 8, status: '부족', updated_at: 'SENTINEL_TS' } },
      { op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/mock-id', data: { company_code: 'COMP-A', type: 'OUT', sub_type: '생산출고', item_id: 'MAT-1', item_name: '자재1', warehouse_id: 'WH-1', warehouse_name: '본사창고', quantity: 2, date: dateStr, created_at: 'SENTINEL_TS', created_by: 'user-1', note: '[완제품 P] 생산 출고', branch_uid: 'HQ', is_alarm: true, alarm_type: 'LOW_STOCK', is_read: false, alarm_message: '자재1 재고 부족: 8개 (안전재고 10개)' } },
      { op: 'set', path: 'Companies/COMP-A/Lists/WH-1/Items/mock-id', data: { company_code: 'COMP-A', item_name: '완제품 P', warehouse_id: 'WH-1', warehouse_name: '본사창고', quantity: 5, status: '부족', sku_code: 'PRD-P', created_at: 'SENTINEL_TS', created_by: 'user-1', updated_at: 'SENTINEL_TS' } },
      { op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/mock-id', data: { company_code: 'COMP-A', type: 'IN', sub_type: '생산입고', item_id: 'mock-id', item_name: '완제품 P', warehouse_id: 'WH-1', warehouse_name: '본사창고', quantity: 5, date: dateStr, created_at: 'SENTINEL_TS', created_by: 'user-1', note: '생산 완료 입고 (신규 생성)', branch_uid: 'HQ' } },
      { op: 'update', path: 'Companies/COMP-A/ProductionOrders/ORD-1', data: { status: 'COMPLETED', good_qty: 5, defect_qty: 0, completed_at: 'SENTINEL_TS', completed_by: 'user-1', updated_at: 'SENTINEL_TS' } },
      { op: 'set', path: 'Companies/COMP-A/IdempotentKeys/KEY-3', data: { processedAt: expect.any(String), path: '/api/production/complete', method: 'POST' } },
    ]);
  });

  it('같은 멱등키 재요청(쓰기 0)', async () => {
    docStore.set('Companies/COMP-A/IdempotentKeys/KEY-DUP', { processedAt: '2026-10-09' });
    await expect(runExec(baseOrder, 'KEY-DUP')).rejects.toThrow('ALREADY_PROCESSED');
    expect(writes).toEqual([]);
  });
});
