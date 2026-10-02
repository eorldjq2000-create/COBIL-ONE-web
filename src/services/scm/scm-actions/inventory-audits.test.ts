import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handleCfoResolveAudit, handleAuditInventory } from './inventory-audits';

let docStore: Map<string, any>;
let writes: Array<{ ref: any; data: any }>;
let companyRef: any;
let adminDb: any;

beforeEach(() => {
  vi.clearAllMocks();
  docStore = new Map();
  writes = [];

  const createDocRef = (path: string, id: string) => ({
    id,
    path,
    get: vi.fn(async () => ({ exists: docStore.get(path) !== undefined, data: () => docStore.get(path) })),
    collection: (subCol: string) => ({
      doc: (subId?: string) => createDocRef(`${path}/${subCol}/${subId || 'mock-id'}`, subId || 'mock-id'),
    }),
  });

  companyRef = {
    collection: (colName: string) => ({
      doc: (docId?: string) => createDocRef(`${colName}/${docId || 'mock-draft-1'}`, docId || 'mock-draft-1'),
    }),
  };

  adminDb = {
    runTransaction: vi.fn(async (cb: any) => cb({
      get: vi.fn(async (ref: any) => ref.get()),
      set: vi.fn((ref: any, data: any) => {
        if (!ref.path.includes('Inventory_Transactions')) {
          writes.push({ ref, data });
        }
        docStore.set(ref.path, { ...(docStore.get(ref.path) || {}), ...data });
      }),
      update: vi.fn((ref: any, data: any) => {
        writes.push({ ref, data });
        docStore.set(ref.path, { ...(docStore.get(ref.path) || {}), ...data });
      }),
    })),
  };
});

describe('handleCfoResolveAudit', () => {

  const createContext = (draftId = 'draft-1') => ({
    payload: { draftId },
    companyRef,
    adminDb,
    uid: 'cfo-user-1',
    company_code: 'COMP-A',
  });

  it('1. 재고 그대로 → 반영 및 draft COMPLETED', async () => {
    docStore.set('InventoryAuditDrafts/draft-1', {
      status: 'PENDING_CFO',
      items: [{ item_id: 'item-1', list_id: 'wh-1', system_qty: 10, physical_qty: 8 }],
    });
    docStore.set('Lists/wh-1/Items/item-1', { quantity: 10 });

    const res = await handleCfoResolveAudit(createContext('draft-1'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);

    const draft = docStore.get('InventoryAuditDrafts/draft-1');
    expect(draft.status).toBe('COMPLETED');
    expect(draft.approved_by).toBe('cfo-user-1');
    expect(draft.approved_at).toBeDefined();

    const item = docStore.get('Lists/wh-1/Items/item-1');
    expect(item.quantity).toBe(8);
    expect(writes).toHaveLength(2);
  });

  it('2. 그 사이 재고 변동 → 409 STOCK_CHANGED_SINCE_AUDIT 및 쓰기 0', async () => {
    docStore.set('InventoryAuditDrafts/draft-1', {
      status: 'PENDING_CFO',
      items: [{ item_id: 'item-1', list_id: 'wh-1', system_qty: 10, physical_qty: 8 }],
    });
    docStore.set('Lists/wh-1/Items/item-1', { quantity: 15 });

    let err: any;
    try {
      await handleCfoResolveAudit(createContext('draft-1'));
    } catch (e) {
      err = e;
    }

    expect(err).toBeDefined();
    expect(err.status).toBe(409);
    expect(err.message).toContain('STOCK_CHANGED_SINCE_AUDIT');
    expect(writes).toHaveLength(0);
    expect(docStore.get('Lists/wh-1/Items/item-1').quantity).toBe(15);
    expect(docStore.get('InventoryAuditDrafts/draft-1').status).toBe('PENDING_CFO');
  });

  it('3. draft 없음 → 404 에러 및 쓰기 0', async () => {
    let err: any;
    try {
      await handleCfoResolveAudit(createContext('draft-not-found'));
    } catch (e) {
      err = e;
    }

    expect(err).toBeDefined();
    expect(err.status).toBe(404);
    expect(err.message).toContain('Draft not found');
    expect(writes).toHaveLength(0);
  });

  it('4. 이미 COMPLETED → 409 에러 및 쓰기 0', async () => {
    docStore.set('InventoryAuditDrafts/draft-already-done', {
      status: 'COMPLETED',
      items: [{ item_id: 'item-1', list_id: 'wh-1', system_qty: 10, physical_qty: 8 }],
    });

    let err: any;
    try {
      await handleCfoResolveAudit(createContext('draft-already-done'));
    } catch (e) {
      err = e;
    }

    expect(err).toBeDefined();
    expect(err.status).toBe(409);
    expect(err.message).toContain('이미 처리된 감사 초안');
    expect(writes).toHaveLength(0);
  });
});

describe('handleAuditInventory', () => {
  const createAuditContext = (items: any[]) => ({
    payload: { auditData: { title: '정기실사' }, items },
    companyRef,
    adminDb,
    uid: 'auditor-1',
    company_code: 'COMP-A',
  });

  it('클라이언트 system_qty 와 실사 같아도 서버 재고(10)-실사(2)로 손실(80만→PENDING_CFO), Items 쓰기 0회', async () => {
    docStore.set('Lists/wh-1/Items/item-1', { quantity: 10, price: 100000 });
    const res = await handleAuditInventory(
      createAuditContext([{ item_id: 'item-1', list_id: 'wh-1', system_qty: 2, physical_qty: 2 }])
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('PENDING_CFO');
    expect(body.totalLossAmount).toBe(800000);
    expect(writes.filter((w) => w.ref.path.includes('/Items/'))).toHaveLength(0);
    expect(docStore.get('Lists/wh-1/Items/item-1').quantity).toBe(10);
  });

  it('품목 없음 404·쓰기 0회', async () => {
    let err: any;
    try {
      await handleAuditInventory(createAuditContext([{ item_id: 'no-item', list_id: 'wh-1', physical_qty: 5 }]));
    } catch (e) {
      err = e;
    }
    expect(err).toBeDefined();
    expect(err.status).toBe(404);
    expect(writes).toHaveLength(0);
  });

  it('physical_qty 음수 400·쓰기 0회', async () => {
    const res = await handleAuditInventory(
      createAuditContext([{ item_id: 'item-1', list_id: 'wh-1', physical_qty: -1 }])
    );
    expect(res.status).toBe(400);
    expect(writes).toHaveLength(0);
  });

  it('draft에 저장된 system_qty가 서버 값', async () => {
    docStore.set('Lists/wh-1/Items/item-1', { quantity: 10, price: 100000 });
    await handleAuditInventory(
      createAuditContext([{ item_id: 'item-1', list_id: 'wh-1', system_qty: 999, physical_qty: 2 }])
    );
    const draft = docStore.get('InventoryAuditDrafts/mock-draft-1');
    expect(draft).toBeDefined();
    expect(draft.items[0].system_qty).toBe(10);
  });

  it('quantity 문자열 "5" → 장부 5', async () => {
    docStore.set('Lists/wh-1/Items/item-1', { quantity: "5", price: 10000 });
    await handleAuditInventory(
      createAuditContext([{ item_id: 'item-1', list_id: 'wh-1', system_qty: 0, physical_qty: 5 }])
    );
    const draft = docStore.get('InventoryAuditDrafts/mock-draft-1');
    expect(draft).toBeDefined();
    expect(draft.items[0].system_qty).toBe(5);
  });
});
