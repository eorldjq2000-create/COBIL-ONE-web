import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  resolveActorBranchUid: vi.fn(async () => 'HQ'),
}));

vi.mock('@/lib/branch/docBranch', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    resolveActorBranchUid: mocks.resolveActorBranchUid,
  };
});

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'server-timestamp'),
    increment: vi.fn((val: number) => ({ __increment: val })),
  },
}));

import { handleAuditInventory, handleCfoResolveAudit } from './inventory-audits';

describe('inventory-audits hold reduction logic (STK5)', () => {
  let docStore: Map<string, any>;
  let sets: Array<{ ref: any; data: any; options?: any }>;
  let updates: Array<{ ref: any; data: any }>;
  let companyRef: any;
  let adminDb: any;

  beforeEach(() => {
    vi.clearAllMocks();
    docStore = new Map();
    sets = [];
    updates = [];

    const makeRef = (path: string, id: string) => ({
      id, path,
      collection: (subCol: string) => ({
        doc: (subId?: string) => {
          const nextId = subId || `${subCol}-${docStore.size + 1}`;
          return makeRef(`${path}/${subCol}/${nextId}`, nextId);
        },
      }),
    });

    companyRef = {
      collection: (colName: string) => ({
        doc: (docId?: string) => makeRef(`Companies/COMP-A/${colName}/${docId || 'draft-1'}`, docId || 'draft-1'),
      }),
    };

    adminDb = {
      collection: (colName: string) => companyRef.collection(colName),
      runTransaction: vi.fn(async (cb: any) => cb({
        get: vi.fn(async (ref: any) => {
          const d = docStore.get(ref.path);
          return { exists: d !== undefined, data: () => d };
        }),
        set: vi.fn((ref: any, data: any, options?: any) => {
          sets.push({ ref, data, options });
          docStore.set(ref.path, { ...(docStore.get(ref.path) || {}), ...data });
        }),
        update: vi.fn((ref: any, data: any) => {
          updates.push({ ref, data });
          docStore.set(ref.path, { ...(docStore.get(ref.path) || {}), ...data });
        }),
      })),
    };
  });

  const createContext = (payload: any) => ({
    payload, companyRef, adminDb, uid: 'user-audit-1', company_code: 'COMP-A',
  });

  it('1. 실사 3·보류 5 → 보류 increment −2·경고 1·이력 qc_hold_adjusted', async () => {
    docStore.set('Companies/COMP-A/Lists/wh-1/Items/item-1', {
      quantity: 10, qc_hold_qty: 5, price: 1000, item_name: '보류품목A',
    });

    const res = await handleAuditInventory(createContext({
      items: [{ item_id: 'item-1', list_id: 'wh-1', physical_qty: 3 }],
    }));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.warnings).toHaveLength(1);
    expect(body.warnings[0]).toEqual(expect.objectContaining({
      item_id: 'item-1', previous_hold: 5, new_hold: 3, code: 'QC_HOLD_REDUCED_BY_AUDIT',
    }));

    const holdSet = sets.find((s) => s.ref.path.includes('Items/item-1') && s.data.qc_hold_qty);
    expect(holdSet).toBeDefined();
    expect(holdSet!.data.qc_hold_qty).toEqual({ __increment: -2 });

    const txSet = sets.find((s) => s.ref.path.includes('Inventory_Transactions'));
    expect(txSet).toBeDefined();
    expect(txSet!.data).toEqual(expect.objectContaining({
      type: 'OUT', quantity: 7, reason_code: 'AUDIT_DIFF',
      qc_hold_adjusted: { from: 5, to: 3 },
    }));
  });

  it('2. 실사 5·보류 3 → 보류 쓰기 0·경고 0', async () => {
    docStore.set('Companies/COMP-A/Lists/wh-1/Items/item-2', {
      quantity: 10, qc_hold_qty: 3, price: 1000, item_name: '보류품목B',
    });

    const res = await handleAuditInventory(createContext({
      items: [{ item_id: 'item-2', list_id: 'wh-1', physical_qty: 5 }],
    }));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.warnings).toHaveLength(0);
    const holdSet = sets.find((s) => s.ref.path.includes('Items/item-2') && s.data.qc_hold_qty);
    expect(holdSet).toBeUndefined();

    const txSet = sets.find((s) => s.ref.path.includes('Inventory_Transactions'));
    expect(txSet).toBeDefined();
    expect(txSet!.data.qc_hold_adjusted).toBeUndefined();
  });

  it('3. 차이 0 + 보류 축소 → ADJUST 이력 1건', async () => {
    docStore.set('Companies/COMP-A/Lists/wh-1/Items/item-3', {
      quantity: 3, qc_hold_qty: 5, price: 1000, item_name: '보류품목C',
    });

    const res = await handleAuditInventory(createContext({
      items: [{ item_id: 'item-3', list_id: 'wh-1', physical_qty: 3 }],
    }));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.warnings).toHaveLength(1);
    const txSet = sets.find((s) => s.ref.path.includes('Inventory_Transactions'));
    expect(txSet).toBeDefined();
    expect(txSet!.data).toEqual(expect.objectContaining({
      type: 'ADJUST', quantity: 0, reason_code: 'AUDIT_HOLD_REDUCE',
      qc_hold_adjusted: { from: 5, to: 3 },
    }));
  });

  it('4. CFO 승인 경로도 동일', async () => {
    docStore.set('Companies/COMP-A/InventoryAuditDrafts/draft-cfo-1', {
      status: 'PENDING_CFO', company_code: 'COMP-A',
      items: [{ item_id: 'item-4', list_id: 'wh-1', system_qty: 3, physical_qty: 3 }],
    });
    docStore.set('Companies/COMP-A/Lists/wh-1/Items/item-4', {
      quantity: 3, qc_hold_qty: 5, price: 1000, item_name: '보류품목D',
    });

    const res = await handleCfoResolveAudit(createContext({ draftId: 'draft-cfo-1' }));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.warnings).toHaveLength(1);
    const holdSet = sets.find((s) => s.ref.path.includes('Items/item-4') && s.data.qc_hold_qty);
    expect(holdSet).toBeDefined();
    expect(holdSet!.data.qc_hold_qty).toEqual({ __increment: -2 });

    const txSet = sets.find((s) => s.ref.path.includes('Inventory_Transactions'));
    expect(txSet).toBeDefined();
    expect(txSet!.data).toEqual(expect.objectContaining({
      type: 'ADJUST', quantity: 0, reason_code: 'AUDIT_HOLD_REDUCE',
      qc_hold_adjusted: { from: 5, to: 3 },
    }));
  });
});
