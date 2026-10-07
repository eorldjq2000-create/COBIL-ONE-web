import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handleCfoResolveAudit, handleAuditInventory } from './inventory-audits';

describe('inventory-audits branch_uid guard', () => {
  let docStore: Map<string, any>;
  let allWrites: Array<{ ref: any; data: any; type: string }>;
  let companyRef: any;
  let adminDb: any;
  let usersData: Record<string, any>;

  beforeEach(() => {
    vi.clearAllMocks();
    docStore = new Map();
    allWrites = [];
    usersData = {};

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
      collection: vi.fn((colName: string) => {
        if (colName === 'Users') {
          return {
            doc: vi.fn((uid: string) => ({
              get: vi.fn(async () => ({
                exists: Boolean(usersData[uid]),
                data: () => usersData[uid],
              })),
            })),
          };
        }
        return companyRef.collection(colName);
      }),
      runTransaction: vi.fn(async (cb: any) => cb({
        get: vi.fn(async (ref: any) => ref.get()),
        set: vi.fn((ref: any, data: any) => {
          allWrites.push({ ref, data, type: 'set' });
          docStore.set(ref.path, { ...(docStore.get(ref.path) || {}), ...data });
        }),
        update: vi.fn((ref: any, data: any) => {
          allWrites.push({ ref, data, type: 'update' });
          docStore.set(ref.path, { ...(docStore.get(ref.path) || {}), ...data });
        }),
      })),
    };
  });

  it('(a) handleAuditInventory: actor with branch_uid B1 sets branch_uid to B1 on draft and tx', async () => {
    usersData['user-1'] = { branch_uid: 'B1' };
    docStore.set('Lists/wh-1/Items/item-1', { quantity: 10, price: 1000 });

    const context = {
      payload: {
        auditData: { memo: '정기실사' },
        items: [{ item_id: 'item-1', list_id: 'wh-1', physical_qty: 8 }],
      },
      companyRef,
      adminDb,
      uid: 'user-1',
      company_code: 'COMP-A',
    };

    const res = await handleAuditInventory(context);
    expect((await res.json()).success).toBe(true);

    const draftWrite = allWrites.find((w) => w.ref.path.startsWith('InventoryAuditDrafts'));
    expect(draftWrite).toBeDefined();
    expect(draftWrite!.data).toEqual(
      expect.objectContaining({
        company_code: 'COMP-A',
        created_by: 'user-1',
        status: 'COMPLETED',
        branch_uid: 'B1',
      })
    );

    const txWrite = allWrites.find((w) => w.ref.path.startsWith('Inventory_Transactions'));
    expect(txWrite).toBeDefined();
    expect(txWrite!.data).toEqual(
      expect.objectContaining({
        company_code: 'COMP-A',
        item_id: 'item-1',
        type: 'OUT',
        quantity: 2,
        previous_quantity: 10,
        new_quantity: 8,
        reason_code: 'AUDIT_DIFF',
        branch_uid: 'B1',
      })
    );
  });

  it('(b) handleAuditInventory: actor without branch_uid sets branch_uid to HQ', async () => {
    usersData['user-2'] = {};
    docStore.set('Lists/wh-1/Items/item-1', { quantity: 10, price: 1000 });

    const context = {
      payload: {
        auditData: { memo: '정기실사' },
        items: [{ item_id: 'item-1', list_id: 'wh-1', physical_qty: 8 }],
      },
      companyRef,
      adminDb,
      uid: 'user-2',
      company_code: 'COMP-A',
    };

    const res = await handleAuditInventory(context);
    expect((await res.json()).success).toBe(true);

    const draftWrite = allWrites.find((w) => w.ref.path.startsWith('InventoryAuditDrafts'));
    expect(draftWrite!.data.branch_uid).toBe('HQ');

    const txWrite = allWrites.find((w) => w.ref.path.startsWith('Inventory_Transactions'));
    expect(txWrite!.data.branch_uid).toBe('HQ');
  });

  it('(c) handleAuditInventory: client auditData branch_uid X is ignored and uses actor branch_uid', async () => {
    usersData['user-3'] = { branch_uid: 'B3' };
    docStore.set('Lists/wh-1/Items/item-1', { quantity: 10, price: 1000 });

    const context = {
      payload: {
        auditData: { memo: '정기실사', branch_uid: 'X' },
        items: [{ item_id: 'item-1', list_id: 'wh-1', physical_qty: 8 }],
      },
      companyRef,
      adminDb,
      uid: 'user-3',
      company_code: 'COMP-A',
    };

    const res = await handleAuditInventory(context);
    expect((await res.json()).success).toBe(true);

    const draftWrite = allWrites.find((w) => w.ref.path.startsWith('InventoryAuditDrafts'));
    expect(draftWrite!.data.branch_uid).toBe('B3');
  });

  it('(d) handleCfoResolveAudit: inherits source draft branch_uid B_SOURCE on tx record', async () => {
    usersData['cfo-user'] = { branch_uid: 'HQ' };
    docStore.set('InventoryAuditDrafts/draft-1', {
      status: 'PENDING_CFO',
      company_code: 'COMP-A',
      branch_uid: 'B_SOURCE',
      items: [{ item_id: 'item-1', list_id: 'wh-1', system_qty: 10, physical_qty: 8 }],
    });
    docStore.set('Lists/wh-1/Items/item-1', { quantity: 10, price: 1000 });

    const context = {
      payload: { draftId: 'draft-1' },
      companyRef,
      adminDb,
      uid: 'cfo-user',
      company_code: 'COMP-A',
    };

    const res = await handleCfoResolveAudit(context);
    expect((await res.json()).success).toBe(true);

    const txWrite = allWrites.find((w) => w.ref.path.startsWith('Inventory_Transactions'));
    expect(txWrite).toBeDefined();
    expect(txWrite!.data).toEqual(
      expect.objectContaining({
        company_code: 'COMP-A',
        item_id: 'item-1',
        type: 'OUT',
        quantity: 2,
        branch_uid: 'B_SOURCE',
      })
    );
  });

  it('(f) rejection path with empty items writes 0 docs', async () => {
    const context = {
      payload: { auditData: {}, items: [] },
      companyRef,
      adminDb,
      uid: 'user-1',
      company_code: 'COMP-A',
    };

    const res = await handleAuditInventory(context);
    expect(res.status).toBe(400);
    expect(allWrites).toHaveLength(0);
  });
});
