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

import { handleAuditInventory } from './inventory-audits';

describe('inventory-audits holdInput logic (STK6)', () => {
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

  it('1. hold_qty_counted 2·보류 5·실사 6 → 보류 −3·이력 qc_hold_adjusted', async () => {
    docStore.set('Companies/COMP-A/Lists/wh-1/Items/item-1', {
      quantity: 10, qc_hold_qty: 5, price: 1000, item_name: '보류품목1',
    });

    const res = await handleAuditInventory(createContext({
      items: [{ item_id: 'item-1', list_id: 'wh-1', physical_qty: 6, hold_qty_counted: 2 }],
    }));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.warnings).toHaveLength(1);
    expect(body.warnings[0]).toEqual(expect.objectContaining({
      item_id: 'item-1', previous_hold: 5, new_hold: 2, code: 'QC_HOLD_SET_BY_AUDIT',
    }));

    const holdSet = sets.find((s) => s.ref.path.includes('Items/item-1') && s.data.qc_hold_qty);
    expect(holdSet).toBeDefined();
    expect(holdSet!.data.qc_hold_qty).toEqual({ __increment: -3 });

    const txSet = sets.find((s) => s.ref.path.includes('Inventory_Transactions'));
    expect(txSet).toBeDefined();
    expect(txSet!.data).toEqual(expect.objectContaining({
      qc_hold_adjusted: { from: 5, to: 2 },
    }));
  });

  it('2. hold 7·보류 5·실사 8 → 보류 +2', async () => {
    docStore.set('Companies/COMP-A/Lists/wh-1/Items/item-2', {
      quantity: 10, qc_hold_qty: 5, price: 1000, item_name: '보류품목2',
    });

    const res = await handleAuditInventory(createContext({
      items: [{ item_id: 'item-2', list_id: 'wh-1', physical_qty: 8, hold_qty_counted: 7 }],
    }));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.warnings).toHaveLength(1);
    expect(body.warnings[0]).toEqual(expect.objectContaining({
      item_id: 'item-2', previous_hold: 5, new_hold: 7, code: 'QC_HOLD_SET_BY_AUDIT',
    }));

    const holdSet = sets.find((s) => s.ref.path.includes('Items/item-2') && s.data.qc_hold_qty);
    expect(holdSet).toBeDefined();
    expect(holdSet!.data.qc_hold_qty).toEqual({ __increment: 2 });

    const txSet = sets.find((s) => s.ref.path.includes('Inventory_Transactions'));
    expect(txSet).toBeDefined();
    expect(txSet!.data).toEqual(expect.objectContaining({
      qc_hold_adjusted: { from: 5, to: 7 },
    }));
  });

  it('3. hold > physical → 400·쓰기 0', async () => {
    docStore.set('Companies/COMP-A/Lists/wh-1/Items/item-3', {
      quantity: 10, qc_hold_qty: 5, price: 1000, item_name: '보류품목3',
    });

    const res = await handleAuditInventory(createContext({
      items: [{ item_id: 'item-3', list_id: 'wh-1', physical_qty: 6, hold_qty_counted: 7 }],
    }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('INVALID_HOLD_QTY');
    expect(sets).toHaveLength(0);
    expect(updates).toHaveLength(0);
  });

  it('4. 음수·소수 → 400', async () => {
    docStore.set('Companies/COMP-A/Lists/wh-1/Items/item-4', {
      quantity: 10, qc_hold_qty: 5, price: 1000, item_name: '보류품목4',
    });

    const resNegative = await handleAuditInventory(createContext({
      items: [{ item_id: 'item-4', list_id: 'wh-1', physical_qty: 6, hold_qty_counted: -1 }],
    }));
    expect(resNegative.status).toBe(400);
    expect(sets).toHaveLength(0);

    const resFloat = await handleAuditInventory(createContext({
      items: [{ item_id: 'item-4', list_id: 'wh-1', physical_qty: 6, hold_qty_counted: 2.5 }],
    }));
    expect(resFloat.status).toBe(400);
    expect(sets).toHaveLength(0);
  });

  it('5. 미입력 → STK5 규칙과 동일 결과', async () => {
    docStore.set('Companies/COMP-A/Lists/wh-1/Items/item-5', {
      quantity: 10, qc_hold_qty: 5, price: 1000, item_name: '보류품목5',
    });

    const res = await handleAuditInventory(createContext({
      items: [{ item_id: 'item-5', list_id: 'wh-1', physical_qty: 3 }],
    }));
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.warnings).toHaveLength(1);
    expect(body.warnings[0]).toEqual(expect.objectContaining({
      item_id: 'item-5', previous_hold: 5, new_hold: 3, code: 'QC_HOLD_REDUCED_BY_AUDIT',
    }));

    const holdSet = sets.find((s) => s.ref.path.includes('Items/item-5') && s.data.qc_hold_qty);
    expect(holdSet).toBeDefined();
    expect(holdSet!.data.qc_hold_qty).toEqual({ __increment: -2 });

    const txSet = sets.find((s) => s.ref.path.includes('Inventory_Transactions'));
    expect(txSet).toBeDefined();
    expect(txSet!.data).toEqual(expect.objectContaining({
      qc_hold_adjusted: { from: 5, to: 3 },
    }));
  });
});
