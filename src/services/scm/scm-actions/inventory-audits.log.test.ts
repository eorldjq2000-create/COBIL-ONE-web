import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handleAuditInventory, handleCfoResolveAudit } from './inventory-audits';

describe('inventory-audits Inventory_Transactions log', () => {
  let docStore: Map<string, any>;
  let writes: Array<{ ref: any; data: any; type: 'set' | 'update' }>;
  let companyRef: any;
  let adminDb: any;

  beforeEach(() => {
    vi.clearAllMocks();
    docStore = new Map();
    writes = [];

    const createDocRef = (path: string, id: string) => ({
      id,
      path,
      get: vi.fn(async () => ({
        exists: docStore.get(path) !== undefined,
        data: () => docStore.get(path),
      })),
      collection: (subCol: string) => ({
        doc: (subId?: string) =>
          createDocRef(`${path}/${subCol}/${subId || 'mock-id'}`, subId || 'mock-id'),
      }),
    });

    companyRef = {
      collection: (colName: string) => ({
        doc: (docId?: string) =>
          createDocRef(`${colName}/${docId || 'mock-doc-id'}`, docId || 'mock-doc-id'),
      }),
    };

    adminDb = {
      runTransaction: vi.fn(async (cb: any) =>
        cb({
          get: vi.fn(async (ref: any) => ref.get()),
          set: vi.fn((ref: any, data: any) => {
            writes.push({ ref, data, type: 'set' });
            docStore.set(ref.path, { ...(docStore.get(ref.path) || {}), ...data });
          }),
          update: vi.fn((ref: any, data: any) => {
            writes.push({ ref, data, type: 'update' });
            docStore.set(ref.path, { ...(docStore.get(ref.path) || {}), ...data });
          }),
        }),
      ),
    };
  });

  it('차이가 있는 품목만 Inventory_Transactions 기록되고 차이 0은 기록되지 않는다', async () => {
    // 손실 50만 원 미만으로 설정하여 자동 승인(COMPLETED) 발생 유도
    // item-1: 기존 10, 실사 8 (차이 2, 단가 1000 => 손실 2000)
    // item-2: 기존 5, 실사 5 (차이 0, 단가 1000 => 손실 0)
    docStore.set('Lists/wh-1/Items/item-1', {
      item_name: '품목1',
      quantity: 10,
      price: 1000,
      safety_stock: 5,
    });
    docStore.set('Lists/wh-1/Items/item-2', {
      item_name: '품목2',
      quantity: 5,
      price: 1000,
      safety_stock: 5,
    });

    const context = {
      payload: {
        auditData: { title: '정기실사' },
        items: [
          { item_id: 'item-1', list_id: 'wh-1', physical_qty: 8 },
          { item_id: 'item-2', list_id: 'wh-1', physical_qty: 5 },
        ],
      },
      companyRef,
      adminDb,
      uid: 'auditor-1',
      company_code: 'COMP-A',
    };

    const res = await handleAuditInventory(context);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('COMPLETED');

    const txWrites = writes.filter(
      (w) => w.type === 'set' && w.ref.path.startsWith('Inventory_Transactions/'),
    );
    expect(txWrites).toHaveLength(1);
    expect(txWrites[0].data).toMatchObject({
      company_code: 'COMP-A',
      item_id: 'item-1',
      list_id: 'wh-1',
      type: 'OUT',
      quantity: 2,
      previous_quantity: 10,
      new_quantity: 8,
      memo: '재고 실사 반영',
      reason_code: 'AUDIT_DIFF',
    });
  });

  it('physical_qty가 음수면 트랜잭션이 실패하고 품목 update가 0회 발생한다', async () => {
    docStore.set('Lists/wh-1/Items/item-1', {
      item_name: '품목1',
      quantity: 10,
      price: 1000,
      safety_stock: 5,
    });

    const context = {
      payload: {
        auditData: { title: '정기실사' },
        items: [{ item_id: 'item-1', list_id: 'wh-1', physical_qty: -3 }],
      },
      companyRef,
      adminDb,
      uid: 'auditor-1',
      company_code: 'COMP-A',
    };

    const res = await handleAuditInventory(context);
    expect(res.status).toBe(400);

    const itemUpdates = writes.filter(
      (w) => w.type === 'update' && w.ref.path.startsWith('Lists/wh-1/Items/'),
    );
    expect(itemUpdates).toHaveLength(0);
  });
});
