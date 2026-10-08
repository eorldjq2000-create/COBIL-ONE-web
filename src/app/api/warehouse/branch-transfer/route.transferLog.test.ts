import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

describe('POST /api/warehouse/branch-transfer transfer log & alarm separation', () => {
  let sets: Array<{ ref: any; data: any }>;
  let updates: Array<{ ref: any; data: any }>;
  let docIdCounter: number;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-agent-1',
      userData: { company_code: 'COMP-A', user_name: '테스터', branch_uid: 'B-HQ' },
    });
    sets = [];
    updates = [];
    docIdCounter = 0;
  });

  const setupMock = (params: {
    sourceData: Record<string, any>;
    destItem?: { id: string; data: Record<string, any> } | null;
  }) => {
    const makeRef = (path: string, id: string) => ({
      id, path,
      collection: (subCol: string) => ({
        doc: (subId?: string) => makeRef(`${path}/${subCol}/${subId || `${subCol}-${++docIdCounter}`}`, subId || `${subCol}-${docIdCounter}`),
        where: () => ({ limit: () => ({ isQuery: true, subCol }) }),
      }),
    });
    const rootRef = makeRef('Companies/COMP-A', 'COMP-A');

    mocks.getAdminDb.mockReturnValue({
      collection: () => ({ doc: () => rootRef }),
      runTransaction: vi.fn(async (cb) => cb({
        get: vi.fn(async (ref: any) => {
          if (ref?.isQuery) {
            return params.destItem
              ? { empty: false, docs: [{ ref: makeRef(`dest-path/${params.destItem.id}`, params.destItem.id), id: params.destItem.id, data: () => params.destItem!.data }] }
              : { empty: true, docs: [] };
          }
          return { exists: true, data: () => params.sourceData };
        }),
        set: vi.fn((ref: any, data: any) => sets.push({ ref, data })),
        update: vi.fn((ref: any, data: any) => updates.push({ ref, data })),
      })),
    });
  };

  const req = (body: Record<string, any>) =>
    new NextRequest('http://localhost:3000/api/warehouse/branch-transfer', { method: 'POST', body: JSON.stringify(body) });

  it('1. 알람 없는 이동 → 이력 2건(OUT·IN, sub_type·list_id·counterpart·transfer_log_id) + 수량 결과 동일', async () => {
    setupMock({
      sourceData: { quantity: 100, safety_stock: 10, item_name: '부품A' },
      destItem: { id: 'dest-item-1', data: { quantity: 20, item_name: '부품A' } },
    });

    const res = await POST(req({
      fromListId: 'WH-SRC', toListId: 'WH-DST', itemId: 'item-src',
      sku_code: 'SKU-001', item_name: '부품A', amount: 5,
    }));
    expect(res.status).toBe(200);

    const txSets = sets.filter((s) => s.ref.path.includes('Inventory_Transactions'));
    expect(txSets).toHaveLength(2);

    const outTx = txSets.find((s) => s.data.type === 'OUT');
    const inTx = txSets.find((s) => s.data.type === 'IN');
    const transferLog = sets.find((s) => s.ref.path.includes('Transfer_Logs'));

    expect(transferLog).toBeDefined();
    expect(outTx).toBeDefined();
    expect(inTx).toBeDefined();

    expect(outTx!.data).toEqual(expect.objectContaining({
      type: 'OUT',
      sub_type: '지점이동',
      list_id: 'WH-SRC',
      counterpart_list_id: 'WH-DST',
      transfer_log_id: transferLog!.ref.id,
      quantity: 5,
      previous_quantity: 100,
      new_quantity: 95,
      memo: 'BRANCH_TRANSFER_OUT',
    }));
    expect(outTx!.data.is_alarm).toBeUndefined();

    expect(inTx!.data).toEqual(expect.objectContaining({
      type: 'IN',
      sub_type: '지점이동',
      list_id: 'WH-DST',
      counterpart_list_id: 'WH-SRC',
      transfer_log_id: transferLog!.ref.id,
      quantity: 5,
      previous_quantity: 20,
      new_quantity: 25,
      memo: 'BRANCH_TRANSFER_IN',
    }));
    expect(inTx!.data.is_alarm).toBeUndefined();

    expect(updates).toEqual(expect.arrayContaining([
      expect.objectContaining({ data: expect.objectContaining({ quantity: 25 }) }),
      expect.objectContaining({ data: expect.objectContaining({ quantity: 95 }) }),
    ]));
  });

  it('2. 도착 신규 품목 → IN 이력 item_id 가 새 문서 id', async () => {
    setupMock({
      sourceData: { quantity: 100, safety_stock: 10, item_name: '신규품목' },
      destItem: null,
    });

    const res = await POST(req({
      fromListId: 'WH-SRC', toListId: 'WH-DST', itemId: 'item-src',
      sku_code: 'SKU-NEW', item_name: '신규품목', amount: 8, price: 5000,
    }));
    expect(res.status).toBe(200);

    const inTx = sets.find((s) => s.ref.path.includes('Inventory_Transactions') && s.data.type === 'IN');
    expect(inTx).toBeDefined();

    const newItemSet = sets.find((s) => s.ref.path.includes('Items/') && s.data.sku_code === 'SKU-NEW');
    expect(newItemSet).toBeDefined();
    expect(inTx!.data.item_id).toBe(newItemSet!.ref.id);
    expect(inTx!.data.previous_quantity).toBe(0);
    expect(inTx!.data.new_quantity).toBe(8);
  });

  it('3. 알람 교차 → txPatch 는 OUT 에만', async () => {
    setupMock({
      sourceData: { quantity: 10, safety_stock: 10, item_name: '알람품목' },
      destItem: { id: 'dest-item-2', data: { quantity: 0, item_name: '알람품목' } },
    });

    const res = await POST(req({
      fromListId: 'WH-SRC', toListId: 'WH-DST', itemId: 'item-src',
      sku_code: 'SKU-ALARM', item_name: '알람품목', amount: 5,
    }));
    expect(res.status).toBe(200);

    const outTx = sets.find((s) => s.ref.path.includes('Inventory_Transactions') && s.data.type === 'OUT');
    const inTx = sets.find((s) => s.ref.path.includes('Inventory_Transactions') && s.data.type === 'IN');

    expect(outTx!.data.is_alarm).toBe(true);
    expect(outTx!.data.alarm_type).toBe('LOW_STOCK');
    expect(inTx!.data.is_alarm).toBeUndefined();
  });

  it('4. 재고 부족 → 쓰기 0', async () => {
    setupMock({
      sourceData: { quantity: 3, safety_stock: 10, item_name: '부족품목' },
      destItem: { id: 'dest-item-3', data: { quantity: 0 } },
    });

    const res = await POST(req({
      fromListId: 'WH-SRC', toListId: 'WH-DST', itemId: 'item-src',
      sku_code: 'SKU-SHORT', amount: 5,
    }));
    expect(res.status).toBe(400);
    expect(sets).toHaveLength(0);
    expect(updates).toHaveLength(0);
  });
});
