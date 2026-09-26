import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handleCfoResolveAudit } from './inventory-audits';

describe('handleCfoResolveAudit', () => {
  let docStore: Map<string, any>;
  let writes: Array<{ ref: any; data: any }>;
  let companyRef: any;
  let adminDb: any;

  beforeEach(() => {
    vi.clearAllMocks();
    docStore = new Map();
    writes = [];

    companyRef = {
      collection: (colName: string) => ({
        doc: (docId: string) => ({
          id: docId,
          path: `${colName}/${docId}`,
          get: vi.fn(async () => {
            const path = `${colName}/${docId}`;
            const data = docStore.get(path);
            return { exists: data !== undefined, data: () => data };
          }),
        }),
      }),
    };

    adminDb = {
      runTransaction: vi.fn(async (cb: any) => {
        const transaction = {
          get: vi.fn(async (ref: any) => ref.get()),
          update: vi.fn((ref: any, data: any) => {
            writes.push({ ref, data });
            const path = ref.path;
            docStore.set(path, { ...(docStore.get(path) || {}), ...data });
          }),
        };
        return await cb(transaction);
      }),
    };
  });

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
      items: [{ item_id: 'item-1', system_qty: 10, physical_qty: 8 }],
    });
    docStore.set('Items/item-1', { quantity: 10 });

    const res = await handleCfoResolveAudit(createContext('draft-1'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);

    const draft = docStore.get('InventoryAuditDrafts/draft-1');
    expect(draft.status).toBe('COMPLETED');
    expect(draft.approved_by).toBe('cfo-user-1');
    expect(draft.approved_at).toBeDefined();

    const item = docStore.get('Items/item-1');
    expect(item.quantity).toBe(8);
    expect(writes).toHaveLength(2);
  });

  it('2. 그 사이 재고 변동 → 409 STOCK_CHANGED_SINCE_AUDIT 및 쓰기 0', async () => {
    docStore.set('InventoryAuditDrafts/draft-1', {
      status: 'PENDING_CFO',
      items: [{ item_id: 'item-1', system_qty: 10, physical_qty: 8 }],
    });
    docStore.set('Items/item-1', { quantity: 15 });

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
    expect(docStore.get('Items/item-1').quantity).toBe(15);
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
      items: [{ item_id: 'item-1', system_qty: 10, physical_qty: 8 }],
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
