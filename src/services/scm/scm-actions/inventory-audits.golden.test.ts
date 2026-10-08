import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'SENTINEL_TS' },
}));

import { handleAuditInventory, handleCfoResolveAudit } from './inventory-audits';

interface WriteOp { op: 'update' | 'set'; path: string; data: Record<string, unknown>; }

describe('inventory-audits — Golden Tests', () => {
  let writes: WriteOp[] = [];
  let docStore: Map<string, any>;
  let transaction: any;
  let adminDb: any;
  let companyRef: any;

  const makeDocRef = (path: string, id: string) => ({
    id, path,
    get: vi.fn(async () => ({ exists: docStore.get(path) !== undefined, data: () => docStore.get(path) })),
    collection: (sub: string) => makeColRef(`${path}/${sub}`),
  });

  const makeColRef = (path: string) => ({
    path, doc: (id = 'mock-id') => makeDocRef(`${path}/${id}`, id),
  });

  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
    docStore = new Map();
    transaction = {
      get: vi.fn(async (ref: any) => ({ exists: docStore.get(ref.path) !== undefined, data: () => docStore.get(ref.path) })),
      set: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'set', path: ref.path, data }); docStore.set(ref.path, data); }),
      update: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'update', path: ref.path, data }); docStore.set(ref.path, { ...(docStore.get(ref.path) || {}), ...data }); }),
    };
    adminDb = { runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(transaction)) };
    companyRef = { collection: (col: string) => makeColRef(`Companies/COMP-A/${col}`) };
  });

  const getCtx = (payload: any) => ({ payload, companyRef, adminDb, uid: 'user-1', company_code: 'COMP-A', actorBranchUid: 'HQ' } as any);

  it('실사 즉시 반영: 증가', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', { item_name: '부품1', quantity: 10, price: 1000, safety_stock: 5 });
    const res = await handleAuditInventory(getCtx({ auditData: { title: '실사' }, items: [{ item_id: 'ITEM-1', list_id: 'WH-1', physical_qty: 15 }] }));
    expect(res.status).toBe(200);
    expect(writes).toEqual([
      { op: 'set', path: 'Companies/COMP-A/InventoryAuditDrafts/mock-id', data: { title: '실사', status: 'COMPLETED', total_loss: 5000, company_code: 'COMP-A', created_by: 'user-1', created_at: expect.any(String), items: [{ item_id: 'ITEM-1', list_id: 'WH-1', physical_qty: 15, system_qty: 10, loss_amount: 5000 }], branch_uid: 'HQ' } },
      { op: 'update', path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-1', data: { quantity: 15, status: '정상', updated_at: expect.any(String) } },
      { op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/mock-id', data: { company_code: 'COMP-A', item_id: 'ITEM-1', item_name: '부품1', list_id: 'WH-1', type: 'IN', quantity: 5, previous_quantity: 10, new_quantity: 15, created_at: 'SENTINEL_TS', created_by: 'user-1', user_name: '시스템 (실사 자동반영)', memo: '재고 실사 반영', reason_code: 'AUDIT_DIFF', audit_draft_id: 'mock-id', branch_uid: 'HQ' } },
    ]);
  });

  it('실사 즉시 반영: 감소 및 알람 교차', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', { item_name: '부품1', quantity: 10, price: 1000, safety_stock: 5 });
    const res = await handleAuditInventory(getCtx({ auditData: { title: '실사' }, items: [{ item_id: 'ITEM-1', list_id: 'WH-1', physical_qty: 3 }] }));
    expect(res.status).toBe(200);
    expect(writes).toEqual([
      { op: 'set', path: 'Companies/COMP-A/InventoryAuditDrafts/mock-id', data: { title: '실사', status: 'COMPLETED', total_loss: 7000, company_code: 'COMP-A', created_by: 'user-1', created_at: expect.any(String), items: [{ item_id: 'ITEM-1', list_id: 'WH-1', physical_qty: 3, system_qty: 10, loss_amount: 7000 }], branch_uid: 'HQ' } },
      { op: 'update', path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-1', data: { quantity: 3, status: '부족', updated_at: expect.any(String) } },
      { op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/mock-id', data: { company_code: 'COMP-A', item_id: 'ITEM-1', item_name: '부품1', list_id: 'WH-1', type: 'OUT', quantity: 7, previous_quantity: 10, new_quantity: 3, is_alarm: true, alarm_type: 'LOW_STOCK', is_read: false, alarm_message: '부품1 재고 부족: 3개 (안전재고 5개)', created_at: 'SENTINEL_TS', created_by: 'user-1', user_name: '시스템 (실사 자동반영)', memo: '재고 실사 반영', reason_code: 'AUDIT_DIFF', audit_draft_id: 'mock-id', branch_uid: 'HQ' } },
    ]);
  });

  it('실사 즉시 반영: 차이 0 (IT 없음)', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', { item_name: '부품1', quantity: 10, price: 1000, safety_stock: 5 });
    const res = await handleAuditInventory(getCtx({ auditData: { title: '실사' }, items: [{ item_id: 'ITEM-1', list_id: 'WH-1', physical_qty: 10 }] }));
    expect(res.status).toBe(200);
    expect(writes).toEqual([
      { op: 'set', path: 'Companies/COMP-A/InventoryAuditDrafts/mock-id', data: { title: '실사', status: 'COMPLETED', total_loss: 0, company_code: 'COMP-A', created_by: 'user-1', created_at: expect.any(String), items: [{ item_id: 'ITEM-1', list_id: 'WH-1', physical_qty: 10, system_qty: 10, loss_amount: 0 }], branch_uid: 'HQ' } },
      { op: 'update', path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-1', data: { quantity: 10, status: '정상', updated_at: expect.any(String) } },
    ]);
  });

  it('실사 즉시 반영: 2품목', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', { item_name: '부품1', quantity: 10, price: 1000 });
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/ITEM-2', { item_name: '부품2', quantity: 20, price: 2000 });
    const res = await handleAuditInventory(getCtx({ auditData: { title: '실사' }, items: [{ item_id: 'ITEM-1', list_id: 'WH-1', physical_qty: 8 }, { item_id: 'ITEM-2', list_id: 'WH-1', physical_qty: 25 }] }));
    expect(res.status).toBe(200);
    expect(writes).toHaveLength(5);
    expect(writes[1]).toEqual({ op: 'update', path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-1', data: { quantity: 8, status: '부족', updated_at: expect.any(String) } });
    expect(writes[2]).toEqual({ op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/mock-id', data: { company_code: 'COMP-A', item_id: 'ITEM-1', item_name: '부품1', list_id: 'WH-1', type: 'OUT', quantity: 2, previous_quantity: 10, new_quantity: 8, is_alarm: true, alarm_type: 'LOW_STOCK', is_read: false, alarm_message: '부품1 재고 부족: 8개 (안전재고 10개)', created_at: 'SENTINEL_TS', created_by: 'user-1', user_name: '시스템 (실사 자동반영)', memo: '재고 실사 반영', reason_code: 'AUDIT_DIFF', audit_draft_id: 'mock-id', branch_uid: 'HQ' } });
    expect(writes[3]).toEqual({ op: 'update', path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-2', data: { quantity: 25, status: '정상', updated_at: expect.any(String) } });
    expect(writes[4]).toEqual({ op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/mock-id', data: { company_code: 'COMP-A', item_id: 'ITEM-2', item_name: '부품2', list_id: 'WH-1', type: 'IN', quantity: 5, previous_quantity: 20, new_quantity: 25, created_at: 'SENTINEL_TS', created_by: 'user-1', user_name: '시스템 (실사 자동반영)', memo: '재고 실사 반영', reason_code: 'AUDIT_DIFF', audit_draft_id: 'mock-id', branch_uid: 'HQ' } });
  });

  it('CFO 승인: 정상', async () => {
    docStore.set('Companies/COMP-A/InventoryAuditDrafts/DRAFT-1', { status: 'PENDING_CFO', company_code: 'COMP-A', items: [{ item_id: 'ITEM-1', list_id: 'WH-1', system_qty: 10, physical_qty: 5 }] });
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', { item_name: '부품1', quantity: 10, safety_stock: 5 });
    const res = await handleCfoResolveAudit(getCtx({ draftId: 'DRAFT-1' }));
    expect(res.status).toBe(200);
    expect(writes).toEqual([
      { op: 'update', path: 'Companies/COMP-A/InventoryAuditDrafts/DRAFT-1', data: { status: 'COMPLETED', approved_by: 'user-1', approved_at: expect.any(String) } },
      { op: 'update', path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-1', data: { quantity: 5, status: '정상', updated_at: expect.any(String) } },
      { op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/mock-id', data: { company_code: 'COMP-A', item_id: 'ITEM-1', item_name: '부품1', list_id: 'WH-1', type: 'OUT', quantity: 5, previous_quantity: 10, new_quantity: 5, created_at: 'SENTINEL_TS', created_by: 'user-1', user_name: 'CFO 승인자', memo: '재고 실사 반영', reason_code: 'AUDIT_DIFF', audit_draft_id: 'DRAFT-1', branch_uid: 'HQ' } },
    ]);
  });

  it('CFO 승인: STOCK_CHANGED 거절(쓰기 0)', async () => {
    docStore.set('Companies/COMP-A/InventoryAuditDrafts/DRAFT-1', { status: 'PENDING_CFO', items: [{ item_id: 'ITEM-1', list_id: 'WH-1', system_qty: 10, physical_qty: 5 }] });
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', { item_name: '부품1', quantity: 12 });
    await expect(handleCfoResolveAudit(getCtx({ draftId: 'DRAFT-1' }))).rejects.toThrow('STOCK_CHANGED_SINCE_AUDIT');
    expect(writes).toEqual([]);
  });

  it('CFO 승인: 이미 처리된 초안(쓰기 0)', async () => {
    docStore.set('Companies/COMP-A/InventoryAuditDrafts/DRAFT-1', { status: 'COMPLETED', items: [{ item_id: 'ITEM-1', list_id: 'WH-1', system_qty: 10, physical_qty: 5 }] });
    await expect(handleCfoResolveAudit(getCtx({ draftId: 'DRAFT-1' }))).rejects.toThrow('이미 처리된 감사 초안입니다.');
    expect(writes).toEqual([]);
  });
});
